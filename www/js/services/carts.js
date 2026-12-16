// Carts at the stores' own sites. What to buy, at which store, which exact product, and how it went.
// The app never holds a store password or a card, and never places an order: the person does that on the store's page.

import { state, update, uid, who, storeName, suggestions, addToList, usualStore, addTrip, today } from '../store.js';
import { unitPrice } from './trip.js';
import { storeSales, isCoupon, saleFit, branch, MILE_COST } from './deals.js';
import { storeSearchUrl, distanceM } from './stores.js';

// how: auto = we fill it; walk = one thing at a time on the store's page; list = no online cart, so a list to carry or call in
export const CART_STORES = [
  { name: 'Hannaford', emoji: '🛒', how: 'auto', url: 'https://hannaford.com/home', cart: 'https://hannaford.com/cart', note: 'Fills itself, if their site allows it' },
  { name: "Shaw's", emoji: '🛒', how: 'walk', cart: 'https://www.shaws.com/erums/cart', note: 'You tap Add; sign in there first' },
  { name: 'Walmart', emoji: '🏬', how: 'walk', cart: 'https://www.walmart.com/cart', note: 'You tap Add' },
  { name: 'Dollar General', emoji: '💵', how: 'walk', cart: 'https://www.dollargeneral.com/cart', note: 'You tap Add' },
  { name: 'Family Dollar', emoji: '💵', how: 'walk', cart: 'https://www.familydollar.com/cart', note: 'You tap Add' },
  { name: 'Dollar Tree', emoji: '💵', how: 'walk', cart: 'https://www.dollartree.com/cart', note: 'You tap Add' },
  { name: 'Market Basket', emoji: '🛒', how: 'list', note: 'A list to carry' },
  { name: "Bourque's Market", emoji: '🥩', how: 'list', phone: '207-782-1385', address: '644 Sabattus Street, Lewiston', note: 'A list to call in' },
];
export const cartStore = name => CART_STORES.find(s => storeName(s.name) === storeName(name)) || null;
export const canOpenCart = () => !!window.LarderNative?.openCart;

const keyOf = l => l.itemId ? 'i:' + l.itemId : l.foodId ? 'f:' + l.foodId + (l.brand ? ':' + l.brand.toLowerCase() : '') : 'n:' + String(l.name).toLowerCase();
const itemOf = l => l.itemId ? state.items.find(i => i.id === l.itemId) : null;
const line = (x, why, on, from) => { const it = itemOf(x) || {}; return { k: uid(), entryId: from === 'list' ? x.id : null, itemId: x.itemId || null, foodId: x.foodId || null, name: x.name, brand: x.brand || it.brand || '', kind: x.kind || it.kind || '', size: x.size || it.size || '', emoji: x.emoji || it.emoji || '🛒', image: x.image || it.image || '', ownPhoto: it.ownPhoto || '', barcode: it.barcode || '', qty: buyQty(x.qty, x.unit), usual: storeName(x.store || it.store || '') || usualStore(x.foodId, x.name) || '', store: '', why, on, from }; };
// "2 cups" or "1.5 lb" on a list is one package to a store; only things you count are counted
const COUNTED = new Set(['ea', 'each', 'box', 'can', 'jar', 'bag', 'bottle', 'pack', 'packet', 'carton', 'loaf', 'tub', 'container', 'canister', 'jug', 'gal', 'roll', 'pouch', 'tin', 'sleeve', 'set', 'lb', 'dozen', '']);
const buyQty = (q, unit = '') => COUNTED.has(String(unit)) ? Math.min(24, Math.max(1, Math.ceil(Number(q) || 1))) : 1;

const uniq = ls => { const seen = new Set(); return ls.filter(l => { const k = keyOf(l); if (seen.has(k)) return false; seen.add(k); return true; }); };
// Everything there is a reason to buy: the list, then what's low, out or needed for planned meals.
export function autoLines() {
  return uniq([...state.shopping.filter(e => !e.done).map(e => line(e, 'On your list', true, 'list')),
    ...suggestions().filter(s => s.group !== 'check').map(s => line(s, s.reason, !s.group, s.group ? 'maybe' : 'need'))]);
}
export const pickLines = () => autoLines().map(l => ({ ...l, on: false }));
export function kitchenSearch(q, have = []) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean), got = new Set(have.map(keyOf)); if (!w.length) return [];
  const hit = state.items.filter(i => w.every(x => `${i.name} ${i.brand || ''} ${i.kind || ''}`.toLowerCase().includes(x))).map(i => line({ ...i, itemId: i.id, qty: 1, unit: 'ea' }, 'From your kitchen', true, 'kitchen'));
  return uniq(hit).filter(l => !got.has(keyOf(l))).slice(0, 12);
}
export const typedLine = name => line({ name: name.trim().slice(0, 80), qty: 1, unit: 'ea' }, 'You typed it', true, 'typed');

// ---- which store ----
// what one costs at a store, from what the house paid, a product picked there before, or this week's flyer
function pricesFor(l) {
  const m = {}, put = (s, p, why) => { s = storeName(s); if (p > 0 && cartStore(s) && (!m[s] || p < m[s].price)) m[s] = { price: p, why }; };
  for (const s of CART_STORES) { const p = unitPrice({ ...l, store: s.name }, s.name); if (p?.sure) put(s.name, p.price, 'paid before'); }
  const pk = pickOf('Hannaford', l); if (pk?.price) put('Hannaford', pk.price, 'their site');
  for (const x of storeSales()) if (!isCoupon(x) && x.price && !x.unit && saleFit({ id: x.id, item: x.item }, l) >= .6) put(x.store, x.price / (x.n || 1), 'on sale');
  return m;
}
export function cheapest(lines, main = 'Hannaford') {
  const all = lines.map(l => ({ l, p: pricesFor(l) })); let save = 0, compared = 0;
  for (const { l, p } of all) {
    const best = Object.entries(p).sort((a, b) => a[1].price - b[1].price)[0], there = p[storeName(main)];
    l.store = storeName(main); l.storeWhy = '';
    if (best && there) compared++;
    if (best && best[0] !== storeName(main) && there && there.price - best[1].price > 0.05) { l.store = best[0]; const d = (there.price - best[1].price) * l.qty; save += d; l.storeWhy = `${money(best[1].price)} ${best[1].why}, ${money(there.price)} at ${main}`; }
    else if (best && best[0] === storeName(main)) l.storeWhy = `${money(best[1].price)} ${best[1].why}`;
  }
  const extra = [...new Set(lines.map(l => l.store))].filter(s => s !== storeName(main)), home = { lat: 44.1004, lon: -70.2148 };
  const drive = extra.reduce((n, s) => { const b = branch(s), m = branch(main); return n + (b && m ? Math.max(0, distanceM(home, m) + distanceM(m, b) + distanceM(b, home) - 2 * distanceM(home, m)) / 1609 * 1.3 * MILE_COST() : 0); }, 0);
  return { save, drive, compared, extra, far: extra.filter(s => !branch(s)) };
}
const money = n => '$' + (Number(n) || 0).toFixed(2);

// ---- the exact product the house buys at a store ----
export const pickOf = (store, l) => (state.cartPicks || []).find(p => p.id === `${storeName(store)}|${keyOf(l)}`) || null;
export function savePicks(store, lines) {
  update(s => {
    const m = new Map((s.cartPicks ||= []).map(p => [p.id, p]));
    for (const l of lines) if (l.prod) { const id = `${storeName(store)}|${keyOf(l)}`; m.delete(id); m.set(id, { id, prod: l.prod.id, upc: l.prod.upc, name: l.prod.name, size: l.prod.size, price: l.prod.price, img: l.prod.img, by: who(), ts: Date.now() }); }
    s.cartPicks = [...m.values()].slice(-600);
  }, 'cart-picks');
}

// ---- talking to the store's page (Android app) ----
const open = job => new Promise(res => {
  window.__cartDone = r => { window.__cartDone = null; let j = null; try { j = JSON.parse(r); } catch { } res(j || { finished: false, added: [] }); };
  window.LarderNative.openCart(JSON.stringify(job));
});
const txt = (v, n) => String(v ?? '').slice(0, n), num = v => Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null;
// What comes back came from a web page: only plain numbers, short text and the store's own pictures get in.
const product = p => p && Number.isSafeInteger(Number(p.id)) && Number(p.id) > 0 ? { id: Number(p.id), name: txt(p.name, 140), size: txt(p.size, 40), price: num(p.price), was: num(p.was), img: /^https:\/\/i\d?\.peapod\.com\/[\w./-]+$/.test(p.img || '') ? p.img : '', upc: txt(p.upc, 14).replace(/\D/g, ''), shelf: txt(p.shelf, 16), weigh: !!p.weigh, out: !!p.out, coupon: !!p.coupon } : null;
const ask = l => [...new Set([[l.brand, l.name].filter(Boolean).join(' '), l.name])].map(s => s.slice(0, 80));

export async function findAtHannaford(lines, more = false) {
  const st = cartStore('Hannaford');
  const r = await open({ mode: 'find', title: 'Finding your things at Hannaford', url: st.url, lines: lines.map(l => ({ k: l.k, name: l.name, barcode: l.barcode, pickUpc: more ? '' : pickOf('Hannaford', l)?.upc || '', more, q: ask(l) })) });
  const by = new Map((Array.isArray(r.lines) ? r.lines : []).map(x => [x?.k, x]));
  for (const l of lines) {
    const x = by.get(l.k); if (!x) continue;
    l.found = (Array.isArray(x.found) ? x.found : []).slice(0, 6).map(product).filter(Boolean); l.exact = !!x.exact;
    l.prod = l.found.find(p => !p.out) || null; l.asked = true;
  }
  return r.refused ? 'refused' : !!r.finished;
}
export const fillHannaford = lines => { const st = cartStore('Hannaford'); return open({ mode: 'fill', title: 'Your Hannaford cart', url: st.url, cartUrl: st.cart, lines: lines.map(l => ({ k: l.k, id: l.prod.id, name: l.name, qty: l.qty })) }); };
export const walkStore = (name, lines) => { const st = cartStore(name); return open({ mode: 'walk', title: `Your ${name} cart`, cartUrl: st.cart, lines: lines.map(l => ({ k: l.k, name: l.name, qty: String(l.qty), url: storeSearchUrl(name, l) })) }); };
export const openCartPage = name => window.open(cartStore(name)?.cart || '', '_blank', 'noopener');

// ---- carts made here, so anyone in the house sees them, and any of them can be made again ----
export const carts = () => (state.carts || []).slice().sort((a, b) => b.ts - a.ts);
export const waitingCarts = () => carts().filter(c => c.status === 'filled' && Date.now() - c.ts < 7 * 864e5);
export function saveCart(store, lines, { how = '', day = '', time = '', total = null } = {}) {
  const c = { id: uid(), store: storeName(store), by: who(), ts: Date.now(), status: 'filled', how, day, time, total, lines: lines.map(l => ({ name: l.name, qty: l.qty, emoji: l.emoji, brand: l.brand, size: l.size, foodId: l.foodId, itemId: l.itemId, price: l.prod?.price ?? null })) };
  // things that weren't on the list go on it, so nobody buys them twice
  for (const l of lines) if (!l.entryId) addToList({ name: l.name, foodId: l.foodId, itemId: l.itemId, emoji: l.emoji, brand: l.brand, size: l.size, qty: l.qty, store, reason: 'In the cart' });
  update(s => { s.carts = [...(s.carts || []), c].slice(-30); }, 'cart');
  return c;
}
const entryFor = (l, store) => state.shopping.find(e => !e.done && (l.itemId ? e.itemId === l.itemId : e.name.toLowerCase() === l.name.toLowerCase())) || state.shopping.find(e => !e.done && l.foodId && e.foodId === l.foodId && (!e.store || storeName(e.store) === store));
// they placed the order: tick the things off (Put away shows up), and put the pickup on the calendar
export function markOrdered(id) {
  const c = (state.carts || []).find(x => x.id === id); if (!c || c.status === 'ordered') return;
  const ids = new Set(c.lines.map(l => entryFor(l, c.store)?.id).filter(Boolean));
  update(s => { const x = s.carts.find(y => y.id === id); x.status = 'ordered'; x.orderedTs = Date.now(); for (const e of s.shopping) if (ids.has(e.id)) e.done = true; }, 'cart');
  if (c.day && c.day >= today()) addTrip({ date: c.day, cutoff: '', store: c.store, note: `${c.how === 'delivery' ? 'Delivery' : 'Pickup'}${c.time ? ', ' + c.time : ''}` });
}
export const dropCart = id => update(s => { s.carts = (s.carts || []).filter(c => c.id !== id); }, 'cart');

// ---- again ----
// carts made before, days you shopped, and what gets bought most
export function repeats() {
  const out = carts().slice(0, 8).map(c => ({ id: c.id, emoji: cartStore(c.store)?.emoji || '🛒', title: `${c.store}, ${new Date(c.ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`, store: c.store, lines: c.lines }));
  const days = new Map(), often = new Map();
  for (const h of state.history || []) {
    if (h.skip || h.type !== 'bought') continue;
    const d = new Date(h.ts).toDateString(); (days.get(d) || days.set(d, new Map()).get(d)).set(h.name, h);
    const k = h.foodId || h.name, o = often.get(k) || { ...h, n: 0 }; o.n++; often.set(k, o);
  }
  const staples = [...often.values()].filter(x => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 25);
  if (staples.length >= 3) out.unshift({ id: 'often', emoji: '🔁', title: 'What you buy most', store: '', lines: staples.map(h => ({ ...h, qty: 1 })) });
  for (const [d, m] of [...days].reverse().slice(0, 5)) if (m.size > 1) out.push({ id: 'd' + d, emoji: '🧾', title: `Shopped ${new Date(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`, store: '', lines: [...m.values()] });
  return out;
}
export const repeatLines = r => uniq(r.lines.map(l => { const it = l.itemId && state.items.some(i => i.id === l.itemId) ? l.itemId : null, e = state.shopping.find(x => !x.done && (it ? x.itemId === it : x.name === l.name)); return { ...line({ ...l, itemId: it, unit: 'ea' }, r.title, true, 'again'), entryId: e?.id || null }; }));

// a list to carry or call in: onto the shared list, at that store
export function linesToList(store, lines) {
  for (const l of lines) {
    if (l.entryId && state.shopping.some(x => x.id === l.entryId)) update(s => { const y = s.shopping.find(z => z.id === l.entryId); y.store = storeName(store); y.qty = l.qty; }, 'list-store');
    else addToList({ name: l.name, foodId: l.foodId, itemId: l.itemId, emoji: l.emoji, brand: l.brand, size: l.size, qty: l.qty, store, reason: l.why });
  }
}
