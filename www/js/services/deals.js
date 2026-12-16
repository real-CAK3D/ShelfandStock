// Deals and coupons: the offers the Lewiston Savings Ledger found (nukebox copies them into the household's deals feed),
// what someone in the house checked in person, the house's coupon book, and what was actually saved.
// A Ledger lead is never counted as money saved until the Ledger verified it or someone here confirmed it.
import { state, update, uid, who, today, addDays, daysBetween, money, storeName, entryItem, runsOutIn, addToList } from '../store.js';
import { matchFood } from '../data/foods.js';
import { syncInfo } from './sync.js';
import { sizeOf, unitPrice } from './trip.js';
import { distanceM } from './stores.js';

const URL_ = 'https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU';
const CACHE = 'shelfstock.deals';
export const CHECK_DAYS = 7;           // a check in the store is good for a week (or until the deal ends)
export const MILE_COST = () => Number(state.settings.mileCost) > 0 ? Number(state.settings.mileCost) : 0.3; // gas and wear, per mile

// ---------- the feed ----------
let feed = (() => { try { return JSON.parse(localStorage.getItem(CACHE)) || null; } catch { return null; } })() || { deals: [], policies: [], changes: {}, fetchedAt: null, gotAt: 0 };
const listeners = new Set();
export const onDeals = fn => (listeners.add(fn), () => listeners.delete(fn));
export const dealFeed = () => feed;
export async function loadDeals(force = false) {
  const code = syncInfo().code; if (!code) return feed;
  if (!force && Date.now() - feed.gotAt < 20 * 6e4) return feed;
  try {
    const r = await fetch(URL_ + 'shelfstock_deals_get', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const row = (await r.json())[0];
    if (row) {
      feed = { deals: Array.isArray(row.deals) ? row.deals : [], policies: Array.isArray(row.policies) ? row.policies : [], changes: row.changes || {}, fetchedAt: row.fetched_at, gotAt: Date.now() };
      try { localStorage.setItem(CACHE, JSON.stringify(feed)); } catch { }
      listeners.forEach(f => f(feed));
    }
  } catch { }
  return feed;
}
// ask nukebox to read the Ledger again now
export async function refreshFromLedger() {
  const { post } = await import('./brain.js');
  const r = await post('/ask', { task: 'deals' }, 60000);
  await loadDeals(true);
  return r.deals;
}
// ---------- store sales: this week's flyers, whether or not the house has the thing ----------
// Kept apart from the Ledger's offers: these are the store's advertised prices, and don't count as money saved by themselves.
const SCACHE = 'shelfstock.sales';
let sales = (() => { try { return JSON.parse(localStorage.getItem(SCACHE)) || null; } catch { return null; } })() || { list: [], fetchedAt: null, gotAt: 0 };
export const salesAt = () => sales.fetchedAt;
export async function loadSales(force = false) {
  const code = syncInfo().code; if (!code || (!force && Date.now() - sales.gotAt < 60 * 6e4)) return;
  try {
    const r = await fetch(URL_ + 'shelfstock_sales_get', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const row = (await r.json())[0]; if (!row) return;
    sales = { list: (Array.isArray(row.sales) ? row.sales : []).filter(x => x?.id && x.item), fetchedAt: row.fetched_at, gotAt: Date.now() }; hits = null;
    try { localStorage.setItem(SCACHE, JSON.stringify(sales)); } catch { }
    listeners.forEach(f => f(feed));
  } catch { }
}
export async function refreshSales() { const { post } = await import('./brain.js'); const r = await post('/ask', { task: 'sales' }, 120000); await loadSales(true); return r.sales; }
// a sale someone saw (one the flyers missed): shared with the house, kept with the in-person checks
export const ownSales = () => (state.dealChecks || []).filter(c => c.own).map(c => ({ id: c.id, own: true, by: c.by, store: c.store, item: c.item, cat: c.cat || 'other', label: `${money(c.price)}${c.unit === 'lb' ? '/lb' : ''}`, terms: c.note || '', price: c.price, n: 1, unit: c.unit || '', was: c.wasPrice, start: null, end: c.until, img: '', photo: c.photo }));
export function addOwnSale({ store, item, price, wasPrice, unit, endDate, photo, cat, note }) {
  const id = 'own-' + uid();
  update(s => { s.dealChecks ||= []; s.dealChecks.push({ id, own: true, by: who(), ts: Date.now(), store, item, cat: cat || 'other', unit: unit === 'lb' ? 'lb' : '', price: Number(price) || null, wasPrice: Number(wasPrice) || null, amount: null, minQty: null, endDate: endDate || null, photo: photo || null, note: note || '', until: endDate || addDays(today(), CHECK_DAYS) }); }, 'deal-check');
  return id;
}
export const storeSales = () => [...ownSales(), ...sales.list].filter(x => !x.end || x.end >= today());
export const isCoupon = x => /^sc-/.test(x.id);   // a store's digital coupon, not a flyer price
export const saleById = id => storeSales().find(x => x.id === id) || null;
// which flyer sales are for things on the list or in the house (worked out once, then again when either changes)
// Flyers are full of near misses ("Milk" isn't milk chocolate or condensed milk), so a one-word thing has to be what
// the sale IS: the last word of one of its choices, with nothing in front that makes it a different food.
const OTHER_FOOD = new Set(['chocolate', 'condensed', 'evaporated', 'almond', 'oat', 'coconut', 'soy', 'cream', 'peanut', 'sweet', 'ice', 'cake', 'pie', 'candy', 'dog', 'cat', 'cocoa', 'ginger', 'frozen', 'canned']);
export function saleFit(f, x) {
  const s = fit(f, x); if (!s) return 0;
  const bw = new Set(words(x.brand)), nw = [...new Set(words(x.name))].filter(w => !bw.has(w)), last = nw[nw.length - 1]; if (!last) return 0;
  for (const part of String(f.item).replace(/[®™©]/g, '').split(/\s+or\s+|,|\/|\d[\d.-]*\s*(?:oz|lb|ct|pk|pack)\b\.?/i)) {
    const pw = words(part).filter(w => !['large', 'small', 'fresh', 'assorted', 'select', 'original'].includes(w)); if (!pw.length) continue;
    if (nw.length > 1 && nw.every(w => pw.includes(w))) return s;
    if (pw[pw.length - 1] === last && !pw.some(w => OTHER_FOOD.has(w) && !nw.includes(w))) return s;
  }
  return 0;
}
let hits = null, hitKey = '';
export function saleHits() {
  const key = `${today()}|${sales.gotAt}|${(state.dealChecks || []).length}|${state.items.length}|${state.shopping.map(e => e.id + (e.done ? 1 : 0)).join()}`;
  if (hits && key === hitKey) return hits;
  const m = new Map(), open = state.shopping.filter(e => !e.done);
  // only compare a sale with things that share a word or a food with it: there are hundreds of each
  const index = l => { const by = new Map(), add = (k, y) => by.get(k)?.add(y) || by.set(k, new Set([y])); for (const y of l) { for (const w of [...words(y.name), ...words(y.brand)]) add(w, y); if (y.foodId) add('#' + y.foodId, y); } return f => { const s = new Set(); for (const k of [...words(f.item), '#' + dealFood(f)]) by.get(k)?.forEach(y => s.add(y)); return [...s]; }; };
  const onList = index(open), atHome = index(state.items);
  for (const x of storeSales()) {
    const f = { id: x.id, item: x.item }, e = onList(f).map(y => ({ y, s: saleFit(f, y) })).filter(z => z.s).sort((a, b) => b.s - a.s)[0];
    const it = e ? null : atHome(f).map(y => ({ y, s: saleFit(f, y) })).filter(z => z.s >= .6).sort((a, b) => b.s - a.s)[0];
    if (e || it) m.set(x.id, { why: e ? 'On your list' : haveOf(it.y) ? 'You have this at home' : 'You buy this and you’re out', rank: e ? 3 : haveOf(it.y) ? 1 : 2, entryId: e?.y.id || null });
  }
  hits = m; hitKey = key; return m;
}
export const saleForEntry = e => { const h = saleHits(), st = storeName(e.store); return storeSales().filter(x => !isCoupon(x)).filter(x => h.get(x.id)?.entryId === e.id && (!st || storeName(x.store) === st))[0] || null; };
export function saleToList(x) { addToList({ name: x.item.split(/ or |,/)[0].trim().slice(0, 60), qty: x.n || Number(/· buy (\d+)/.exec(x.terms)?.[1]) || 1, store: x.store, reason: `${isCoupon(x) ? 'Coupon' : 'Sale'}: ${x.label}` }); }

export const policyFor = store => feed.policies.find(p => storeName(p.store) === storeName(store)) || null;

// ---------- one deal: what it costs, what it saves, how sure we are ----------
const ms = d => new Date(d + 'T23:59:59').getTime();
export const checkOf = id => (state.dealChecks || []).find(c => c.id === id) || null;
export const checkFresh = c => !!c && c.until && Date.now() <= ms(c.until);
export function isExpired(d) {
  const c = checkOf(d.id), end = c?.endDate || d.endDate;
  return d.status === 'expired' || (end && Date.now() > ms(end));
}
// 'expired' | 'mine' (someone here checked it) | 'verified' (the Ledger did) | 'check' (a lead)
export function trust(d) {
  if (isExpired(d)) return 'expired';
  if (checkFresh(checkOf(d.id))) return 'mine';
  if (d.status === 'verified') return 'verified';
  return 'check';
}
export const TRUST = { mine: ['✅', 'Checked by us'], verified: ['🟢', 'Verified by the Ledger'], check: ['🔎', 'Check before you count it'], expired: ['⌛', 'Expired'] };
export const KIND = d => /rollback/i.test(d.couponType) ? ['Rollback', '🏷️'] : /sale|price reduction/i.test(d.couponType) ? ['Sale', '🏷️'] : /rebate|walmart cash/i.test(d.couponType + d.offerClass) ? ['Rebate', '💸'] : /subscription/i.test(d.offerClass) ? ['Subscribe', '🔁'] : /manufacturer/i.test(d.offerClass) ? ['Mfr coupon', '✂️'] : /digital|smart/i.test(d.couponType + d.offerClass) ? ['Digital coupon', '📲'] : ['Offer', '🏷️'];

// price before and after, for one; the house's own check wins over the Ledger's example
export function priceOf(d) {
  const c = checkFresh(checkOf(d.id)) ? checkOf(d.id) : null, k = d.calculation || {};
  const was = Number(c?.wasPrice) || Number(d.examplePrice) || 0;
  let off = c && Number(c.amount) > 0 ? Number(c.amount) : k.kind === 'fixed' ? Number(k.amount) || 0 : k.kind === 'percent' ? was * (Number(k.amount) || 0) : 0;
  const min = Math.max(1, Number(c?.minQty) || Number(k.minimumQuantity) || 1);
  const each = k.application === 'per-item' ? off : off / min; // a "$1 off 2" is 50¢ a box
  const now = c && Number(c.price) > 0 ? Number(c.price) : was ? Math.max(0, was - each) : null;
  const size = sizeOf(d.item), unit = size && now != null && size.v > 0 ? { per: size.kind === 'w' ? now / (size.v / 28.35) : size.kind === 'v' ? now / (size.v / 29.57) : now / size.v, of: size.kind === 'w' ? 'oz' : size.kind === 'v' ? 'fl oz' : 'each' } : null;
  return { was: was || null, now, off: Math.round(off * 100) / 100, each: Math.round(each * 100) / 100, pct: was && each ? Math.round(each / was * 100) : null, min, unit, known: k.kind !== 'unknown' || !!(c && Number(c.amount) > 0) };
}
// money it saves for this many; counts only when it's verified or checked, and enough are bought
export function savingsFor(d, qty, { pending = false } = {}) {
  const t = trust(d); if (t === 'expired') return 0;
  if (!pending && t === 'check') return 0;
  const p = priceOf(d); if (!p.known || qty < p.min) return 0;
  const k = d.calculation || {};
  const times = k.application === 'per-item' ? qty : k.application === 'per-group' ? Math.floor(qty / p.min) : 1;
  return Math.round(Math.min(p.off * times, (p.was || Infinity) * qty) * 100) / 100;
}
export const endsIn = d => { const end = checkOf(d.id)?.endDate || d.endDate; return end ? daysBetween(today(), end) : null; };
export const lastChecked = d => { const c = checkOf(d.id), l = Date.parse(d.validatedAt) || 0; return Math.max(c?.ts || 0, l) || null; };
// what has to happen before it counts
export function whyNot(d) {
  const t = trust(d), p = priceOf(d);
  if (t === 'expired') return 'It has ended.';
  if (t === 'check') return !p.known ? 'The amount isn’t public. Open it in the store’s app to see it, then confirm.' : 'Nobody has checked it at a Lewiston store yet. Confirm the price and date, then it counts.';
  if (p.min > 1) return `Counts when you buy ${p.min}.`;
  return '';
}

// ---------- matching deals to the house ----------
const STOP = new Set(['any', 'the', 'and', 'with', 'or', 'of', 'for', 'size', 'family', 'mega', 'pack', 'each', 'qualifying', 'item', 'items', 'product', 'products', 'buy', 'cans', 'can', 'oz', 'fl', 'count', 'ct', 'lb', 'approx', 'package', 'full', 'mini', 'holiday', 'edition', 'organic', 'whole', 'grain', 'bags', 'bag', 'box', 'boxes']);
const wordCache = new Map();
const words = s => { const k = String(s || ''); let w = wordCache.get(k); if (!w) { if (wordCache.size > 5000) wordCache.clear(); wordCache.set(k, w = split(k)); } return w; };
const split = s => String(s || '').toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(ies)$/, 'y').replace(/s$/, ''));
const dealFoodCache = new Map();
const dealFood = d => { if (!dealFoodCache.has(d.id)) dealFoodCache.set(d.id, matchFood(String(d.item).split(/—|-|,/)[0])?.id || null); return dealFoodCache.get(d.id); };
export const dealEmoji = d => matchFood(String(d.item).split(/—|-|,/)[0])?.emoji || '';
// how well a thing (item, list line) fits a deal: 0 = not at all
// The same food (strawberries = strawberries), or the thing's own name words in the deal ("Wheat Chex" in "Wheat Chex
// Family Size"). A shared brand or one loose word ("lime" in "Mayonesa with Lime") isn't enough on its own.
export function fit(d, x) {
  const dw = new Set(words(d.item)); if (!dw.size) return 0;
  const bw = new Set(words(x.brand)), nw = [...new Set(words(x.name))].filter(w => !bw.has(w));
  const nameHit = nw.filter(w => dw.has(w)).length, brandHit = [...bw].some(w => dw.has(w));
  const food = dealFood(d), sameFood = !!(food && x.foodId && food === x.foodId);
  const head = words(String(d.item).split(/ — |,| or /)[0]); // what the deal is mostly about
  const all = nw.length && nameHit === nw.length, about = nw.some(w => head.includes(w));
  if (!sameFood && !(all && about) && !(nameHit >= 2) && !(brandHit && nameHit)) return 0;
  if (bw.size && !brandHit && nameHit < 2) return 0; // "Kellogg's cereal" on the list isn't a Chex deal
  return Math.min(1.5, (sameFood ? .8 : 0) + nameHit / Math.max(1, nw.length) * .6 + (brandHit ? .3 : 0));
}
const haveOf = it => Number(it.qty) > 0;
// deals for the house, each with why it's worth a look; best first
export function forTheHouse() {
  const out = [];
  for (const d of feed.deals) {
    if (isExpired(d) || /coupon-source/.test(d.offerClass)) continue; // "bring any matching coupon" isn't a deal on anything
    const open = state.shopping.filter(e => !e.done), onList = open.map(e => ({ e, s: fit(d, e) })).filter(x => x.s).sort((a, b) => b.s - a.s)[0];
    const items = state.items.map(it => ({ it, s: fit(d, it) })).filter(x => x.s).sort((a, b) => b.s - a.s);
    let why = null, rank = 0, it = items[0]?.it || null;
    if (onList) { why = 'On your list'; rank = 5; }
    else if (items.length) {
      const low = items.map(x => ({ ...x, days: runsOutIn(x.it) })).filter(x => x.days != null).sort((a, b) => a.days - b.days)[0];
      if (low && low.days <= 14) { why = low.days <= 0 ? 'You’re out' : `Runs out in about ${low.days} day${low.days === 1 ? '' : 's'}`; rank = 4; it = low.it; }
      else if (items.every(x => !haveOf(x.it))) { why = 'You buy this and you’re out'; rank = 4; }
      else if (items.some(x => (state.history || []).some(h => ['used', 'bought'].includes(h.type) && (h.itemId === x.it.id || (x.it.foodId && h.foodId === x.it.foodId))))) { why = 'You go through this: stock up while it’s cheaper'; rank = 2; }
      else { why = 'You have this at home'; rank = 1; }
    } else if (dealFood(d) && (state.history || []).some(h => h.foodId === dealFood(d) && ['used', 'bought'].includes(h.type))) { why = 'Something you go through'; rank = 1; }
    if (!why) continue;
    const t = trust(d), p = priceOf(d);
    out.push({ d, why, rank: rank + (t === 'mine' || t === 'verified' ? 1 : 0) + Math.min(1, (p.each || 0) / 2), item: it, entry: onList?.e || null });
  }
  return out.sort((a, b) => b.rank - a.rank);
}
// the best deal for a list line, if any
export function dealForEntry(e) {
  if (e.dealId) { const d = feed.deals.find(x => x.id === e.dealId); if (d && !isExpired(d)) return d; }
  const it = entryItem(e) || e, st = storeName(e.store);
  return feed.deals.filter(d => !isExpired(d) && (!st || storeName(d.store) === st || /multi/i.test(d.store))).map(d => ({ d, s: Math.max(fit(d, e), fit(d, it)) })).filter(x => x.s).sort((a, b) => b.s - a.s || savingsFor(b.d, 9, { pending: true }) - savingsFor(a.d, 9, { pending: true }))[0]?.d || null;
}
// the list's savings: what counts now, and what would count once checked
export function listSavings(list = state.shopping) {
  let sure = 0, maybe = 0; const lines = [];
  for (const e of list) {
    const d = dealForEntry(e); if (!d) continue;
    const q = Number(e.qty) || 1, a = savingsFor(d, q), b = savingsFor(d, q, { pending: true });
    sure += a; if (!a) maybe += b; if (a || b) lines.push({ e, d, sure: a, maybe: a ? 0 : b });
  }
  return { sure: Math.round(sure * 100) / 100, maybe: Math.round(maybe * 100) / 100, lines };
}

// ---------- checking a deal in person ----------
export function confirmDeal(d, { price, wasPrice, amount, minQty, endDate, store, photo, note }) {
  const until = [addDays(today(), CHECK_DAYS), endDate].filter(Boolean).sort()[0];
  update(s => {
    s.dealChecks ||= [];
    s.dealChecks = s.dealChecks.filter(c => c.id !== d.id);
    s.dealChecks.push({ id: d.id, by: who(), ts: Date.now(), price: Number(price) || null, wasPrice: Number(wasPrice) || null, amount: Number(amount) || null, minQty: Number(minQty) || null, endDate: endDate || null, store: store || d.store, photo: photo || null, note: note || '', until, item: d.item });
    s.dealChecks = s.dealChecks.filter(c => Date.now() - c.ts < 120 * 864e5).slice(-300);
  }, 'deal-check');
}
export const unconfirm = id => update(s => { s.dealChecks = (s.dealChecks || []).filter(c => c.id !== id); }, 'deal-check');

// ---------- the coupon book ----------
export function addCoupon(c) {
  const id = uid();
  update(s => {
    s.coupons ||= [];
    s.coupons.push({ id, by: who(), ts: Date.now(), dealId: c.dealId || null, store: c.store || '', item: c.item || '', valueLabel: c.valueLabel || '', amount: Number(c.amount) || 0, minQty: Math.max(1, Number(c.minQty) || 1), code: c.code || '', format: c.format || '', photo: c.photo || null, endDate: c.endDate || null, note: c.note || '', sourceUrl: c.sourceUrl || '', kind: c.kind || 'coupon', uses: [], gone: false });
  }, 'coupon');
  return id;
}
export const couponById = id => (state.coupons || []).find(c => c.id === id) || null;
export const couponLive = c => !c.gone && !(c.endDate && Date.now() > ms(c.endDate)) && !(c.uses?.length && c.kind !== 'loyalty');
export function useCoupon(id, amount) {
  const c = couponById(id); if (!c) return;
  const amt = Math.round((Number(amount) || c.amount || 0) * 100) / 100;
  update(s => {
    const x = s.coupons.find(y => y.id === id); x.uses ||= []; x.uses.push({ ts: Date.now(), by: who(), amount: amt });
    s.savings ||= []; s.savings.push({ id: uid(), ts: Date.now(), by: who(), store: x.store, what: x.item, amount: amt, kind: 'checkout', couponId: id, dealId: x.dealId || null });
    s.savings = s.savings.slice(-2000);
  }, 'coupon-use');
}
export const removeCoupon = id => update(s => { s.coupons = (s.coupons || []).filter(c => c.id !== id); }, 'coupon');
// savings that weren't through a coupon in the book: a sale price paid, read off a receipt or typed in
export function noteSaving({ store, what, amount, dealId = null }) {
  if (!(Number(amount) > 0)) return;
  update(s => { s.savings ||= []; s.savings.push({ id: uid(), ts: Date.now(), by: who(), store: store || '', what: what || '', amount: Math.round(Number(amount) * 100) / 100, kind: 'checkout', couponId: null, dealId }); s.savings = s.savings.slice(-2000); }, 'saving');
}
// add a deal's item to the list, tied to the deal so its savings show
export function dealToList(d, qty) {
  const p = priceOf(d), store = /multi/i.test(d.store) ? '' : d.store;
  const hit = forTheHouse().find(x => x.d.id === d.id), it = hit?.item;
  const name = String(d.item).split(/ — /)[0].trim();
  if (it) addToList({ itemId: it.id, qty: qty || p.min, store, reason: `Deal: ${d.valueLabel}` });
  else addToList({ name, qty: qty || p.min, store, reason: `Deal: ${d.valueLabel}` });
  update(s => { const e = s.shopping.filter(x => !x.done).find(x => it ? x.itemId === it.id : x.name.toLowerCase() === (matchFood(name)?.name || name).toLowerCase()); if (e) e.dealId = d.id; }, 'list-edit');
}

// ---------- history ----------
export function savingsHistory() {
  const rows = (state.savings || []).slice().sort((a, b) => b.ts - a.ts), month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const sum = a => Math.round(a.reduce((x, r) => x + (Number(r.amount) || 0), 0) * 100) / 100;
  const byMonth = new Map(); for (const r of rows) { const k = new Date(r.ts).toISOString().slice(0, 7); byMonth.set(k, (byMonth.get(k) || 0) + Number(r.amount)); }
  const byStore = new Map(); for (const r of rows) byStore.set(r.store || 'Other', (byStore.get(r.store || 'Other') || 0) + Number(r.amount));
  const byCat = new Map(); for (const r of rows) { const d = r.dealId && feed.deals.find(x => x.id === r.dealId), cat = d?.category || 'Other'; byCat.set(cat, (byCat.get(cat) || 0) + Number(r.amount)); }
  const missed = (state.coupons || []).filter(c => !c.uses?.length && c.endDate && Date.now() > ms(c.endDate));
  const planned = listSavings();
  return { rows, total: sum(rows), thisMonth: sum(rows.filter(r => r.ts >= month.getTime())), byMonth: [...byMonth].sort((a, b) => b[0].localeCompare(a[0])), byStore: [...byStore].sort((a, b) => b[1] - a[1]), byCat: [...byCat].sort((a, b) => b[1] - a[1]), missed, planned };
}

// ---------- Lewiston stores (OpenStreetMap, Dec 2026) ----------
export const LOCAL_STORES = [
  { name: 'Hannaford', address: '692 Sabattus Street, Lewiston', lat: 44.10397, lon: -70.17895, hours: 'Mo-Sa 07:00-22:00; Su 07:00-21:00', setFirst: 'Pick store #8265 (Sabattus St) on hannaford.com before you check a price.', site: 'https://www.hannaford.com/savings' },
  { name: 'Hannaford', address: '95 Spring Street, Auburn', lat: 44.0961, lon: -70.23008, hours: 'Mo-Sa 07:00-22:00; Su 07:00-21:00', setFirst: 'Pick the Auburn store on hannaford.com before you check a price.', site: 'https://www.hannaford.com/savings' },
  { name: "Shaw's", address: '27 East Avenue, Lewiston', lat: 44.08616, lon: -70.19987, hours: '', setFirst: 'Pick East Ave, Lewiston in the Shaw’s app; for U coupons must be clipped to your account.', site: 'https://www.shaws.com/foru/coupons-deals.html' },
  { name: "Shaw's", address: '600 Center Street, Auburn', lat: 44.12373, lon: -70.22699, hours: '', setFirst: 'Pick Center St, Auburn in the Shaw’s app.', site: 'https://www.shaws.com/foru/coupons-deals.html' },
  { name: 'Walmart', address: '100 Mount Auburn Avenue, Auburn', lat: 44.1178, lon: -70.23828, hours: 'Mo-Su 06:00-24:00', setFirst: 'Set Auburn Supercenter as your store on walmart.com; prices and rollbacks change by store.', site: 'https://www.walmart.com/shop/deals' },
  { name: 'Family Dollar', address: 'North Temple Street, Lewiston', lat: 44.10266, lon: -70.16624, hours: '', setFirst: 'Smart Coupons are clipped to your phone number and only work in the store.', site: 'https://www.familydollar.com/smart-coupons/' },
  { name: 'Dollar Tree', address: '1035 Lisbon Street, Lewiston', lat: 44.0799, lon: -70.19584, hours: 'Mo-Sa 08:00-22:00; Su 09:00-20:00', setFirst: 'Bring the paper manufacturer coupon; one per item.', site: 'https://www.dollartree.com/terms' },
  { name: 'Dollar Tree', address: '61 Union Street, Auburn', lat: 44.10012, lon: -70.22895, hours: 'Mo-Sa 08:00-22:00; Su 09:00-21:00', setFirst: 'Bring the paper manufacturer coupon; one per item.', site: 'https://www.dollartree.com/terms' },
  { name: "Bourque's Market", address: '644 Sabattus Street, Lewiston', lat: 44.1027, lon: -70.18178, hours: '', setFirst: 'Meat market. No online ordering found: call (207) 782-1385.', site: '' },
  { name: 'Save-A-Lot', address: '10 East Avenue, Lewiston', lat: 44.08597, lon: -70.20489, hours: '', setFirst: '', site: '' },
];
export const storeKey = s => `${s.name}|${s.address}`;
// the house's favorite branch of each chain (or the nearest one if none picked)
export function branch(name, pos = null) {
  const fav = (state.settings.favStores || []).find(k => k.startsWith(storeName(name) + '|'));
  const all = LOCAL_STORES.filter(s => storeName(s.name) === storeName(name));
  return all.find(s => storeKey(s) === fav) || (pos ? all.slice().sort((a, b) => distanceM(pos, a) - distanceM(pos, b))[0] : all[0]) || null;
}
export const directionsUrl = s => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${s.name}, ${s.address}, Maine`)}`;
// "Open now · until 10 PM" from an OpenStreetMap opening_hours line (the simple kinds used above)
export function openNow(hours, at = new Date()) {
  if (!hours) return null;
  const D = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], dn = at.getDay(), mins = at.getHours() * 60 + at.getMinutes();
  for (const part of hours.split(';').map(x => x.trim())) {
    const m = part.match(/^([A-Z][a-z])(?:-([A-Z][a-z]))?\s+(\d\d):(\d\d)-(\d\d):(\d\d)$/); if (!m) continue;
    const a = D.indexOf(m[1]), b = m[2] ? D.indexOf(m[2]) : a, inDays = a <= b ? dn >= a && dn <= b : dn >= a || dn <= b;
    if (!inDays) continue;
    const o = +m[3] * 60 + +m[4], c = +m[5] * 60 + +m[6];
    const t = n => { const h = Math.floor(n / 60) % 24, mm = n % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`; };
    return mins >= o && mins < c ? { open: true, text: c >= 1440 ? 'Open until midnight' : `Open until ${t(c)}` } : { open: false, text: mins < o ? `Opens at ${t(o)}` : 'Closed now' };
  }
  return { open: false, text: 'Closed today' };
}

// ---------- which store for this list ----------
// For each store: what the list costs there (house prices, minus deals that count), then the drive.
// Also the best split across two stores, if the savings beat the extra driving.
export function planTrip(pos, list = state.shopping.filter(e => !e.done)) {
  const chains = [...new Set(LOCAL_STORES.map(s => storeName(s.name)))];
  const home = pos || { lat: 44.1004, lon: -70.2148 }; // middle of Lewiston if location is off
  const costAt = (e, st) => { const p = unitPrice({ ...e, store: st }, st); if (!p) return null; const q = Number(e.qty) || 1; const d = dealForEntry({ ...e, store: st }); const off = d && storeName(d.store) === st ? savingsFor(d, q) : 0; return { price: p.price * q - off, sure: p.sure, off }; };
  const rows = chains.map(st => {
    const b = branch(st, pos); if (!b) return null;
    let total = 0, priced = 0, missing = 0, off = 0; const per = new Map();
    for (const e of list) { const c = costAt(e, st); if (!c) { missing++; continue; } total += c.price; off += c.off; priced++; per.set(e.id, c.price); }
    const miles = distanceM(home, b) / 1609 * 1.3 * 2; // road miles, there and back
    return { store: st, branch: b, total: Math.round(total * 100) / 100, off: Math.round(off * 100) / 100, priced, missing, miles: Math.round(miles * 10) / 10, drive: Math.round(miles * MILE_COST() * 100) / 100, per };
  }).filter(r => r && r.priced);
  const full = rows.filter(r => r.priced === Math.max(...rows.map(x => x.priced))).map(r => ({ ...r, all: Math.round((r.total + r.drive) * 100) / 100 })).sort((a, b) => a.all - b.all);
  let split = null;
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const A = rows[i], B = rows[j]; let t = 0, n = 0; const where = {};
    for (const e of list) { const a = A.per.get(e.id), b = B.per.get(e.id); if (a == null && b == null) continue; n++; if (b == null || (a != null && a <= b)) { t += a; where[e.id] = A.store; } else { t += b; where[e.id] = B.store; } }
    const miles = (distanceM(home, A.branch) + distanceM(A.branch, B.branch) + distanceM(B.branch, home)) / 1609 * 1.3, all = t + miles * MILE_COST();
    if (n >= (full[0]?.priced || 0) && (!split || all < split.all)) split = { stores: [A.store, B.store], total: Math.round(t * 100) / 100, miles: Math.round(miles * 10) / 10, drive: Math.round(miles * MILE_COST() * 100) / 100, all: Math.round(all * 100) / 100, where };
  }
  const best = full[0] || null, worth = split && best && split.all < best.all - 0.5 ? split : null;
  return { rows: full, best, split: worth, unpriced: list.length - (best?.priced || 0), mileCost: MILE_COST() };
}
export { money };
