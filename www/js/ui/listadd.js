// Putting things on the list with their picture: which one exactly, how many, and from which store. And the restock
// board: every thing in the house as a picture, tap to add one, tap again for two.

import { state, update, addToList, entryItem, usualStore, storeName, aisleAt, priceInfo, money, groupQty, isLead, isPaused, fmtQty, parseQty, catOf, needsBuying, runsOutIn, tint } from '../store.js';
import { FOOD_BY_ID, GEAR_CATS, CATEGORIES } from '../data/foods.js';
import { openSheet, esc, attr, icon, toast, haptic, $, $$, imgTag } from './dom.js';
import { storeEmoji } from '../services/stores.js';

export const pic = (x, cls = 'thumb') => { const src = x?.image; return src ? (String(src).startsWith('photo:') ? imgTag(src, `class="${cls}" loading="lazy"`, x.emoji || '🛒') : `<img class="${cls}" src="${attr(src)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${cls}',textContent:'${esc(x.emoji || '🛒')}'}))">`) : `<span class="${cls}">${esc(x?.emoji || '🛒')}</span>`; };
// a line's picture: its own, else the thing in the house it means
export const entryPic = (e, cls = 'thumb') => { const it = entryItem(e); return pic({ image: e.image || it?.image, emoji: e.emoji && e.emoji !== '🛒' ? e.emoji : it?.emoji || e.emoji }, cls); };
const label = it => `${it.brand && !it.name.toLowerCase().includes(it.brand.toLowerCase()) ? it.brand + ' ' : ''}${it.name}`;
export const stores = () => [...new Set([...state.shopping.map(x => x.store), ...(state.stores || []).map(x => x.name), ...(state.prices || []).map(p => p.store), ...state.items.map(i => i.store)].map(storeName).filter(Boolean))].slice(0, 8);
// how many were bought last time, when that says more than 1
const usualQty = it => { const h = (state.history || []).filter(x => !x.skip && x.type === 'bought' && (it.foodId ? x.foodId === it.foodId && x.name === it.name : x.name === it.name)).at(-1); return Math.max(1, Math.min(12, Math.round(Number(h?.qty) || 1))); };

// one thing: picture, amount, store. e = a line already on the list (to change it), or it = a thing to add
export function listSheet({ item = null, entry = null, pick = null, qty = null, unit = '' } = {}) {
  const src = entry || item || pick, it = item || (entry ? entryItem(entry) : null), name = entry ? entry.name : item ? label(item) : pick.name;
  let n = entry ? Number(entry.qty) || 1 : qty || (it && !entry ? usualQty(it) : 1), store = entry ? storeName(entry.store) : storeName(src.store) || usualStore(src.foodId, src.name);
  const image = entry?.image || it?.image || pick?.image || '';
  openSheet({
    title: entry ? 'On the list' : 'Add to the list',
    html: `<div class="la-top">${pic({ image, emoji: src.emoji }, 'la-pic')}<div style="min-width:0"><b class="la-name">${esc(name)}</b>${[src.kind || it?.kind, src.size || it?.size].filter(Boolean).length ? `<small class="muted">${esc([src.kind || it?.kind, src.size || it?.size].filter(Boolean).join(' · '))}</small>` : ''}${it ? `<small class="muted" style="display:block">${groupQty(it) > 0 ? `${fmtQty(groupQty(it))} ${esc(it.unit)} in the house` : 'None in the house'}</small>` : ''}</div></div>
      <div class="group-h">How many<span class="line"></span></div>
      <div class="row" style="gap:10px;align-items:center"><div class="stepper la-step"><button type="button" data-d="-1" aria-label="Fewer">−</button><input data-n inputmode="decimal" value="${fmtQty(n)}" aria-label="How many"><button type="button" data-d="1" aria-label="More">+</button></div><span class="muted">${esc(entry?.unit || it?.unit || unit || pick?.unit || '')}</span>${[1, 2, 3, 4].map(x => `<button class="chip" data-q="${x}">${x}</button>`).join('')}</div>
      <div class="group-h">Store<span class="line"></span></div><div class="row wrap" data-st style="gap:6px"></div>
      <label class="field" style="margin-top:12px"><span>Note</span><input class="input" data-note maxlength="80" value="${attr(entry?.note || '')}" placeholder="The big one, on sale…"></label>
      <div class="row" style="gap:8px">${entry ? `<button class="btn btn-ghost" data-rm style="color:var(--tomato)">${icon('trash')} Take off</button>` : ''}<button class="btn btn-brass grow" data-ok>${entry ? 'Save' : '🛒 Add to the list'}</button></div>`,
    onMount: (b, close) => {
      const N = $('[data-n]', b), mark = () => $$('[data-q]', b).forEach(x => x.classList.toggle('on', Number(x.dataset.q) === parseQty(N.value)));
      $$('[data-d]', b).forEach(x => x.onclick = () => { const v = parseQty(N.value) || 1; N.value = fmtQty(Math.max(1, v + Number(x.dataset.d))); haptic(); mark(); });
      $$('[data-q]', b).forEach(x => x.onclick = () => { N.value = x.dataset.q; haptic(); mark(); }); N.oninput = mark; mark();
      const draw = () => {
        const pi = priceInfo(src.foodId, src.name), list = [...new Set([store, ...stores()].filter(Boolean))];
        $('[data-st]', b).innerHTML = [...list, ''].map(s => { const p = pi.byStore.find(x => x.store === s); return `<button class="chip ${s === store ? 'on' : ''}" data-s="${attr(s)}">${s ? `${storeEmoji(s)} ${esc(s)}${p ? ` · ${money(p.price)}` : ''}` : 'Anywhere'}</button>`; }).join('');
        $$('[data-s]', b).forEach(x => x.onclick = () => { store = x.dataset.s; haptic(); draw(); });
      };
      draw();
      $('[data-rm]', b)?.addEventListener('click', () => { update(s => { s.shopping = s.shopping.filter(x => x.id !== entry.id); }, 'list-del'); close(); toast(`Took off ${name}`, { icon: '🛒' }); });
      $('[data-ok]', b).onclick = () => {
        const q = parseQty(N.value); if (!(q > 0)) return toast('How many?', { icon: '🔢' });
        const note = $('[data-note]', b).value.trim();
        if (entry) update(s => { const x = s.shopping.find(y => y.id === entry.id); if (!x) return; x.qty = q; x.note = note; if (storeName(x.store) !== store) { x.store = store; x.aisle = aisleAt(store, x.foodId, x.name); } }, 'list-edit');
        else addToList({ ...(item ? { itemId: item.id } : { name: pick.name, foodId: pick.foodId || undefined, emoji: pick.emoji, cat: pick.cat, brand: pick.brand, size: pick.size, image: pick.image }), qty: q, unit: it?.unit || unit || pick?.unit, store, anyStore: !store, note });
        haptic(20); close(); if (!entry) toast(`${fmtQty(q)} × ${name}${store ? ` · ${store}` : ''}`, { icon: '🛒' });
      };
    },
  });
}

// every word typed starts a word of the thing's name ("rice" isn't "price")
const text = i => ` ${i.name} ${i.brand || ''} ${i.kind || ''} ${FOOD_BY_ID[i.foodId]?.name || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
const hits = (i, w) => { const s = text(i); return w.every(x => s.includes(' ' + x)); };
const split = q => q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
// things in the house that match what's being typed, for the picker
export function houseHits(q, limit = 6) {
  const w = split(q), full = w.join(' '); if (!w.length) return [];
  return state.items.filter(i => isLead(i) && !GEAR_CATS.has(i.cat) && hits(i, w)).map(i => { const nm = split(i.name).join(' '), food = split(FOOD_BY_ID[i.foodId]?.name || '').join(' '); return { i, s: 5 + (nm === full ? 5 : 0) + (food === full || food === full + 's' ? 4 : 0) + (nm.endsWith(full) ? 2 : 0) - .4 * Math.max(0, nm.split(' ').length - w.length) + (groupQty(i) === 0 ? .5 : 0) }; })
    .filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, limit).map(({ i }) => ({ itemId: i.id, name: label(i), image: i.image, emoji: i.emoji, note: `${groupQty(i) > 0 ? `${fmtQty(groupQty(i))} ${i.unit} here` : 'None left'}${i.size ? ` · ${i.size}` : ''}` }));
}

// the restock board
export function restockBoard() {
  openSheet({
    title: '🧺 Restock', cls: 'board-sheet',
    html: `<div class="search" style="margin:0 0 8px">${icon('search')}<input class="input" data-q placeholder="Find something in the house…" autocomplete="off"></div>
      <div class="chips" data-f style="margin:0 0 6px"></div><div class="chips" data-st style="margin:0 0 8px"></div><div class="board" data-grid></div><button class="btn btn-brass btn-block" data-done style="margin-top:10px">Done</button>`,
    onMount: (b, close) => {
      let f = 'low', q = '', store = null, limit = 60; // store null = each thing's usual one
      const all = state.items.filter(i => isLead(i) && !GEAR_CATS.has(i.cat));
      const low = i => !isPaused(i) && (needsBuying(i) || groupQty(i) === 0 || (runsOutIn(i) ?? 99) <= 7 || (groupQty(i) <= 1 && i.foodId));
      const cats = [...new Set(all.map(i => i.cat))].sort((x, y) => CATEGORIES.findIndex(c => c.id === x) - CATEGORIES.findIndex(c => c.id === y));
      const onList = i => state.shopping.find(e => !e.done && (e.itemId === i.id || (!e.itemId && i.foodId && e.foodId === i.foodId && (!e.brand || e.brand === i.brand)) || (!e.itemId && !i.foodId && e.name.toLowerCase() === i.name.toLowerCase())));
      const draw = () => {
        $('[data-f]', b).innerHTML = [['low', '📉 Low or out'], ['all', 'Everything'], ...cats.map(c => [c, `${catOf(c).emoji} ${catOf(c).name}`])].map(([k, l]) => `<button class="chip ${k === f ? 'on' : ''}" data-k="${attr(k)}">${esc(l)}</button>`).join('');
        $('[data-st]', b).innerHTML = `<button class="chip ${store == null ? 'on' : ''}" data-s="*">Usual store</button>${stores().map(s => `<button class="chip ${s === store ? 'on' : ''}" data-s="${attr(s)}">${storeEmoji(s)} ${esc(s)}</button>`).join('')}`;
        const w = split(q);
        const list = all.filter(i => w.length ? hits(i, w) : f === 'all' || (f === 'low' ? low(i) || onList(i) : i.cat === f)).sort((x, y) => (f === 'low' ? groupQty(x) - groupQty(y) : 0) || label(x).localeCompare(label(y)));
        $('[data-grid]', b).innerHTML = list.slice(0, limit).map(i => { const e = onList(i); return `<div class="bd ${e ? 'on' : ''}" style="${tint(i.cat)}"><button class="bd-add" data-i="${attr(i.id)}" aria-label="Add ${attr(label(i))}">${pic(i, 'bd-pic')}<b>${esc(label(i))}</b><small>${groupQty(i) > 0 ? `${fmtQty(groupQty(i))} here` : 'None left'}</small></button>${e ? `<span class="bd-n">${fmtQty(e.qty)}</span><button class="bd-less" data-less="${attr(e.id)}" aria-label="One less">−</button>` : ''}</div>`; }).join('') + (list.length > limit ? `<button class="btn btn-ghost btn-sm" data-more style="grid-column:1/-1">Show more (${list.length - limit})</button>` : '') || '<p class="muted small" style="grid-column:1/-1">Nothing here.</p>';
        $$('[data-k]', b).forEach(x => x.onclick = () => { f = x.dataset.k; limit = 60; haptic(); draw(); }); $$('[data-s]', b).forEach(x => x.onclick = () => { store = x.dataset.s === '*' ? null : x.dataset.s; haptic(); draw(); });
        $$('[data-i]', b).forEach(x => x.onclick = () => { const i = state.items.find(y => y.id === x.dataset.i); if (!i) return; haptic(12); const e = onList(i); if (e) update(s => { const y = s.shopping.find(z => z.id === e.id); y.qty = Number(y.qty) + 1; y.itemId ||= i.id; if (store != null) { y.store = store; y.aisle = aisleAt(store, y.foodId, y.name); } }, 'list-edit'); else addToList({ itemId: i.id, qty: 1, ...(store != null ? { store } : {}) }); keep(); });
        $$('[data-less]', b).forEach(x => x.onclick = () => { haptic(); update(s => { const y = s.shopping.find(z => z.id === x.dataset.less); if (!y) return; if (Number(y.qty) > 1) y.qty = Number(y.qty) - 1; else s.shopping = s.shopping.filter(z => z.id !== y.id); }, 'list-edit'); keep(); });
        $('[data-more]', b)?.addEventListener('click', () => { limit += 120; keep(); });
      };
      const keep = () => { const g = $('[data-grid]', b), y = g.scrollTop; draw(); g.scrollTop = y; };
      $('[data-q]', b).oninput = e => { q = e.target.value.trim(); limit = 60; draw(); };
      $('[data-done]', b).onclick = close;
      draw();
    },
  });
}
