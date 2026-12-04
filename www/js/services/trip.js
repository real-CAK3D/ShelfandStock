// While shopping: what it's adding up to, what's been learned about the store's layout, and what a scanned package is.
import { state, update, uid, today, who, storeName, entryItem, priceInfo, aisleOrder, parseQty } from '../store.js';
import { lookupBarcode } from './off.js';

// ---------- money ----------
const BUDGET = 'shelfstock.budget';
export const budget = () => { try { return Number(localStorage.getItem(BUDGET)) || 0; } catch { return 0; } };
export function setBudget(n) { try { n > 0 ? localStorage.setItem(BUDGET, String(n)) : localStorage.removeItem(BUDGET); } catch { } }
// what one of these costs: this exact thing at this store, then anywhere, then the food, then what was paid for the one at home
export function unitPrice(e, at = '') {
  const st = storeName(at || e.store), n = (e.name || '').toLowerCase(), b = (e.brand || '').toLowerCase();
  const mine = (state.prices || []).filter(p => (p.name || '').toLowerCase() === n && (!p.brand || !b || p.brand.toLowerCase() === b));
  const here = mine.filter(p => storeName(p.store) === st).at(-1) || mine.at(-1);
  if (here && (storeName(here.store) === st || !st)) return { price: Number(here.price), sure: true };
  const pi = priceInfo(e.foodId, e.name), f = pi.byStore.find(p => p.store === st);
  if (f) return { price: Number(f.price), sure: !e.itemId };
  if (here) return { price: Number(here.price), sure: false };
  const it = entryItem(e); if (it && Number(it.price) > 0) return { price: Number(it.price), sure: false };
  return pi.last ? { price: Number(pi.last.price), sure: false } : null;
}
export function totals(list, at = '') {
  let cart = 0, all = 0, noPrice = 0, guess = false;
  for (const e of list) { const p = unitPrice(e, at); if (!p) { noPrice++; continue; } const t = p.price * (Number(e.qty) || 1); all += t; if (e.done) cart += t; if (!p.sure) guess = true; }
  return { cart, all, noPrice, guess };
}
export function savePrice(e, price, at = '') {
  const store = storeName(at || e.store);
  update(s => { s.prices ||= []; s.prices.push({ id: uid(), foodId: e.foodId || null, name: e.name, brand: e.brand || '', store, storeId: null, price: Math.round(price * 100) / 100, date: today(), by: who() }); s.prices = s.prices.slice(-1500); }, 'price');
}

// ---------- the store's layout, learned from the order things get crossed off ----------
const SEQ = 'shelfstock.walk';
const key = e => e.foodId || (e.name || '').toLowerCase();
const loadSeq = () => { try { return JSON.parse(localStorage.getItem(SEQ) || '[]'); } catch { return []; } };
const saveSeq = v => { try { localStorage.setItem(SEQ, JSON.stringify(v)); } catch { } };
export function noteCross(e, at) {
  const st = storeName(at || e.store); if (!st) return;
  const seq = loadSeq().filter(x => Date.now() - x.t < 6 * 36e5 && x.id !== e.id);
  if (e.done) seq.push({ id: e.id, st, i: e.itemId || '', k: key(e), c: e.cat || '', t: Date.now() });
  saveSeq(seq);
}
const walkOf = st => (state.walks || []).find(w => w.id === 'walk-' + st.toLowerCase());
export const learned = st => Number(walkOf(storeName(st))?.trips) || 0;
export function finishWalk() {
  const seq = loadSeq(); saveSeq([]);
  for (const st of new Set(seq.map(x => x.st))) {
    const s1 = seq.filter(x => x.st === st).sort((a, b) => a.t - b.t);
    // too few to say anything, or all ticked off at once afterwards: not a walk through the store
    if (s1.length < 4 || s1.at(-1).t - s1[0].t < 20000 * (s1.length - 1) / 2) continue;
    update(s => {
      s.walks ||= []; const id = 'walk-' + st.toLowerCase(); let w = s.walks.find(x => x.id === id); if (!w) { w = { id, store: st, trips: 0, pos: {}, cat: {} }; s.walks.push(w); }
      w.trips++;
      const blend = (m, k, v) => { const o = m[k]; if (!o) m[k] = [Math.round(v * 1000) / 1000, 1]; else { const n = Math.min(5, o[1]); m[k] = [Math.round((o[0] * n + v) / (n + 1) * 1000) / 1000, Math.min(5, n + 1)]; } };
      s1.forEach((x, i) => { const v = i / (s1.length - 1); blend(w.pos, x.k, v); if (x.i) blend(w.pos, 'i:' + x.i, v); if (x.c) blend(w.cat, x.c, v); });
    }, 'walk');
  }
}
// sort lines the way you walk that store; by aisle until it's been walked once
export function walkSort(st) {
  const w = walkOf(storeName(st));
  return (x, y) => {
    if (w?.trips) { const at = e => w.pos['i:' + e.itemId]?.[0] ?? w.pos[key(e)]?.[0] ?? w.cat[e.cat]?.[0] ?? (aisleOrder(e.aisle)[0] ? .98 : Math.min(.97, aisleOrder(e.aisle)[1] / 30)); const d = at(x) - at(y); if (d) return d; }
    const a = aisleOrder(x.aisle), c = aisleOrder(y.aisle); return a[0] - c[0] || a[1] - c[1] || a[2].localeCompare(c[2]);
  };
}
export const forgetWalk = st => update(s => { s.walks = (s.walks || []).map(w => w.id === 'walk-' + storeName(st).toLowerCase() ? { ...w, trips: 0, pos: {}, cat: {} } : w); }, 'walk');

// ---------- scanning ----------
const bare = c => String(c || '').replace(/\D/g, '').replace(/^0+/, '');
const WT = { oz: 28.35, ounce: 28.35, ounces: 28.35, lb: 453.6, lbs: 453.6, pound: 453.6, pounds: 453.6, g: 1, gram: 1, grams: 1, kg: 1000, ml: 1, l: 1000, liter: 1000, litre: 1000, 'fl oz': 29.57, floz: 29.57, gal: 3785, gallon: 3785, qt: 946, pt: 473, ct: 1, count: 1 };
export function sizeOf(t) { const m = String(t || '').toLowerCase().replace(/,/g, '.').match(/(\d+(?:\.\d+)?(?:\s+\d\/\d)?)\s*-?\s*(fl\.?\s*oz|floz|ounces?|oz|lbs?|pounds?|grams?|kg|g|ml|liters?|litres?|l|gallons?|gal|qt|pt|ct|count)\b/); if (!m) return null; const u = m[2].replace(/\.|\s+/g, m[2].startsWith('fl') ? '' : ' ').trim(); const k = u.startsWith('fl') ? 'fl oz' : WT[u] ? u : u.replace(/s$/, ''); return WT[k] ? { v: parseQty(m[1]) * WT[k], kind: /ct|count/.test(k) ? 'n' : /ml|l$|liter|litre|gal|qt|pt|fl/.test(k) ? 'v' : 'w' } : null; }
export const sameSize = (a, b) => { const x = sizeOf(a), y = sizeOf(b); return !x || !y || x.kind !== y.kind || Math.abs(x.v - y.v) / Math.max(x.v, y.v) < .06; };
const brandy = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const sameBrand = (a, b) => { const x = brandy(a), y = brandy(b); return !x || !y || x.includes(y) || y.includes(x); };
const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2).map(w => w.replace(/s$/, ''));
// what a scanned barcode is to this list: { kind: 'match' | 'done' | 'differs' | 'extra' | 'unknown', entry, product, why }
export async function judgeScan(code, list = state.shopping) {
  const c = bare(code), wants = e => { const it = entryItem(e); return it && (it.barcode && bare(it.barcode) === c); };
  const open = list.filter(e => !e.done), hit = open.find(e => e.itemId && wants(e)) || open.find(e => !e.itemId && wants(e));
  if (hit) return { kind: 'match', entry: hit };
  const was = list.find(e => e.done && wants(e)); if (was) return { kind: 'done', entry: was };
  const own = state.items.find(i => i.barcode && bare(i.barcode) === c);
  const p = own ? { barcode: code, name: own.name, brand: own.brand || '', quantity: own.size || '', image: own.image || '', foodId: own.foodId, emoji: own.emoji, itemId: own.id } : await lookupBarcode(code).catch(() => null);
  if (!p) return { kind: 'unknown', code };
  const pw = new Set(words(`${p.name} ${p.brand}`));
  const score = e => { const it = entryItem(e), ew = words(e.name); let s = 0; if (p.foodId && (e.foodId === p.foodId || it?.foodId === p.foodId)) s += 4; const n = ew.filter(w => pw.has(w)).length; s += ew.length ? n / ew.length * 3 : 0; if (e.brand && sameBrand(e.brand, p.brand) && p.brand) s += 1; return s; };
  const best = open.map(e => ({ e, s: score(e) })).sort((a, b) => b.s - a.s)[0];
  if (!best || best.s < 3) return { kind: 'extra', product: p };
  const e = best.e, it = e.itemId ? entryItem(e) : null, brand = e.brand || it?.brand || '', size = e.size || it?.size || '', why = [];
  if (brand && p.brand && !sameBrand(brand, p.brand)) why.push('brand');
  if (size && p.quantity && !sameSize(size, p.quantity)) why.push('size');
  if (!why.length && it && it.name && words(it.name).filter(w => !pw.has(w) && !words(brand).includes(w)).length > words(it.name).length / 2) why.push('kind');
  return why.length ? { kind: 'differs', entry: e, product: p, why, brand, size } : { kind: 'match', entry: e, product: p };
}
