// Scan a package in the store: the right one crosses itself off; the wrong brand or size gets a warning first.
import { state, update, entryItem, setSubs, subsFor, storeName, money, parseQty, fmtQty } from '../store.js';
import { openSheet, esc, attr, toast, haptic, $, $$ } from './dom.js';
import { pic, entryPic } from './listadd.js';
import { judgeScan, unitPrice, savePrice, budget, setBudget } from '../services/trip.js';
import { hasNativeScanner, nativeScan, readBarcode } from '../services/vision.js';

const photo = () => new Promise(res => { const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }); i.setAttribute('capture', 'environment'); i.onchange = () => res(i.files[0] || null); i.addEventListener('cancel', () => res(null)); i.click(); });
export async function scanCode() {
  if (hasNativeScanner()) return nativeScan();
  const f = await photo(); if (!f) return null;
  const c = await readBarcode(f, { thorough: false }); if (!c) toast('Couldn’t read a barcode there. Fill the frame with it.', { icon: '📷' });
  return c;
}
// cross = (entryId) crosses it off; list = what's being shopped for now
export async function scanToCross({ list, cross, at }) {
  const code = await scanCode(); if (!code) return;
  const r = await judgeScan(code, list()), again = { action: 'Scan next', onAction: () => scanToCross({ list, cross, at }), ms: 6000 };
  if (r.kind === 'match') {
    // a deal on it: say so at the shelf, with the check one tap away
    const { dealForEntry, trust, savingsFor } = await import('../services/deals.js'), d = dealForEntry(r.entry);
    if (d) { cross(r.entry.id); haptic(30); const a = savingsFor(d, Number(r.entry.qty) || 1); return toast(`Right one! 🏷️ ${d.store}: ${d.valueLabel}${a ? `, saves ${money(a)}` : ''}${trust(d) === 'check' ? '. Check it?' : ''}`, { icon: '✅', action: trust(d) === 'check' ? 'Check deal' : 'Coupons', onAction: () => import('./deals.js').then(m => trust(d) === 'check' ? m.confirmSheet(d) : m.dealsPage('book')), ms: 8000 }); }
    cross(r.entry.id); haptic(30); return toast(`Right one! ${Number(r.entry.qty) > 1 ? `Get ${fmtQty(r.entry.qty)}. ` : ''}${r.entry.name}`, { icon: '✅', ...again }); }
  if (r.kind === 'done') return toast(`${r.entry.name} is already crossed off`, { icon: '☑️', ...again });
  if (r.kind === 'differs') return differs(r, { list, cross, at });
  if (r.kind === 'extra') return extra(r, { list, cross, at });
  unknown(code, { list, cross, at });
}
const card = (t, img, name, brand, size, bad) => `<div class="sc-card"><small>${t}</small>${img}<b>${esc(name)}</b><span class="${bad.includes('brand') ? 'bad' : ''}">${esc(brand || '')}</span><span class="${bad.includes('size') ? 'bad' : ''}">${esc(size || '')}</span></div>`;
function differs(r, ctx) {
  const e = r.entry, p = r.product; haptic([80, 60, 80]); try { navigator.vibrate?.([120, 80, 120]); } catch { }
  openSheet({
    title: `⚠️ Different ${r.why.map(w => w === 'kind' ? 'kind' : w).join(' and ')}`,
    html: `<div class="sc-two">${card('On the list', entryPic(e, 'la-pic'), e.name, r.brand, r.size, [])}${card('You scanned', pic({ image: p.image, emoji: p.emoji || e.emoji }, 'la-pic'), p.name, p.brand, p.quantity, r.why)}</div>
      <button class="btn btn-brass btn-block" data-no style="margin-top:12px">Put it back, keep looking</button><button class="btn btn-ghost btn-block" data-yes style="margin-top:8px">Take it anyway</button><label class="row" style="gap:10px;margin-top:10px"><span class="toggle"><input type="checkbox" data-rem><i></i></span><span>It’s a fine swap. Remember it for next time.</span></label>`,
    onMount: (b, close) => {
      $('[data-no]', b).onclick = close;
      $('[data-yes]', b).onclick = () => {
        if ($('[data-rem]', b).checked) { const subs = subsFor(e.foodId, e.name), name = `${p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? p.brand + ' ' : ''}${p.name}`; if (!subs.some(s => s.name.toLowerCase() === name.toLowerCase())) setSubs(e.foodId, e.name, [...subs, { name, foodId: p.foodId || null, emoji: p.emoji || '🛒' }]); }
        // what actually goes home is what was scanned
        update(s => { const x = s.shopping.find(y => y.id === e.id); if (x) Object.assign(x, { name: p.name || x.name, brand: p.brand || '', size: p.quantity || '', kind: '', image: p.image || '', foodId: p.foodId || x.foodId, itemId: p.itemId || null }); }, 'list-edit');
        ctx.cross(e.id); haptic(20); close(); toast(`Took ${p.name} instead`, { icon: '🔁' });
      };
    },
  });
}
function extra(r, ctx) {
  const p = r.product;
  openSheet({
    title: 'Not on the list',
    html: `<div class="la-top">${pic({ image: p.image, emoji: p.emoji }, 'la-pic')}<div><b class="la-name">${esc(p.name)}</b><small class="muted">${esc([p.brand, p.quantity].filter(Boolean).join(' · '))}</small></div></div><button class="btn btn-brass btn-block" data-add style="margin-top:12px">Add it, I’m buying it</button>${ctx.list().some(e => !e.done) ? '<button class="btn btn-ghost btn-block" data-is style="margin-top:8px">It’s one of the things on the list</button>' : ''}<button class="btn btn-ghost btn-block" data-no style="margin-top:8px">Never mind</button>`,
    onMount: (b, close) => {
      $('[data-no]', b).onclick = close;
      $('[data-is]', b)?.addEventListener('click', () => { close(); setTimeout(() => unknown(r.product.barcode, ctx, p), 320); });
      $('[data-add]', b).onclick = async () => { const { addToList } = await import('../store.js'); addToList(p.itemId ? { itemId: p.itemId, qty: 1 } : { name: p.name, foodId: p.foodId || undefined, brand: p.brand, size: p.quantity, image: p.image, emoji: p.emoji, store: ctx.at() || undefined }); const e = state.shopping.filter(x => !x.done && (p.itemId ? x.itemId === p.itemId : true)).at(-1); if (e) ctx.cross(e.id); haptic(20); close(); toast(`Added ${p.name}`, { icon: '🛒' }); };
    },
  });
}
// the barcode isn't known anywhere: say which line it is, and it's known next time
function unknown(code, ctx, p = null) {
  const open = ctx.list().filter(e => !e.done);
  openSheet({
    title: p ? 'Which one is it?' : 'Don’t know that barcode yet',
    html: open.length ? `<p class="small muted" style="margin-top:0">Tap the one it is. I’ll know it next time.</p>${open.map((e, i) => `<button class="irow" data-i="${i}" style="width:100%;text-align:left">${entryPic(e, 'lthumb')}<span class="t"><b>${esc(e.name)}</b><small>${esc([e.brand, e.size].filter(Boolean).join(' · '))}</small></span></button>`).join('')}` : '<p class="muted">Nothing left on the list.</p>',
    onMount: (b, close) => $$('[data-i]', b).forEach(x => x.onclick = () => { const e = open[Number(x.dataset.i)], it = e.itemId ? entryItem(e) : null; if (it && !it.barcode) update(s => { const y = s.items.find(z => z.id === it.id); if (y) y.barcode = String(code); }, 'item-save'); ctx.cross(e.id); haptic(20); close(); toast(`${e.name} crossed off`, { icon: '✅' }); }),
  });
}

// what one costs here
export function priceSheet(e, at) {
  const p = unitPrice(e, at), st = storeName(at || e.store);
  openSheet({
    title: 'Price', html: `<div class="la-top">${entryPic(e, 'la-pic')}<div><b class="la-name">${esc(e.name)}</b><small class="muted">${st ? `At ${esc(st)}` : ''}</small></div></div><label class="field" style="margin-top:12px"><span>Price for one ${esc(e.unit === 'ea' ? '' : e.unit)}</span><input class="input" data-p inputmode="decimal" placeholder="3.49" value="${p ? p.price.toFixed(2) : ''}" style="font-size:24px"></label><button class="btn btn-brass btn-block" data-ok>Save</button>`,
    onMount: (b, close) => { const i = $('[data-p]', b); setTimeout(() => { i.focus(); i.select(); }, 350); const ok = () => { const v = Number(String(i.value).replace(/[^0-9.]/g, '')); if (!(v > 0)) return toast('Type the price', { icon: '💲' }); savePrice(e, v, at); haptic(); close(); }; $('[data-ok]', b).onclick = ok; i.onkeydown = k => { if (k.key === 'Enter') ok(); }; },
  });
}
export function budgetSheet(done) {
  openSheet({
    title: '💵 Budget', html: `<label class="field"><span>Spend no more than (leave empty for none)</span><input class="input" data-b inputmode="decimal" placeholder="150" value="${budget() || ''}" style="font-size:24px"></label><div class="row wrap" style="gap:6px;margin-bottom:12px">${[50, 100, 150, 200, 300].map(x => `<button class="chip" data-q="${x}">${money(x).replace('.00', '')}</button>`).join('')}</div><button class="btn btn-brass btn-block" data-ok>Save</button>`,
    onMount: (b, close) => { $$('[data-q]', b).forEach(x => x.onclick = () => { $('[data-b]', b).value = x.dataset.q; haptic(); }); $('[data-ok]', b).onclick = () => { setBudget(parseQty(String($('[data-b]', b).value).replace(/[$]/g, '')) || 0); close(); done?.(); }; },
  });
}
export { attr };
