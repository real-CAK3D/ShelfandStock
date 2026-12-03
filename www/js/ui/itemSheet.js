// Item detail, editor, and the add-item flow (catalog search, barcode scan, label lookup).

import { openPrices } from '../services/openprices.js';
import { state, who, runsOutIn, usageInfo, isPaused, makeItem, addItem, saveItem, removeItem, adjustQty, addToList, sectionById, itemStatus, buyLabel, reorderDue, setBuySoon, stillGood, subsFor, fmtDate, fmtQty, catOf, allRecipes, recipeMatch, today, addDays, shelfLifeDays, storageKind, restockItem, setBatchDate, removeBatch, DATE_TYPES, span, priceInfo, money, parseQty, kindFrom, storeName, PULLS, pullOf, pullInfo, groupOf, groupQty, moveToPull, setPull, refillFrom, putAwayLeft, pullNowWhy, NUTRIENTS } from '../store.js';
import { flattenPhoto } from './flatten.js';
import { savePhoto, shrink, fillPhotos } from '../services/photos.js';
import { parseNutrition, parseIngredients } from '../services/labels.js';
import { FOOD_BY_ID, CATEGORIES, UNITS, searchFoods, matchFood, FOODS, GEAR_CATS, SUPPLY_CATS } from '../data/foods.js';
import { openSheet, closeSheet, esc, attr, icon, toast, haptic, confirmBox, segmented, $, $$, imgOrEmoji, imgTag, confetti } from './dom.js';
import { nutritionLabel, productBadges } from './label.js';
import { lookupBarcode, searchProducts } from '../services/off.js';
import { storeSearchUrl, storeEmoji } from '../services/stores.js';
import { identify, photoFromFile, hasNativeScanner, nativeScan } from '../services/vision.js';
import { readText, parseDates } from '../services/ocr.js';
import { loader } from './loader.js';
import { subsSheet } from './foodpicker.js';
import { actions } from '../router.js';
import { paceSheet, untilText } from './pace.js';

export const crumb = it => { const s = sectionById(it.sectionId); const bx = it.boxId && (state.boxes || []).find(b => b.id === it.boxId); return s ? `${s.zone.name} › ${s.name}${bx ? ` › Box ${bx.code}` : ''}` : 'Unsorted'; };

export function locationSelect(selected, name = 'sectionId') {
  return `<select class="input" name="${name}">${state.zones.map(z => `<optgroup label="${attr(z.name)}">${z.sections.map(s => `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${esc(z.name)} › ${esc(s.name)}</option>`).join('')}</optgroup>`).join('')}</select>`;
}

// what goes onto the shopping list from an item: what it is exactly, and where it's bought
const listInfo = it => ({ name: it.name, foodId: it.foodId, unit: it.unit, brand: it.brand || '', kind: it.kind || '', size: it.size || '', store: it.store || '' });
const who2 = id => state.members?.find(m => m.id === id)?.name || '';
// "Bought at Hannaford for $3.49 · Nov 1 · Andrew"
const boughtLine = (x, dateKey = 'added') => [x.store && `at ${esc(x.store)}`, x.price != null && x.price !== '' && `for ${money(Number(x.price))}`, x[dateKey] && fmtDate(x[dateKey]), who2(x.by || x.boughtBy) && esc(who2(x.by || x.boughtBy))].filter(Boolean).join(' · ');

// every store the household has saved, bought at, or seen on a receipt
const knownStores = () => [...new Set([...(state.stores || []).map(x => x.name), ...(state.prices || []).map(p => p.store), ...state.items.map(i => i.store)].map(storeName).filter(Boolean))];

// ---------- detail ----------
export function showItem(id) {
  const it = state.items.find(x => x.id === id);
  if (!it) return;
  const st = itemStatus(it);
  const gear = GEAR_CATS.has(it.cat); // pans, tools, tents, towels: no dates, nothing gets "used up" or wasted
  const undated = gear || SUPPLY_CATS.has(it.cat); // foil, detergent, motor oil… get used up but never expire
  const uses = allRecipes().filter(r => r.ingredients.some(i => (it.foodId && (i.foodId || matchFood(i.name)?.id) === it.foodId))).slice(0, 8);
  const sheet = openSheet({
    hero: `<div class="sheet-hero wood-mid">${imgOrEmoji(it)}<h2>${esc(it.name)}</h2>${it.brand || it.kind || it.size ? `<div class="crumb">${[it.brand, it.kind, it.size].filter(Boolean).map(esc).join(' · ')}</div>` : ''}<div class="crumb">📍 ${esc(crumb(it))}</div></div>`,
    html: `
      <div class="row" style="justify-content:space-between;margin-bottom:12px">
        <div class="stepper"><button data-q="-1" aria-label="Less">−</button><input value="${fmtQty(it.qty)}" readonly aria-label="Quantity"><button data-q="1" aria-label="More">+</button></div>
        <div class="muted" style="font-weight:600">${esc(it.unit)}</div>
        <div class="row" style="gap:6px">${st.label ? `<span class="pill ${st.key}">${st.label}</span>` : ''}${buyLabel(it) ? `<span class="pill low">${buyLabel(it)}</span>` : ''}</div>
      </div>
      <div class="row" style="gap:8px;margin-bottom:10px">
        ${gear ? '' : `<button class="btn btn-sage grow" data-a="used">${icon('check')} Used it up</button>`}
        <button class="btn btn-ghost grow" data-a="list">${icon('cart')} Add to list</button>
      </div>
      <div class="row wrap" style="gap:6px;margin-bottom:10px">
        <button class="chip ${it.buySoon ? 'on' : ''}" data-a="soon">🔜 ${it.buySoon ? 'Buying soon' : 'Buy soon'}</button>
        ${reorderDue(it) ? '<button class="chip" data-a="good">👍 Still good</button>' : ''}
        ${gear ? '' : `<button class="chip ${isPaused(it) ? 'on' : ''}" data-a="pace">${isPaused(it) ? `⏸️ On hold ${esc(untilText(it))}` : '⏱️ Usage & time'}</button>`}
        <button class="chip" data-a="subs">🔁 ${subsFor(it.foodId, it.name).length ? `Or ${esc(subsFor(it.foodId, it.name)[0].name)}` : 'If it’s not there…'}</button>
      </div>
      <div class="row" style="gap:8px">
        <button class="btn btn-ghost btn-sm grow" data-a="edit">${icon('edit')} Edit</button>
        <button class="btn btn-ghost btn-sm grow" data-a="move">${icon('move')} Move</button>
        <button class="btn btn-ghost btn-sm grow" data-a="where">📍 Show me</button>
        <button class="btn btn-danger btn-sm" data-a="toss" title="${gear ? 'Remove' : 'Tossed / spoiled'}">${icon('trash')}</button>
      </div>
      <div class="row" style="gap:8px;margin-top:8px">
        <button class="btn btn-wood wood-mid btn-sm grow" data-a="restock">${icon('plus')} ${gear ? 'Add more' : 'Restock'}</button>
        ${undated ? '' : `<button class="btn btn-wood wood-mid btn-sm grow" data-a="date">📅 ${it.dated || (it.dateType && it.dateType !== 'Estimated') ? 'Change date' : 'Set printed date'}</button>`}
      </div>
      ${gear ? '' : pullHTML(it)}
      ${batchList(it)}
      ${it.boxId || it.owner || it.locked ? `<div class="row wrap" style="gap:6px;margin:0 0 10px">${it.boxId ? `<button class="chip" data-a="box">📦 In Box ${esc(state.boxes?.find(x => x.id === it.boxId)?.code || '?')}</button>` : ''}<span class="pill">${it.owner ? '👤 ' + esc((state.members || []).find(m => m.id === it.owner)?.name || 'Someone') + '’s' : '👪 Whole family'}</span>${!it.owner || it.owner === who() ? `<button class="chip" data-a="lock">${it.locked ? '🔓 Unlock' : '🔒 Lock'}</button>` : it.locked ? '<span class="pill warn">🔒 Locked</span>' : ''}</div>` : ''}
      <div class="kv">
        ${undated ? `<div><small>Kind</small><b>${gear ? 'Gear' : 'Supply'}</b></div>` : `<div><small>${esc(it.dateType && it.dateType !== 'Estimated' ? it.dateType : 'Expires (est.)')}</small><b>${it.expires ? fmtDate(it.expires) : 'No date'}</b></div>`}
        <div><small>Added</small><b>${fmtDate(it.added)}</b></div>
        <div><small>Low at</small><b>${it.minQty != null && it.minQty !== '' ? `${fmtQty(it.minQty)} ${esc(it.unit)}` : 'Not set'}</b></div>
        <div><small>Check it every</small><b>${it.reorderDays ? `${it.reorderDays} days` : 'Not set'}</b></div>
        ${(() => { const d = gear ? null : runsOutIn(it); return d == null ? '' : `<div><small>At your pace</small><b>${d === 0 ? 'About gone' : `Lasts ~${d} day${d === 1 ? '' : 's'}`}</b></div>`; })()}
        ${(() => { const u = gear ? null : usageInfo(it); return u?.here == null ? '' : `<div><small>In the house</small><b>${u.here === 0 ? 'Since today' : span(u.here, true)}</b></div>`; })()}
        <div><small>Category</small><b>${catOf(it.cat).emoji} ${esc(catOf(it.cat).name)}</b></div>
      </div>
      ${(() => {
        // where to buy it again: the stores it's been bought at or that the house saved, each opening that store's own search
        const stores = [...new Set([it.store, ...(it.batches || []).map(b2 => b2.store), ...(state.stores || []).map(x => x.name)].map(storeName).filter(Boolean))].slice(0, 4);
        return stores.length ? `<div class="row wrap" style="gap:6px;margin:0 0 10px">${stores.map(st => `<a class="chip" href="${attr(storeSearchUrl(st, it))}" target="_blank" rel="noopener">${storeEmoji(st)} ${esc(st)}${it.aisles?.[st] ? ` · ${/^\d/.test(it.aisles[st]) ? 'aisle ' : ''}${esc(it.aisles[st])}` : ''} ↗</a>`).join('')}</div>` : '';
      })()}
      ${it.store || it.price != null || it.boughtBy ? `<div class="where-banner" style="margin:-4px 0 10px">🧾 <span>Bought ${boughtLine(it)}${it.barcode ? `<br><small class="muted">Barcode ${esc(it.barcode)}</small>` : ''}</span></div>` : it.barcode ? `<p class="small muted" style="margin:-4px 2px 10px">Barcode ${esc(it.barcode)}</p>` : ''}
      ${it.tags?.length ? `<div class="row wrap" style="gap:6px;margin-bottom:8px">${it.tags.map(t => `<span class="pill">#${esc(t)}</span>`).join('')}</div>` : ''}
      ${it.notes ? `<p style="margin:6px 0 10px;color:var(--ink-2)">📝 ${esc(it.notes)}</p>` : ''}
      ${(() => { const pi = priceInfo(it.foodId, it.name); return pi.byStore.length ? `<div class="group-h">Prices<span class="line"></span></div><div class="prices">${pi.byStore.map((p, i) => `<div class="p ${i === 0 && pi.byStore.length > 1 ? 'best' : ''}"><span>${esc(p.store)}${i === 0 && pi.byStore.length > 1 ? ' · cheapest' : ''}</span><b>${money(p.price)}</b></div>`).join('')}</div>` : ''; })()}
      ${it.barcode ? '<div data-openprices></div>' : ''}
      ${tipFor(it)}
      ${gear ? '' : labelHTML(it)}
      ${uses.length ? `<h3 style="margin:16px 0 8px">Cook with it</h3><div class="stagger">${uses.map(r => { const m = recipeMatch(r); return `<button class="irow" style="width:100%;text-align:left" data-r="${r.id}"><span class="em">${r.emoji}</span><span class="t"><b>${esc(r.title)}</b><small>${m.have}/${m.total} ingredients on hand</small></span>${icon('next')}</button>`; }).join('')}</div>` : ''}
    `,
    onMount: (b, close) => {
      // someone else's locked thing (or one in their locked box): their OK first. Removing asks to remove it,
      // anything else asks them to unlock it. Returns true when the change shouldn't happen here and now.
      const held = async (type = 'update') => {
        if (!it.owner && !it.boxId && !it.locked) return false;
        const B = await import('./boxes.js');
        const d = B.decide({ kind: 'item', type, id: it.id, patch: {} });
        if (d.mode === 'apply') return false;
        if (d.mode === 'deny') { toast(d.reason, { icon: '🔒' }); return true; }
        await B.act(type === 'delete' ? { kind: 'item', type: 'delete', id: it.id } : { kind: 'item', type: 'update', id: it.id, patch: { locked: false } });
        close(); return true;
      };
      b.querySelector('[data-a=box]')?.addEventListener('click', async () => { close(); (await import('./boxes.js')).boxSheet(it.boxId); });
      b.querySelector('[data-a=lock]')?.addEventListener('click', async () => { const B = await import('./boxes.js'); await B.act({ kind: 'item', type: 'update', id: it.id, patch: { locked: !it.locked, owner: it.owner || who() } }); close(); showItem(it.id); });
      b.querySelectorAll('[data-q]').forEach(btn => btn.onclick = async () => {
        if (await held()) return;
        haptic(); adjustQty(it.id, Number(btn.dataset.q) * stepFor(it.unit));
        const cur = state.items.find(x => x.id === it.id); b.querySelector('.stepper input').value = fmtQty(cur?.qty ?? 0);
        if (cur && Number(cur.qty) === 0) outHere(cur, () => { if (b.isConnected) { close(); showItem(it.id); } });
      });
      // which spot this is: picking a kind another spot already is puts them together
      if (b.querySelector('[data-pull]')) segmented(b.querySelector('[data-pull]'), v => {
        const other = groupOf(it).find(x => x.id !== it.id && pullOf(x) === v);
        if (other) moveToPull(it.id, { qty: it.qty, pull: v, sectionId: other.sectionId }); else setPull(it.id, v);
        haptic(); close(); showItem(other && Number(it.qty) > 0 ? other.id : it.id);
      });
      b.querySelector('[data-a=fwd]')?.addEventListener('click', () => {
        const now = groupOf(it).find(x => x.id !== it.id && pullOf(x) === 'now');
        if (now) moveToPull(it.id, { qty: it.qty, pull: 'now', sectionId: now.sectionId }); else setPull(it.id, 'now');
        haptic(); close(); toast(`${it.name} is in Pull now`, { icon: '🟢' });
      });
      b.querySelectorAll('[data-pullhere]').forEach(btn => btn.onclick = () => {
        const from = state.items.find(x => x.id === btn.dataset.pullhere); if (!from) return;
        moveToPull(from.id, { qty: Math.min(Number(from.qty), stepFor(it.unit)), pull: pullOf(it), sectionId: it.sectionId });
        haptic(); close(); showItem(it.id); afterPull(it.id);
      });
      b.querySelectorAll('[data-openspot]').forEach(btn => btn.onclick = () => { close(); showItem(btn.dataset.openspot); });
      b.querySelector('[data-a=putaway]')?.addEventListener('click', () => { close(); stashSheet(it.id); });
      b.querySelector('[data-a=label]')?.addEventListener('click', () => { close(); labelSheet(it.id); });
      b.querySelectorAll('[data-viewpic]').forEach(btn => btn.onclick = () => viewPhoto(btn.querySelector('img')?.src));
      fillPhotos(b);
      b.querySelectorAll('[data-r]').forEach(btn => btn.onclick = () => { close(); actions.openRecipe(btn.dataset.r); });
      if (b.querySelector('[data-a=used]')) b.querySelector('[data-a=used]').onclick = async () => {
        if (await held('delete')) return;
        close(); haptic(20);
        // more of it is put away somewhere: this spot stays, empty, and offers the next one
        if (refillFrom(it)) { adjustQty(it.id, -Number(it.qty)); outHere(state.items.find(x => x.id === it.id)); return; }
        removeItem(it.id, 'used');
        toast(`Used up ${it.name}`, { icon: '✅', action: 'Add to list', onAction: () => { addToList({ ...listInfo(it), reason: 'Used up' }); toast('On the list', { icon: '🛒' }); } });
      };
      b.querySelector('[data-a=toss]').onclick = async () => {
        if (await held('delete')) return;
        if (gear) { if (await confirmBox(`Remove ${it.name} from your kitchen?`, { ok: 'Remove', danger: true })) { removeItem(it.id, 'removed'); close(); toast(`Removed ${it.name}`, { icon: '🗑️' }); } return; }
        if (!await confirmBox(`Toss ${it.name}? It'll be logged as wasted so you can spot patterns.`, { ok: 'Toss it', danger: true })) return;
        removeItem(it.id, 'tossed'); close(); toast(`Tossed ${it.name}`, { icon: '🗑️' });
      };
      b.querySelector('[data-a=soon]').onclick = () => { setBuySoon(it.id, !it.buySoon); haptic(); close(); showItem(it.id); };
      b.querySelector('[data-a=good]')?.addEventListener('click', () => { stillGood(it.id); haptic(); close(); toast(`We’ll check again in ${it.reorderDays} days`, { icon: '👍' }); });
      b.querySelector('[data-a=pace]')?.addEventListener('click', () => { close(); paceSheet(it.id, () => state.items.some(x => x.id === it.id) && showItem(it.id)); });
      b.querySelector('[data-a=subs]').onclick = () => subsSheet({ foodId: it.foodId, name: it.name });
      b.querySelector('[data-a=list]').onclick = e => { const added = addToList({ ...listInfo(it), reason: 'Restock' }); toast(added ? 'Added to shopping list' : 'Already on your list', { icon: '🛒' }); haptic(); };
      b.querySelector('[data-a=edit]').onclick = async () => { if (await held()) return; close(); editItem(structuredClone(it)); };
      b.querySelector('[data-a=move]').onclick = async () => { if (await held()) return; moveItem(it, close); };
      b.querySelector('[data-a=where]').onclick = () => { close(); actions.revealItem(it.id); };
      b.querySelector('[data-a=restock]').onclick = () => { close(); restockSheet(it.id); };
      if (b.querySelector('[data-a=date]')) b.querySelector('[data-a=date]').onclick = () => { close(); dateSheet(it.id, null, { after: () => showItem(it.id) }); };
      b.querySelectorAll('[data-bdate]').forEach(btn => btn.onclick = () => { close(); dateSheet(it.id, btn.dataset.bdate, { after: () => showItem(it.id) }); });
      b.querySelectorAll('[data-bdel]').forEach(btn => btn.onclick = () => { removeBatch(it.id, btn.dataset.bdel); close(); haptic(); toast('Batch removed'); showItem(it.id); });
      const op = b.querySelector('[data-openprices]');
      if (op) openPrices(it.barcode).then(ps => { if (ps.length) op.innerHTML = `<div class="group-h">Prices others reported<span class="line"></span></div><div class="prices">${ps.map(p => `<div class="p"><span>${esc(p.store)}${p.city ? ` · ${esc(p.city)}` : ''}<small style="display:block;color:var(--ink-3);font-size:11px">${p.date ? fmtDate(p.date) : ''}</small></span><b>${money(p.price)}</b></div>`).join('')}</div><p class="small muted" style="margin:4px 2px 8px">From Open Prices, shared by shoppers.</p>`; });
    },
  });
  return sheet;
}

function batchList(it) {
  if (!it.batches?.length) return '';
  return `<div class="group-h">Batches<span class="n">${it.batches.length}</span><span class="line"></span></div>
    ${it.batches.map((bt, i) => { const st = itemStatus({ ...bt, dated: bt.dateType !== 'Estimated' }); return `<div class="irow" style="padding:8px 10px">
      <span class="em" style="width:34px;height:34px;font-size:14px;font-weight:700">#${i + 1}</span>
      <span class="t"><b>${fmtQty(bt.qty)} ${esc(it.unit)}</b><small style="white-space:normal">${esc(bt.dateType || 'Estimated')} ${bt.expires ? fmtDate(bt.expires) : '—'} · bought ${boughtLine(bt) || fmtDate(bt.added)}</small></span>
      ${st.label ? `<span class="pill ${st.key}">${st.label}</span>` : ''}
      <button class="icon-btn" style="width:34px;height:34px;color:var(--ink-2);background:var(--paper-2)" data-bdate="${bt.id}" aria-label="Set date">📅</button>
      <button class="icon-btn" style="width:34px;height:34px;color:var(--tomato);background:var(--tomato-2)" data-bdel="${bt.id}" aria-label="Remove batch">${icon('minus')}</button>
    </div>`; }).join('')}`;
}

// ---------- pull now / pull later / stock ----------
export const pullTag = it => `<span class="pill pull-${pullOf(it)}">${pullInfo(it).emoji} ${pullInfo(it).name}</span>`;

function pullHTML(it) {
  const spots = groupOf(it), why = pullOf(it) !== 'now' ? pullNowWhy(it) : '';
  return `<div class="group-h">Where to grab it<span class="line"></span></div>
    <div class="seg pulls" data-pull style="margin-bottom:8px">${PULLS.map(p => `<button data-v="${p.id}" class="${pullOf(it) === p.id ? 'on' : ''}">${p.emoji} ${p.name}</button>`).join('')}</div>
    ${why ? `<button class="where-banner" style="width:100%;text-align:left;margin-bottom:8px" data-a="fwd">⏰ <span class="grow"><b>${why}.</b> Tap to move it to Pull now.</span></button>` : ''}
    ${spots.length > 1 ? spots.map(x => `<div class="spot ${x.id === it.id ? 'me' : ''}"><span>${pullInfo(x).emoji}</span><span class="t"><b>${pullInfo(x).name} · ${fmtQty(x.qty)} ${esc(x.unit)}</b><small>📍 ${esc(crumb(x))}</small></span>${x.id !== it.id && Number(x.qty) > 0 ? `<button class="btn btn-ghost btn-sm" data-pullhere="${x.id}">Bring 1 here</button>` : ''}${x.id !== it.id ? `<button class="btn btn-ghost btn-sm" data-openspot="${x.id}" aria-label="Open">${icon('next')}</button>` : ''}</div>`).join('') + `<p class="small muted" style="margin:2px 2px 8px">${fmtQty(groupQty(it))} ${esc(it.unit)} in all</p>` : ''}
    ${Number(it.qty) > 0 ? '<button class="btn btn-ghost btn-sm btn-block" style="margin-bottom:10px" data-a="putaway">📦 Put some away (Pull later or Stock)</button>' : ''}`;
}

// this spot just ran out: bring the next one forward if there's more put away, else offer the list
// `again` redraws the item if it's still open, so its count and spots are current.
// after bringing one forward: if that was the last one put away, it goes on the list by itself
export function afterPull(itemId) {
  const it = state.items.find(x => x.id === itemId); if (!it || putAwayLeft(it) > 0) return false;
  const added = addToList({ ...listInfo(it), cat: it.cat, emoji: it.emoji, reason: 'Last one from stock' });
  if (added) setTimeout(() => toast(`That was the last ${it.name} in stock. It's on the list.`, { icon: '🛒' }), 900);
  return added;
}

function outHere(it, again) {
  if (!it) return;
  const from = refillFrom(it);
  if (from) toast(`None left here. Pull ${fmtQty(Math.min(Number(from.qty), stepFor(it.unit)))} from ${pullInfo(from).name} (${crumb(from)})?`, { icon: pullInfo(from).emoji, action: 'Pull', onAction: () => { moveToPull(from.id, { qty: Math.min(Number(from.qty), stepFor(it.unit)), pull: pullOf(it), sectionId: it.sectionId }); again?.(); toast(`Pulled to ${crumb(it)}`, { icon: '🟢' }); afterPull(it.id); } });
  else toast(`${it.name} is out — add to your list?`, { action: 'Add', onAction: () => addToList({ ...listInfo(it), reason: 'Ran out' }) });
}

// Put some away: how many, to Pull later or Stock, and which shelf. Keeps a couple in reach by default.
export function stashSheet(itemId) {
  const it = state.items.find(x => x.id === itemId); if (!it) return;
  const keep = Number(it.qty) > 2 ? 2 : Number(it.qty) > 1 ? 1 : 0;
  let pull = pullOf(it) === 'stock' ? 'later' : 'stock';
  openSheet({
    title: `Put some ${esc(it.name)} away`,
    html: `<p class="muted small" style="margin-top:0">You have <b>${fmtQty(it.qty)} ${esc(it.unit)}</b> here. Leave what you'll grab soon, and put the rest where it's stored.</p>
      <label class="field"><span>How many go away?</span><div class="stepper" style="width:fit-content"><button type="button" data-d="-1">−</button><input data-qty inputmode="decimal" value="${fmtQty(Math.max(stepFor(it.unit), Number(it.qty) - keep))}"><button type="button" data-d="1">+</button></div></label>
      <label class="field"><span>As</span><div class="seg pulls" data-to>${PULLS.filter(p => p.id !== pullOf(it)).map(p => `<button type="button" data-v="${p.id}" class="${p.id === pull ? 'on' : ''}">${p.emoji} ${p.name}</button>`).join('')}</div></label>
      <label class="field"><span>Where it goes</span>${locationSelect(groupOf(it).find(x => pullOf(x) === pull)?.sectionId || it.sectionId)}</label>
      <button class="btn btn-brass btn-block" data-save>${icon('check')} Put them away</button>`,
    onMount: (b, close) => {
      const q = $('[data-qty]', b), where = b.querySelector('select');
      b.querySelectorAll('[data-d]').forEach(btn => btn.onclick = () => { q.value = Math.min(Number(it.qty), Math.max(0, Math.round(((parseQty(q.value) || 0) + Number(btn.dataset.d) * stepFor(it.unit)) * 100) / 100)); haptic(); });
      segmented($('[data-to]', b), v => { pull = v; const sp = groupOf(it).find(x => pullOf(x) === v); if (sp) where.value = sp.sectionId; haptic(); });
      $('[data-save]', b).onclick = () => {
        const n = Math.min(Number(it.qty), parseQty(q.value) || 0);
        if (n <= 0) { toast('Pick how many'); return; }
        const to = moveToPull(it.id, { qty: n, pull, sectionId: where.value });
        haptic(20); close();
        toast(`${fmtQty(n)} ${it.unit} to ${PULLS.find(p => p.id === pull).name}`, { icon: PULLS.find(p => p.id === pull).emoji, action: 'View', onAction: () => showItem(state.items.some(x => x.id === it.id) ? it.id : to) });
      };
    },
  });
}

// ---------- the package's own label ----------
const PIC_NAMES = { front: 'Front', nutrition: 'Nutrition Facts', ingredients: 'Ingredients' };
const NUT_FIELDS = [['kcal', 'Calories', ''], ['fat', 'Total fat', 'g'], ['satFat', 'Saturated fat', 'g'], ['transFat', 'Trans fat', 'g'], ['chol', 'Cholesterol', 'mg'], ['sodium', 'Sodium', 'mg'], ['carbs', 'Carbs', 'g'], ['fiber', 'Fiber', 'g'], ['sugars', 'Sugars', 'g'], ['protein', 'Protein', 'g']];
const hasNutrition = n => !!n && NUTRIENTS.some(k => n[k] != null);

function labelHTML(it) {
  const f = it.facts, pics = it.labelPics || {}, shots = Object.keys(PIC_NAMES).filter(k => pics[k]);
  const nut = hasNutrition(f?.nutrition) ? nutritionLabel({ nutrition: f.nutrition }, 'the package') : it.off ? nutritionLabel(it.off) : '';
  const ingredients = f?.ingredients || '', allergens = f?.allergens?.length ? f.allergens : [];
  return `<div class="row" style="justify-content:space-between;align-items:center;margin:16px 0 4px"><h3 style="margin:0">Label</h3><button class="btn btn-ghost btn-sm" data-a="label">🏷️ ${shots.length || f ? 'Edit label' : 'Add label photos'}</button></div>
    ${shots.length ? `<div class="label-pics">${shots.map(k => `<button type="button" data-viewpic aria-label="${PIC_NAMES[k]} photo"><img data-photo="${attr(pics[k])}" alt="${PIC_NAMES[k]}"></button>`).join('')}</div>` : ''}
    ${it.off ? productBadges(f?.ingredients ? { ...it.off, ingredients: '', allergens: [] } : it.off) : ''}
    ${allergens.length ? `<div class="where-banner">⚠️ <span>Contains: <b>${esc(allergens.join(', '))}</b></span></div>` : ''}
    ${ingredients ? `<details style="margin:8px 0" open><summary class="small" style="font-weight:600;cursor:pointer">Ingredients</summary><p class="small muted">${esc(ingredients)}</p></details>` : ''}
    ${nut}
    ${!shots.length && !f && !it.off ? '<p class="small muted" style="margin:4px 2px 10px">Take photos of the front, the Nutrition Facts and the ingredients, and they\'re read and kept with this item.</p>' : ''}`;
}

function viewPhoto(src) {
  if (!src) return;
  openSheet({ title: 'Photo', html: `<img src="${attr(src)}" alt="" style="width:100%;border-radius:12px;display:block">` });
}

const toBlob = async u => (await fetch(u)).blob();

// Photos of the package, squared up, kept in the photo store, and read: Nutrition Facts and ingredients fill
// the boxes below them, to check and fix before saving.
export function labelSheet(itemId) {
  const it = state.items.find(x => x.id === itemId); if (!it) return;
  const f0 = it.facts || { nutrition: { ...(it.off?.nutrition || {}) }, ingredients: it.off?.ingredients || '', allergens: it.off?.allergens || [] };
  const pics = { ...(it.labelPics || {}) };
  let front = null;
  const n0 = f0.nutrition || {};
  openSheet({
    title: `Label · ${esc(it.name)}`,
    html: `<p class="muted small" style="margin-top:0">Take each photo, drag the corners onto the package so it's flat, and what it says fills in below. Fix anything it got wrong.</p>
      <div class="label-pics">${Object.entries(PIC_NAMES).map(([k, nm]) => `<label data-pic="${k}">${pics[k] ? `<img data-photo="${attr(pics[k])}" alt="">` : `📷<br>${nm}`}<input type="file" accept="image/*" capture="environment" data-shot="${k}" hidden></label>`).join('')}</div>
      <div data-read></div>
      <div class="row" style="gap:10px"><label class="field grow"><span>Serving size</span><input class="input" data-n="per" value="${attr(n0.per || '')}" placeholder="1 cup (55g)"></label><label class="field" style="width:34%"><span>Servings</span><input class="input" data-n="servings" value="${attr(n0.servings || '')}" placeholder="about 8"></label></div>
      <div class="nut-grid">${NUT_FIELDS.map(([k, nm, u]) => `<label class="field"><span>${nm}${u ? ` (${u})` : ''}</span><input class="input" data-n="${k}" inputmode="decimal" value="${attr(n0[k] ?? '')}"></label>`).join('')}</div>
      <label class="field"><span>Ingredients</span><textarea class="input" rows="4" data-ingr>${esc(f0.ingredients || '')}</textarea></label>
      <label class="field"><span>Contains (allergens)</span><input class="input" data-allg value="${attr((f0.allergens || []).join(', '))}" placeholder="milk, wheat, soy"></label>
      <button class="btn btn-brass btn-block" data-save>${icon('check')} Save label</button>`,
    onMount: (b, close) => {
      fillPhotos(b);
      const out = $('[data-read]', b), set = (k, v) => { const el = b.querySelector(`[data-n="${k}"]`); if (el && v != null && v !== '') el.value = v; };
      b.querySelectorAll('[data-shot]').forEach(inp => inp.onchange = async e => {
        const file = e.target.files[0], k = inp.dataset.shot; e.target.value = ''; if (!file) return;
        const flat = await flattenPhoto(file, { title: `${PIC_NAMES[k]} photo` }); if (!flat) return;
        const blob = await toBlob(flat);
        pics[k] = await savePhoto(await shrink(blob, k === 'front' ? 1000 : 1600, .82));
        if (k === 'front') front = (await photoFromFile(blob, 400)).thumb;
        const tile = b.querySelector(`[data-pic="${k}"]`);
        [...tile.childNodes].filter(n => n !== inp).forEach(n => n.remove());
        tile.prepend(Object.assign(document.createElement('img'), { src: flat, alt: PIC_NAMES[k] }));
        haptic();
        if (k === 'front') return;
        out.innerHTML = loader('Reading the label…', ['🏷️', '🔍']);
        try {
          const text = await readText(blob, t => { const x = out.querySelector('.loader-text'); if (x) x.textContent = t; });
          const nut = parseNutrition(text), ing = /ingredients?\s*:/i.test(text) || k === 'ingredients' ? parseIngredients(text) : null;
          if (nut) for (const [key, v] of Object.entries(nut)) set(key, v);
          if (ing?.ingredients && (k === 'ingredients' || !b.querySelector('[data-ingr]').value.trim())) b.querySelector('[data-ingr]').value = ing.ingredients;
          if (ing?.allergens.length) b.querySelector('[data-allg]').value = ing.allergens.join(', ');
          out.innerHTML = nut || ing?.ingredients ? '<p class="small" style="color:var(--sage);font-weight:600;margin:0 0 8px">✅ Read it. Check the numbers below.</p>' : '<p class="small muted" style="margin:0 0 8px">Couldn’t read much from that one. Try closer, with less glare, or type it in.</p>';
        } catch { out.innerHTML = '<p class="small muted" style="margin:0 0 8px">The text reader needs an internet connection the first time.</p>'; }
      });
      $('[data-save]', b).onclick = () => {
        const cur = structuredClone(state.items.find(x => x.id === itemId)); if (!cur) { close(); return; }
        const val = k => b.querySelector(`[data-n="${k}"]`).value.trim();
        cur.facts = {
          nutrition: { per: val('per'), servings: val('servings'), ...Object.fromEntries(NUTRIENTS.map(k => [k, val(k) === '' ? null : parseQty(val(k))])) },
          ingredients: b.querySelector('[data-ingr]').value.trim(),
          allergens: b.querySelector('[data-allg]').value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
        };
        cur.labelPics = pics;
        if (front) cur.image = front;
        saveItem(cur); haptic(20); close(); toast('Label saved', { icon: '🏷️' }); showItem(itemId);
      };
    },
  });
}

// ---------- dates & restocking ----------
function typicalDays(it) {
  const food = FOOD_BY_ID[it.foodId];
  return food ? shelfLifeDays(food, storageKind(it)) : 0;
}

export function datePickerHTML(it, current, currentType) {
  const typ = typicalDays(it);
  const quick = [['+3 days', 3], ['+1 wk', 7], ['+2 wks', 14], ['+1 mo', 30], ['+3 mo', 91], ['+6 mo', 182], ['+1 yr', 365], ['+2 yrs', 730]];
  const types = DATE_TYPES.filter(t => t !== 'Estimated');
  return `
    <div class="seg" data-dtype style="margin-bottom:12px">${types.map(t => `<button type="button" data-v="${t}" class="${t === (currentType && currentType !== 'Estimated' ? currentType : 'Best by') ? 'on' : ''}">${t}</button>`).join('')}</div>
    <label class="field"><span>Date printed on the package</span><input class="input" type="date" data-date value="${attr(current || '')}"></label>
    <div class="row wrap" style="gap:6px;margin:-4px 0 12px">
      ${typ ? `<button type="button" class="chip on" data-plus="${typ}">✨ Typical ${span(typ)}</button>` : ''}
      ${quick.map(([l, d]) => `<button type="button" class="chip" data-plus="${d}">${l}</button>`).join('')}
      <button type="button" class="chip" data-nodate>No date</button>
    </div>
    <label class="btn btn-ghost btn-sm" style="margin:-4px 0 12px">📷 Read it off the package<input type="file" accept="image/*" capture="environment" data-ocrdate hidden></label>
    <div data-ocrres></div>`;
}

export function wireDatePicker(b) {
  let type = $('[data-dtype] .on', b)?.dataset.v || 'Best by';
  segmented($('[data-dtype]', b), v => { type = v; haptic(); });
  const input = $('[data-date]', b);
  b.querySelectorAll('[data-plus]').forEach(c => c.onclick = () => { input.value = addDays(today(), Number(c.dataset.plus)); haptic(); input.animate([{ background: 'var(--honey-2)' }, { background: 'var(--paper)' }], { duration: 600 }); });
  $('[data-nodate]', b).onclick = () => { input.value = ''; haptic(); };
  $('[data-ocrdate]', b).onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const out = $('[data-ocrres]', b);
    out.innerHTML = loader('Reading the package…', ['📷', '🔍', '📅']);
    try {
      const found = parseDates(await readText(f, t => { const x = out.querySelector('.loader-text'); if (x) x.textContent = t; }));
      if (!found.length) { out.innerHTML = '<p class="small muted">Couldn’t spot a date. Get closer to the printed date and try again, or pick it below.</p>'; return; }
      out.innerHTML = `<p class="small" style="margin:0 0 6px;font-weight:600">Found on the package:</p><div class="row wrap" style="gap:6px;margin-bottom:12px">${found.slice(0, 4).map((d, i) => `<button type="button" class="chip ${i ? '' : 'on'}" data-found="${i}">${d.type ? d.type + ' ' : ''}${fmtDate(d.date, { month: 'short', day: 'numeric', year: 'numeric' })}</button>`).join('')}</div>`;
      const use = d => { input.value = d.date; if (d.type) $(`[data-dtype] [data-v="${d.type}"]`, b)?.click(); haptic(15); };
      use(found[0]);
      out.querySelectorAll('[data-found]').forEach(c => c.onclick = () => { out.querySelectorAll('[data-found]').forEach(x => x.classList.toggle('on', x === c)); use(found[Number(c.dataset.found)]); });
    } catch { out.innerHTML = '<p class="small muted">The text reader needs an internet connection the first time.</p>'; }
  };
  return () => ({ expires: input.value || null, dateType: type });
}

export function dateSheet(itemId, batchId = null, { after } = {}) {
  const it = state.items.find(x => x.id === itemId);
  if (!it) return;
  const bt = batchId && it.batches?.find(b => b.id === batchId);
  openSheet({
    title: `Date for ${esc(it.name)}`,
    html: `<p class="muted small" style="margin-top:0">Read the date off the package — swap the estimate for the real one.</p>${datePickerHTML(it, bt ? bt.expires : it.expires, bt ? bt.dateType : it.dateType)}
      <button class="btn btn-brass btn-block" data-save>${icon('check')} Save date</button>`,
    onMount: (b, close) => {
      const read = wireDatePicker(b);
      $('[data-save]', b).onclick = () => { const v = read(); setBatchDate(itemId, bt ? bt.id : null, v.expires, v.dateType); haptic(20); close(); toast(v.expires ? `${v.dateType} ${fmtDate(v.expires)}` : 'Date cleared', { icon: '📅' }); after?.(); };
    },
  });
}

export function restockSheet(itemId) {
  const it = state.items.find(x => x.id === itemId);
  if (!it) return;
  const typ = typicalDays(it);
  // new ones go where the rest are put away, if some already are
  let pull = groupOf(it).some(x => pullOf(x) === 'stock') ? 'stock' : pullOf(it);
  openSheet({
    title: `Restock ${esc(it.name)}`,
    html: `<p class="muted small" style="margin-top:0">New purchases are kept as their own batch so each one keeps its own date. You have <b>${fmtQty(it.qty)} ${esc(it.unit)}</b> now.</p>
      <label class="field"><span>How many did you add?</span><div class="stepper" style="width:fit-content"><button type="button" data-d="-1">−</button><input data-qty inputmode="decimal" value="1"><button type="button" data-d="1">+</button></div></label>
      ${GEAR_CATS.has(it.cat) ? '' : `<label class="field"><span>Put them in</span><div class="seg pulls" data-rpull>${PULLS.map(p => `<button type="button" data-v="${p.id}" class="${p.id === pull ? 'on' : ''}">${p.emoji} ${p.name}</button>`).join('')}</div></label>`}
      ${datePickerHTML(it, typ ? addDays(today(), typ) : '', 'Best by')}
      <button class="btn btn-brass btn-block" data-save>${icon('check')} Add batch</button>`,
    onMount: (b, close) => {
      const q = $('[data-qty]', b);
      if ($('[data-rpull]', b)) segmented($('[data-rpull]', b), v => { pull = v; haptic(); });
      b.querySelectorAll('[data-d]').forEach(btn => btn.onclick = () => { q.value = Math.max(0, Math.round(((parseQty(q.value) || 0) + Number(btn.dataset.d) * stepFor(it.unit)) * 100) / 100); haptic(); });
      const read = wireDatePicker(b);
      $('[data-save]', b).onclick = () => {
        const v = read();
        restockItem(itemId, { qty: parseQty(q.value) || 1, ...v, pull });
        haptic(20); close(); confetti(innerWidth / 2, innerHeight * .6, 14);
        toast(`Restocked ${it.name}`, { icon: '📦', action: 'View', onAction: () => showItem(itemId) });
      };
    },
  });
}

// Walk a shelf (or any list of items) one at a time, confirming quantity and printed date.
export function labelWalk(itemIds, { title = 'Label this shelf', onDone } = {}) {
  const ids = itemIds.filter(id => state.items.some(i => i.id === id));
  if (!ids.length) { toast('Nothing to label here yet'); return; }
  let i = 0;
  const sheet = openSheet({ title, html: '<div data-walk></div>', onMount: (b, close) => { b._close = close; } });
  const host = $('[data-walk]', sheet.body);
  const render = () => {
    const it = state.items.find(x => x.id === ids[i]);
    if (!it) { i++; return i < ids.length ? render() : finish(); }
    const st = itemStatus(it);
    host.innerHTML = `
      <div class="row" style="justify-content:space-between;margin-bottom:10px"><span class="pill">${i + 1} of ${ids.length}</span><div style="flex:1;height:6px;border-radius:3px;background:var(--paper-2);margin:0 10px;overflow:hidden"><div style="height:100%;width:${(i / ids.length) * 100}%;background:var(--sage);transition:width .4s var(--ease)"></div></div><button class="btn btn-ghost btn-sm" data-skipall>Done</button></div>
      <div class="sheet-hero wood-mid" style="margin:0 -18px 14px;padding:14px">${imgOrEmoji(it)}<h2 style="font-size:20px">${esc(it.name)}</h2><div class="crumb">📍 ${esc(crumb(it))}${st.label ? ' · ' + st.label : ''}</div></div>
      <label class="field"><span>How much is there?</span><div class="row"><div class="stepper"><button type="button" data-d="-1">−</button><input data-qty inputmode="decimal" value="${fmtQty(it.qty)}"><button type="button" data-d="1">+</button></div><span class="muted" style="font-weight:600">${esc(it.unit)}</span></div></label>
      ${datePickerHTML(it, it.expires, it.dateType)}
      <div class="row" style="gap:8px"><button class="btn btn-ghost grow" data-skip>Skip</button><button class="btn btn-brass grow" data-next>${icon('check')} ${i === ids.length - 1 ? 'Finish' : 'Next'}</button></div>`;
    host.firstElementChild.nextElementSibling.animate([{ opacity: 0, transform: 'translateX(30px)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.2,.8,.2,1)' });
    const q = $('[data-qty]', host);
    host.querySelectorAll('[data-d]').forEach(btn => btn.onclick = () => { q.value = Math.max(0, Math.round(((parseQty(q.value) || 0) + Number(btn.dataset.d) * stepFor(it.unit)) * 100) / 100); haptic(); });
    const read = wireDatePicker(host);
    $('[data-next]', host).onclick = () => {
      const v = read();
      const cur = structuredClone(state.items.find(x => x.id === it.id));
      const newQ = parseQty(q.value);
      if (!cur.batches?.length && isFinite(newQ)) cur.qty = newQ;
      saveItem(cur);
      setBatchDate(it.id, null, v.expires, v.dateType);
      haptic(15); i++;
      i < ids.length ? render() : finish();
    };
    $('[data-skip]', host).onclick = () => { i++; i < ids.length ? render() : finish(); };
    $('[data-skipall]', host).onclick = finish;
  };
  const finish = () => { sheet.close(); confetti(innerWidth / 2, innerHeight / 2, 30); toast('Shelf labeled — dates are legit now', { icon: '🏷️' }); onDone?.(); };
  render();
}

export const stepFor = unit => ['lb', 'gal', 'dozen', 'loaf', 'bag', 'box', 'jar', 'bottle', 'carton'].includes(unit) ? 0.5 : 1;

function tipFor(it) {
  const food = FOOD_BY_ID[it.foodId];
  if (!food) return '';
  const lines = [];
  const L = food.life;
  const fmt = d => span(d, true);
  const where = [L.pantry && `pantry ${fmt(L.pantry)}`, L.fridge && `fridge ${fmt(L.fridge)}`, L.freezer && `freezer ${fmt(L.freezer)}`].filter(Boolean);
  if (where.length && !GEAR_CATS.has(food.cat) && !SUPPLY_CATS.has(food.cat)) lines.push(`Keeps about: ${where.join(' · ')}.`);
  const kind = storageKind(it);
  if (kind !== 'freezer' && L.freezer && itemStatus(it).key === 'soon') lines.push(`Won't use it in time? Freeze it — buys you ~${fmt(L.freezer)}.`);
  if (!lines.length) return '';
  return `<div class="where-banner" style="background:var(--sky-2);color:var(--sky)">💡 <span>${lines.join(' ')}</span></div>`;
}

function moveItem(it, closeDetail) {
  openSheet({
    title: 'Move to…',
    html: `<div class="stagger">${state.zones.map(z => `<div class="group-h">${esc(z.name)}<span class="line"></span></div>${z.sections.map(s => `<button class="irow" style="width:100%;text-align:left" data-s="${s.id}"><span class="em">${s.id === it.sectionId ? '📍' : '📦'}</span><span class="t"><b>${esc(s.name)}</b><small>${state.items.filter(i => i.sectionId === s.id).length} items</small></span></button>`).join('')}`).join('')}</div>`,
    onMount: (b, close) => b.querySelectorAll('[data-s]').forEach(btn => btn.onclick = () => {
      const cur = state.items.find(x => x.id === it.id);
      const sec = sectionById(btn.dataset.s);
      const food = FOOD_BY_ID[cur.foodId];
      const next = { ...cur, sectionId: btn.dataset.s };
      // Moving into/out of the freezer changes how long it keeps.
      const newKind = sec.zone.kind === 'freezer' ? 'freezer' : sec.zone.kind === 'fridge' ? 'fridge' : 'pantry';
      if (food && newKind !== storageKind(cur) && shelfLifeDays(food, newKind)) next.expires = addDays(today(), shelfLifeDays(food, newKind));
      saveItem(next); close(); closeDetail(); haptic();
      toast(`Moved to ${sec.zone.name} › ${sec.name}`, { icon: '📦' });
    }),
  });
}

// ---------- editor ----------
export function editItem(it, { isNew = false } = {}) {
  const tagsStr = (it.tags || []).join(', ');
  openSheet({
    title: isNew ? 'Add to your kitchen' : 'Edit item',
    html: `
      <form class="item-form" autocomplete="off">
        <div class="row" style="align-items:flex-end;gap:10px">
          <label class="field" style="width:76px"><span>Icon</span><input class="input" name="emoji" value="${attr(it.emoji)}" style="text-align:center;font-size:24px" maxlength="4"></label>
          <label class="field grow"><span>Name</span><input class="input" name="name" value="${attr(it.name)}" required></label>
        </div>
        <div class="row" style="gap:8px;margin:-4px 0 12px"><span class="photo-prev">${it.image ? imgTag(it.image) : ''}</span><label class="btn btn-ghost btn-sm">📸 <span data-photolbl>${it.image ? 'Change photo' : 'Add photo'}</span><input type="file" accept="image/*" capture="environment" data-photo hidden></label>${it.image ? '<button type="button" class="btn btn-ghost btn-sm" data-nophoto>Remove</button>' : ''}</div>
        ${it.off ? `<div class="where-banner" style="background:var(--sage-2);color:var(--sage)">🏷️ <span>Label found: <b>${esc(it.brand || '')} ${esc(it.off.name)}</b>${it.off.quantity ? ' · ' + esc(it.off.quantity) : ''}</span></div>` : ''}
        <div class="row" style="gap:10px">
          <label class="field"><span>Quantity</span><div class="stepper"><button type="button" data-d="-1">−</button><input name="qty" inputmode="decimal" value="${attr(it.qty)}"><button type="button" data-d="1">+</button></div></label>
          <label class="field grow"><span>Unit</span><select class="input" name="unit">${[...new Set([it.unit, ...UNITS])].map(u => `<option ${u === it.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
        </div>
        <div class="row" style="gap:10px"><label class="field grow"><span>Brand</span><input class="input" name="brand" value="${attr(it.brand || '')}" placeholder="Snuggle"></label><label class="field grow"><span>Kind</span><input class="input" name="kind" value="${attr(it.kind || '')}" placeholder="Blue Sparkle, 2%, low sodium…"></label></div>
        <div class="row" style="gap:10px"><label class="field" style="width:34%"><span>Size</span><input class="input" name="size" value="${attr(it.size || '')}" placeholder="123 fl oz"></label><label class="field grow"><span>Bought at</span><input class="input" name="store" list="ed-stores" value="${attr(it.store || '')}" placeholder="Hannaford"><datalist id="ed-stores">${knownStores().map(n => `<option value="${attr(n)}">`).join('')}</datalist></label><label class="field" style="width:24%"><span>Paid</span><input class="input" name="price" inputmode="decimal" value="${it.price != null ? attr(Number(it.price).toFixed(2)) : ''}" placeholder="$"></label></div>
        <div class="row" style="gap:10px"><label class="field grow"><span>Where it lives</span>${locationSelect(it.sectionId)}</label><label class="field" style="width:36%"><span>Grab it</span><select class="input" name="pull">${PULLS.map(p => `<option value="${p.id}" ${pullOf(it) === p.id ? 'selected' : ''}>${p.emoji} ${p.name}</option>`).join('')}</select></label></div>
        <div class="row" style="gap:10px;${GEAR_CATS.has(it.cat) || SUPPLY_CATS.has(it.cat) ? 'display:none' : ''}" data-dates>
          <label class="field" style="width:42%"><span>Date type</span><select class="input" name="dateType">${DATE_TYPES.map(t => `<option ${t === (it.dateType || 'Estimated') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="field grow"><span>${it.batches?.length ? 'Soonest date' : 'Date'}</span><input class="input" type="date" name="expires" value="${attr(it.expires || '')}"></label>
        </div>
        <p class="small muted expiry-hint" style="margin:-6px 0 12px"></p>
        <div class="row" style="gap:10px">
          <label class="field grow" style="${GEAR_CATS.has(it.cat) || SUPPLY_CATS.has(it.cat) ? 'display:none' : ''}"><span>Opened on</span><input class="input" type="date" name="openedOn" value="${attr(it.openedOn || '')}"></label>
          <label class="field grow"><span>Low at or below</span><input class="input" name="minQty" inputmode="decimal" placeholder="Blank = no alert" value="${attr(it.minQty ?? '')}"></label>
          <label class="field grow"><span>Check every (days)</span><input class="input" name="reorderDays" inputmode="numeric" placeholder="e.g. 30" value="${attr(it.reorderDays ?? '')}"></label>
        </div>
        ${it.batches?.length ? `<p class="small muted" style="margin:-6px 0 12px">This item has ${it.batches.length} batches — quantity changes come out of the oldest first.</p>` : ''}
        <label class="field"><span>Category</span><select class="input" name="cat">${CATEGORIES.map(c => `<option value="${c.id}" ${c.id === it.cat ? 'selected' : ''}>${c.emoji} ${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Tags <small style="text-transform:none;letter-spacing:0">(e.g. thanksgiving, christmas, party)</small></span><input class="input" name="tags" value="${attr(tagsStr)}"></label>
        <label class="field"><span>Notes</span><textarea class="input" name="notes" rows="2">${esc(it.notes || '')}</textarea></label>
        <div class="row" style="gap:10px;margin-top:4px">
          ${isNew ? '' : '<button type="button" class="btn btn-danger" data-del>' + icon('trash') + '</button>'}
          <button class="btn btn-brass grow" type="submit">${icon('check')} ${isNew ? 'Put it away' : 'Save'}</button>
        </div>
      </form>`,
    onMount: (b, close) => {
      const f = b.querySelector('form');
      const qty = f.qty;
      let photo = it.image || '';
      // gear and household supplies have no dates; follow the category if it's changed here
      f.cat.addEventListener('change', () => { const hide = GEAR_CATS.has(f.cat.value) || SUPPLY_CATS.has(f.cat.value); b.querySelector('[data-dates]').style.display = hide ? 'none' : ''; f.openedOn.closest('.field').style.display = hide ? 'none' : ''; });
      b.querySelector('[data-photo]').onchange = async e => {
        const file = e.target.files[0]; e.target.value = ''; if (!file) return;
        const flat = await flattenPhoto(file, { title: 'Square up the photo', hint: 'Drag the four dots onto the corners of the package. For a bag or a jar, just box it in.' }); if (!flat) return;
        photo = (await photoFromFile(await toBlob(flat), 400)).thumb; b.querySelector('.photo-prev').innerHTML = `<img src="${photo}" alt="">`; b.querySelector('[data-photolbl]').textContent = 'Change photo'; haptic(); };
      b.querySelector('[data-nophoto]')?.addEventListener('click', e => { photo = ''; b.querySelector('.photo-prev').innerHTML = ''; e.target.remove(); });
      f.querySelectorAll('[data-d]').forEach(btn => btn.onclick = () => { qty.value = Math.max(0, Math.round(((parseQty(qty.value) || 0) + Number(btn.dataset.d) * stepFor(f.unit.value)) * 100) / 100); haptic(); });
      const hint = () => {
        const food = FOOD_BY_ID[it.foodId] || matchFood(f.name.value);
        const sec = sectionById(f.sectionId.value);
        if (!food || !sec) { b.querySelector('.expiry-hint').textContent = ''; return; }
        const kind = sec.zone.kind === 'freezer' ? 'freezer' : sec.zone.kind === 'fridge' ? 'fridge' : 'pantry';
        const d = shelfLifeDays(food, kind);
        b.querySelector('.expiry-hint').innerHTML = d ? `Typical: about <b>${span(d, true)}</b> in the ${kind}. <button type="button" style="color:var(--brass-dark);font-weight:700" data-setexp="${d}">Use that</button>` : (food.life.fridge || food.life.freezer || food.life.pantry) ? `Not recommended to store in the ${kind}.` : '';
        b.querySelector('[data-setexp]')?.addEventListener('click', e => { f.expires.value = addDays(today(), Number(e.target.dataset.setexp)); haptic(); });
      };
      f.sectionId.onchange = hint; f.name.onchange = hint; hint();
      b.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!await confirmBox(`Remove ${it.name} from your kitchen?`, { ok: 'Remove', danger: true })) return;
        removeItem(it.id, 'removed'); close(); toast('Removed', { icon: '🗑️' });
      });
      f.onsubmit = e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(f));
        const next = {
          ...it, ...data,
          name: data.name.trim() || it.name, emoji: data.emoji.trim() || it.emoji,
          qty: isFinite(parseQty(data.qty)) ? parseQty(data.qty) : Number(it.qty) || 0, minQty: data.minQty === '' || !isFinite(parseQty(data.minQty)) ? null : parseQty(data.minQty),
          reorderDays: Math.round(Number(data.reorderDays)) > 0 ? Math.round(Number(data.reorderDays)) : null,
          checkedOn: Math.round(Number(data.reorderDays)) !== Number(it.reorderDays || 0) ? today() : it.checkedOn || null,
          expires: data.expires || null, tags: data.tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
          openedOn: data.openedOn || null, opened: !!data.openedOn, image: photo,
          brand: (data.brand || '').trim(), kind: (data.kind || '').trim(), size: (data.size || '').trim(), store: (data.store || '').trim(),
          price: data.price === '' || data.price == null || !isFinite(Number(String(data.price).replace('$', ''))) ? null : Math.round(Number(String(data.price).replace('$', '')) * 100) / 100,
        };
        if (data.expires !== (it.expires || '') || data.dateType !== (it.dateType || 'Estimated')) next.dated = data.dateType !== 'Estimated';
        if (it.batches?.length) {
          // reconcile edits onto batches: dates go to the soonest batch, qty changes FIFO / newest
          const bs = next.batches = structuredClone(it.batches);
          bs[0].expires = next.expires; bs[0].dateType = next.dateType;
          let diff = Math.round((next.qty - it.qty) * 100) / 100;
          if (diff > 0) bs[bs.length - 1].qty = Number(bs[bs.length - 1].qty) + diff;
          else for (const bt of bs) { if (diff >= 0) break; const take = Math.min(Number(bt.qty), -diff); bt.qty = Number(bt.qty) - take; diff += take; }
        }
        if (!next.foodId) next.foodId = matchFood(next.name)?.id || null;
        if (isNew) { const added = addItem({ ...next, noExpiry: true }); afterAdd(added); } else { saveItem(next); toast('Saved', { icon: '✅' }); }
        haptic(20); close();
      };
    },
  });
}

function afterAdd(it) {
  const s = sectionById(it.sectionId);
  toast(`${it.name} → ${s ? s.zone.name + ' › ' + s.name : 'kitchen'}`, { icon: it.emoji, action: 'Show me', onAction: () => actions.revealItem(it.id) });
  confetti(innerWidth / 2, innerHeight * .6, 18);
}

// ---------- add flow ----------
let scanStop = null;

// the big aisles, split up when browsing
const AISLE_GROUPS = {
  kitchenware: [
    ['🍳 Pots & pans', ['frying-pan', 'cast-iron-skillet', 'saucepan', 'stock-pot', 'dutch-oven', 'griddle', 'wok', 'roasting-pan', 'slow-cooker', 'stand-mixer']],
    ['🧁 Bakeware', ['baking-sheet', 'muffin-tin', 'cake-pan', 'pie-dish', 'casserole-dish', 'loaf-pan', 'cooling-rack', 'mixing-bowls', 'rolling-pin', 'measuring-cups', 'cookie-cutters', 'disposable-foil-pans']],
    ['🥄 Utensils & gadgets', ['spatula', 'wooden-spoons', 'ladle', 'whisk', 'tongs', 'can-opener', 'vegetable-peeler', 'cheese-grater', 'colander', 'meat-thermometer', 'turkey-baster', 'oven-mitts']],
    ['🔪 Knives & cutting boards', ['chef-s-knife', 'knife-block', 'steak-knives', 'cutting-board']],
    ['🍽️ Dishes, silverware & containers', ['silverware', 'dinner-plates', 'bowls', 'mugs', 'drinking-glasses', 'food-storage-containers']],
    ['🎄 Holiday & seasonal tableware', ['seasonal-tableware', 'holiday-plates', 'holiday-mugs', 'tablecloth', 'serving-platter', 'gravy-boat', 'punch-bowl', 'cake-stand', 'holiday-napkins', 'birthday-candles']],
  ],
};

export function addFlow({ sectionId = null, query = '' } = {}) {
  const popular = ['milk', 'eggs', 'bread', 'butter', 'bananas', 'chicken-breast', 'ground-beef', 'cheddar-cheese', 'apples', 'onions', 'potatoes', 'coffee', 'orange-juice', 'spaghetti', 'white-rice', 'lettuce', 'tomatoes', 'greek-yogurt'];
  openSheet({
    title: 'Add groceries',
    html: `
      <div class="seg seg-sm" style="margin-bottom:14px"><button class="on" data-v="catalog">🔎 Find</button><button data-v="snap">📸 Snap</button><button data-v="scan">▥ Scan</button><button data-v="label">🏷️ Labels</button><button data-v="custom">✏️</button></div>
      <div data-pane="catalog">
        <div class="search" style="margin:0 0 10px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="input" placeholder="Milk, cumin, turkey baster…" value="${attr(query)}" data-q></div>
        <div data-results class="stagger"></div>
        <div data-popular>
          <div class="group-h">Quick add<span class="line"></span></div>
          <div class="row wrap" style="gap:8px">${popular.map(id => FOOD_BY_ID[id]).filter(Boolean).map(f => `<button class="chip" data-f="${f.id}">${f.emoji} ${esc(f.name)}</button>`).join('')}</div>
          <div class="group-h">Kitchen gear<span class="line"></span></div>
          <div class="row wrap" style="gap:8px">${['frying-pan', 'stock-pot', 'baking-sheet', 'spatula', 'cutting-board', 'silverware', 'dinner-plates', 'food-storage-containers', 'aluminum-foil', 'plastic-wrap'].map(id => FOOD_BY_ID[id]).filter(Boolean).map(f => `<button class="chip" data-f="${f.id}">${f.emoji} ${esc(f.name)}</button>`).join('')}<button class="chip" data-c="kitchenware">🍳 All cookware &amp; dishes…</button></div>
          <div class="group-h">Browse by aisle<span class="line"></span></div>
          <div class="row wrap" style="gap:8px">${CATEGORIES.map(c => `<button class="chip" data-c="${c.id}">${c.emoji} ${esc(c.name)}</button>`).join('')}</div>
        </div>
      </div>
      <div data-pane="snap" class="hidden">
        <p class="small muted" style="margin-top:0">Point the camera at it: as soon as it sees the barcode it shows what it is, before you take the picture. Take the front, then the barcode or date label if you like (up to three). It also reads the best-by date, and the name off the package when no database knows it.</p>
        <div class="row" style="gap:8px"><button type="button" class="btn btn-brass grow" data-golive>📷 Camera</button><label class="btn btn-ghost grow">🖼️ Gallery<input type="file" accept="image/*" multiple data-snap hidden></label></div>
        <div data-livecam></div>
        <div class="snap-tray" data-snaptray></div>
        <div data-snapres></div>
      </div>
      <div data-pane="scan" class="hidden">
        <div class="scanner"><video playsinline muted></video><div class="reticle"></div><div class="laser"></div></div>
        <p class="small muted" data-scanmsg style="text-align:center">Point at a barcode. We'll pull the real product label from Open Food Facts.</p>
        <div class="row"><input class="input grow" inputmode="numeric" placeholder="…or type the barcode digits" data-code><button class="btn btn-brass" data-lookup>Look up</button></div>
      </div>
      <div data-pane="label" class="hidden">
        <p class="small muted" style="margin-top:0">Search millions of real products (brands, sizes, nutrition labels) from the open Open Food Facts database.</p>
        <div class="row"><input class="input grow" placeholder="e.g. Cheerios, Heinz ketchup" data-lq><button class="btn btn-brass" data-lgo>Search</button></div>
        <div data-lres class="stagger" style="margin-top:12px"></div>
      </div>
      <div data-pane="custom" class="hidden"><p class="muted">Anything at all — homemade sauce, a gift basket, grandma's gravy boat.</p><button class="btn btn-brass btn-block" data-custom>${icon('edit')} Start a custom item</button></div>
    `,
    onMount: (b, close) => {
      const panes = $$('[data-pane]', b);
      segmented($('.seg', b), v => {
        panes.forEach(p => p.classList.toggle('hidden', p.dataset.pane !== v));
        if (v === 'scan') startScan(b, close); else stopScan();
        if (v !== 'snap') stopLive();
        if (v === 'label') setTimeout(() => $('[data-lq]', b).focus(), 50);
      });
      const pick = (food, extra = {}) => { stopScan(); stopLive(); close(); editItem(makeItem({ foodId: food?.id, name: food?.name, ...(sectionId ? { sectionId } : {}), ...extra }), { isNew: true }); };
      const q = $('[data-q]', b), res = $('[data-results]', b), pop = $('[data-popular]', b);
      const run = () => {
        const v = q.value.trim();
        pop.classList.toggle('hidden', !!v);
        if (!v) { res.innerHTML = ''; return; }
        const hits = searchFoods(v);
        res.innerHTML = hits.map(f => `<button class="irow" style="width:100%;text-align:left;--tint:${catOf(f.cat).color}" data-f="${f.id}"><span class="em">${f.emoji}</span><span class="t"><b>${esc(f.name)}</b><small>${catOf(f.cat).name}${f.life.fridge || f.life.pantry || f.life.freezer ? ' · keeps ' + bestLife(f) : ''}</small></span>${icon('plus')}</button>`).join('')
          + `<button class="irow" style="width:100%;text-align:left" data-new><span class="em">✏️</span><span class="t"><b>Add “${esc(v)}”</b><small>Custom item</small></span>${icon('plus')}</button>`
          + `<button class="irow" style="width:100%;text-align:left" data-off><span class="em">🏷️</span><span class="t"><b>Search labels for “${esc(v)}”</b><small>Real products from Open Food Facts</small></span>${icon('next')}</button>`;
      };
      q.oninput = run; if (query) run(); else setTimeout(() => q.focus(), 300);
      b.addEventListener('click', e => {
        const f = e.target.closest('[data-f]'); if (f) return pick(FOOD_BY_ID[f.dataset.f]);
        const c = e.target.closest('[data-c]');
        if (c) {
          q.value = ''; pop.classList.add('hidden');
          const row = x => `<button class="irow" style="width:100%;text-align:left" data-f="${x.id}"><span class="em">${x.emoji}</span><span class="t"><b>${esc(x.name)}</b></span>${icon('plus')}</button>`;
          const all = FOODS.filter(x => x.cat === c.dataset.c), groups = AISLE_GROUPS[c.dataset.c];
          if (!groups) res.innerHTML = all.map(row).join('');
          else {
            const used = new Set(groups.flatMap(g => g[1]));
            res.innerHTML = [...groups, ['More', all.filter(x => !used.has(x.id)).map(x => x.id)]].filter(g => g[1].length)
              .map(([name, ids]) => `<div class="group-h">${esc(name)}<span class="line"></span></div>${ids.map(id => FOOD_BY_ID[id]).filter(Boolean).map(row).join('')}`).join('');
          }
          res.innerHTML += '<button class="btn btn-ghost btn-block" data-back>← All aisles</button>';
          return;
        }
        if (e.target.closest('[data-back]')) { res.innerHTML = ''; pop.classList.remove('hidden'); return; }
        if (e.target.closest('[data-new]')) return pick(null, { name: q.value.trim(), emoji: '📦' });
        if (e.target.closest('[data-off]')) { $('.seg button[data-v=label]', b).click(); $('[data-lq]', b).value = q.value; labelSearch(b, pick); return; }
        if (e.target.closest('[data-custom]')) return pick(null, { name: '', emoji: '📦' });
        const lr = e.target.closest('[data-lr]'); if (lr) { const p = b._labelHits[Number(lr.dataset.lr)]; return pickProduct(p, pick); }
      });
      $('[data-lgo]', b).onclick = () => labelSearch(b, pick);
      $('[data-lq]', b).onkeydown = e => { if (e.key === 'Enter') labelSearch(b, pick); };
      $('[data-lookup]', b).onclick = () => barcodeLookup($('[data-code]', b).value, b, pick);
      b._pick = pick;
      // photos of the same thing pile up in a tray; each new one re-reads them all together
      let snaps = [];
      const tray = $('[data-snaptray]', b);
      const drawTray = () => {
        tray.innerHTML = snaps.length ? snaps.map((f, i) => `<span class="snap-thumb"><img src="${URL.createObjectURL(f)}" alt=""><button type="button" data-unsnap="${i}" aria-label="Remove photo">×</button></span>`).join('') + (snaps.length < 3 ? `<button type="button" class="snap-add" data-snapmore>＋<small>barcode or date</small></button>` : '') : '';
        tray.querySelector('[data-snapmore]')?.addEventListener('click', openLive);
        tray.querySelectorAll('[data-unsnap]').forEach(x => x.onclick = () => { snaps.splice(Number(x.dataset.unsnap), 1); drawTray(); if (snaps.length) snapFlow(snaps, b, pick); else $('[data-snapres]', b).innerHTML = ''; });
      };
      b.querySelectorAll('[data-snap]').forEach(inp => inp.onchange = () => { if (inp.files.length) { snaps = [...snaps, ...inp.files].slice(-3); drawTray(); snapFlow(snaps, b, pick); } inp.value = ''; });
      // the live camera: shows what it is while you aim; the shutter adds the photo, and it stays open for the next one
      function openLive() { liveSnap(b, pick, file => { snaps = [...snaps, file].slice(-3); drawTray(); snapFlow(snaps, b, pick); }); }
      $('[data-golive]', b).onclick = openLive;
    },
    onClose: () => { stopScan(); stopLive(); },
  });
}

// Snap: photo → barcode label or AI guess → choose which picture to keep
// ---------- live camera: see what the app thinks it is before taking the picture ----------
// Keeps reading the barcode in the camera view (the phone's own detector if it has one, else ZXing on a
// snapshot a few times a second), looks it up as soon as one reads, and shows the answer over the picture.
let liveStop = null;
function stopLive() { liveStop?.(); liveStop = null; }
async function liveSnap(b, pick, addPhoto) {
  stopLive();
  // its own marker: [data-live] is the household activity strip, which main.js redraws on every update
  const box = $('[data-livecam]', b);
  // a see-through poster, or Android shows a big grey play button until the first frame arrives
  box.innerHTML = `<div class="live-cam"><video playsinline muted autoplay poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><div class="reticle"></div>
      <div class="live-card" data-livecard>Point at the barcode…</div>
      <div class="live-bar"><button type="button" class="btn btn-ghost btn-sm" data-liveclose>Close</button><button type="button" class="live-shutter" data-shutter aria-label="Take the picture"></button><span style="width:64px"></span></div></div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'end' }); // the shutter sits at the bottom of the picture
  const video = $('video', box), card = $('[data-livecard]', box);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
  catch {
    box.innerHTML = `<div class="where-banner">📷 <span>The live camera isn’t available. <label class="link" style="cursor:pointer">Use the phone’s camera<input type="file" accept="image/*" capture="environment" data-livefallback hidden></label> instead.</span></div>`;
    box.querySelector('[data-livefallback]').onchange = e => { if (e.target.files[0]) addPhoto(e.target.files[0]); };
    return;
  }
  video.srcObject = stream; await video.play().catch(() => { });
  let alive = true, last = '', busy = false, found = null;
  const det = 'BarcodeDetector' in window ? new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }) : null;
  if (!det) await loadZXing();
  const Z = window.ZXing, hints = new Map();
  if (Z) { hints.set(Z.DecodeHintType.TRY_HARDER, true); hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_E]); }
  const reader = Z ? new Z.MultiFormatReader() : null; reader?.setHints(hints);
  const frame = document.createElement('canvas');
  const read = async () => {
    if (det) { const r = await det.detect(video).catch(() => []); return r[0]?.rawValue || null; }
    const s = Math.min(1, 1100 / (video.videoWidth || 1100)); frame.width = Math.round((video.videoWidth || 640) * s); frame.height = Math.round((video.videoHeight || 480) * s);
    const g = frame.getContext('2d', { willReadFrequently: true }); g.filter = 'grayscale(1) contrast(1.4)'; g.drawImage(video, 0, 0, frame.width, frame.height);
    try { return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(frame))), hints).getText(); } catch { return null; }
  };
  const tick = async () => {
    if (!alive) return;
    if (!busy && video.readyState >= 2) {
      busy = true;
      const code = await read();
      if (code && code !== last) {
        last = code; haptic(20);
        card.innerHTML = `🏷️ ${esc(code)}<br><small>Looking it up…</small>`;
        const p = await lookupBarcode(code).catch(() => null);
        if (!alive) return;
        const food = p?.foodId ? FOOD_BY_ID[p.foodId] : null;
        found = { code, p, food };
        card.innerHTML = p
          ? `<b>${esc(p.emoji || food?.emoji || '🏷️')} ${esc(p.name)}</b><small>${[p.brand, food?.name, p.source === 'household' ? 'named before here' : p.source].filter(Boolean).map(esc).join(' · ')}</small><button type="button" class="btn btn-brass btn-sm" data-liveuse>Use this</button>`
          : `<b>🏷️ ${esc(code)}</b><small>No database knows it yet. Take the picture and it'll read the name off the package.</small>`;
        card.querySelector('[data-liveuse]')?.addEventListener('click', () => { stopLive(); box.innerHTML = ''; pick(food, { name: p.name || food?.name, brand: p.brand, kind: kindFrom(p.name, p.brand, food), size: p.quantity || '', barcode: code, emoji: p.emoji || food?.emoji || '🛒', foodId: food?.id || null, image: p.image || '', off: p.source === 'household' || p.source === 'UPCitemdb' ? null : p }); });
      }
      busy = false;
    }
    setTimeout(tick, 250);
  };
  tick();
  $('[data-shutter]', box).onclick = () => {
    const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    c.toBlob(blob => { if (!blob) return; haptic(25); addPhoto(new File([blob], `live-${Date.now()}.jpg`, { type: 'image/jpeg' }), found?.code); }, 'image/jpeg', 0.92);
  };
  $('[data-liveclose]', box).onclick = () => { stopLive(); box.innerHTML = ''; };
  liveStop = () => { alive = false; stream.getTracks().forEach(t => t.stop()); };
}

async function snapFlow(files, b, pick) {
  const out = $('[data-snapres]', b);
  const run = (b._snapRun = (b._snapRun || 0) + 1); // a newer photo replaces an older answer
  out.innerHTML = loader('Looking at your photo' + (files.length > 1 ? 's' : '') + '…', ['📸', '🔍', '🥕']);
  const status = t => { const x = out.querySelector('.loader-text'); if (x) x.textContent = t; };
  let r;
  try { r = await identify(files, status); } catch (e) { out.innerHTML = '<div class="empty"><span class="big">🤔</span>Couldn’t read that photo.</div>'; return; }
  if (run !== b._snapRun) return;
  // a best-by date printed on the package goes straight onto the item
  const dated = r.date ? { expires: r.date.date, dateType: r.date.type || 'Best by', dated: true } : {};
  const dateLine = r.date ? `<div class="where-banner" style="margin-top:8px">📅 <span>${esc(r.date.type || 'Best by')} <b>${fmtDate(r.date.date)}</b>, read off the label</span></div>` : '';
  const choosePic = (other, otherLabel) => `<div class="pic-choice"><label><input type="radio" name="pic" value="mine" checked><img src="${r.photo}" alt=""><span>My photo</span></label><label><input type="radio" name="pic" value="theirs">${other}<span>${otherLabel}</span></label></div>`;
  const usePic = () => out.querySelector('input[name=pic]:checked')?.value === 'mine';
  const more = files.length < 3 ? '<p class="small muted" style="text-align:center;margin:6px 0 0">Not right? Add a photo of the barcode or the name with ＋ above.</p>' : '';
  if (r.product) {
    const p = r.product, food = p.foodId ? FOOD_BY_ID[p.foodId] : null;
    const from = p.source === 'household' ? 'named before in your household' : p.source ? `from ${esc(p.source)}` : '';
    out.innerHTML = `<div class="where-banner" style="background:var(--sage-2);color:var(--sage)">🏷️ <span>Barcode ${esc(r.code)}: <b>${p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? esc(p.brand) + ' ' : ''}${esc(p.name)}</b>${from ? `<br><small>${from}</small>` : ''}</span></div>${dateLine}
      ${choosePic(p.image ? `<img src="${attr(p.image)}" alt="">` : `<span class="pic-emoji">${p.emoji || food?.emoji || '🛒'}</span>`, 'Label photo')}
      <button class="btn btn-brass btn-block" data-go>${icon('check')} Use this</button>`;
    out.querySelector('[data-go]').onclick = () => pick(food, { name: p.name || food?.name, brand: p.brand, kind: kindFrom(p.name, p.brand, food), size: p.quantity || '', barcode: p.barcode, off: p.source === 'household' || p.source === 'UPCitemdb' ? null : p, emoji: p.emoji || food?.emoji || '🛒', foodId: food?.id || null, image: usePic() ? r.photo : (p.image || ''), ...dated });
    return;
  }
  const codeNote = r.code ? `<div class="where-banner" style="margin-bottom:8px">🏷️ <span>Read barcode <b>${esc(r.code)}</b>, but no database knows it yet. Pick or name it once and every phone here will know it next time.</span></div>` : '';
  if (!r.candidates.length) {
    out.innerHTML = `${codeNote}<div class="where-banner">🤔 <span>${r.offline ? 'The food spotter needs an internet connection the first time.' : `Not sure what that is${r.labels[0] ? ` (looks like “${esc(r.labels[0].label)}”)` : ''}.`}</span></div>${dateLine}
      <img src="${r.photo}" alt="" style="width:120px;border-radius:14px;display:block;margin:8px auto">
      <button class="btn btn-brass btn-block" data-custom-photo>${icon('edit')} Name it myself</button>${more}`;
    out.querySelector('[data-custom-photo]').onclick = () => pick(null, { name: '', emoji: '📦', image: r.photo, barcode: r.code || '', ...dated });
    return;
  }
  out.innerHTML = `${codeNote}<p style="margin:6px 0 8px;font-weight:600">${r.candidates[0].fromText ? 'From the words on the package, is it…' : 'Is it one of these?'}</p>
    ${r.candidates.map((c, i) => `<button class="irow" style="width:100%;text-align:left;--tint:${catOf(c.food.cat).color}" data-cand="${i}"><span class="em">${c.food.emoji}</span><span class="t"><b>${esc(c.food.name)}</b><small>${c.fromText ? `reads “${esc(c.label)}”` : `${Math.round(c.prob * 100)}% sure · looks like ${esc(c.label)}`}</small></span>${icon('next')}</button>`).join('')}
    ${dateLine}
    ${choosePic(`<span class="pic-emoji" data-their>${r.candidates[0].food.emoji}</span>`, 'App picture')}
    <button class="btn btn-ghost btn-block btn-sm" data-custom-photo>None of these — name it myself</button>${more}`;
  out.querySelectorAll('[data-cand]').forEach(btn => {
    btn.onmouseenter = () => { out.querySelector('[data-their]').textContent = r.candidates[Number(btn.dataset.cand)].food.emoji; };
    btn.onclick = () => { const c = r.candidates[Number(btn.dataset.cand)]; pick(c.food, { ...(usePic() ? { image: r.photo } : {}), barcode: r.code || '', ...dated }); };
  });
  out.querySelector('[data-custom-photo]').onclick = () => pick(null, { name: r.labels[0]?.label || '', emoji: '📦', image: r.photo, barcode: r.code || '', ...dated });
}

const bestLife = f => { const d = Math.max(f.life.pantry, f.life.fridge); const z = f.life.freezer; const s = x => span(x); return [d && s(d), z && s(z) + ' frozen'].filter(Boolean).join(' / '); };

function pickProduct(p, pick) {
  const food = p.foodId ? FOOD_BY_ID[p.foodId] : null;
  pick(food, { name: p.name || food?.name, brand: p.brand, kind: kindFrom(p.name, p.brand, food), size: p.quantity || '', barcode: p.barcode, image: p.image, off: p, emoji: food?.emoji || '🛒', foodId: food?.id || null });
}

async function labelSearch(b, pick) {
  const q = $('[data-lq]', b).value.trim();
  const out = $('[data-lres]', b);
  if (!q) return;
  out.innerHTML = loader('Reading labels…', ['🏷️', '🥫', '🧃']);
  try {
    const hits = await searchProducts(q);
    b._labelHits = hits;
    out.innerHTML = hits.length ? hits.map((p, i) => `<button class="irow" style="width:100%;text-align:left" data-lr="${i}"><span class="em">${p.image ? `<img src="${attr(p.image)}" alt="" loading="lazy">` : '🛒'}</span><span class="t"><b>${esc(p.name)}</b><small>${esc([p.brand, p.quantity].filter(Boolean).join(' · '))}${p.nutrition.kcal != null ? ` · ${p.nutrition.kcal} kcal/${esc(p.nutrition.per)}` : ''}</small></span>${p.nutriscore ? `<span class="grade ${p.nutriscore}" style="width:26px;height:26px;font-size:13px">${p.nutriscore}</span>` : ''}</button>`).join('') : `<div class="empty"><span class="big">🤷</span>No products found. Try a brand name.</div>`;
  } catch (e) {
    out.innerHTML = `<div class="empty"><span class="big">📡</span>${window.LarderNative ? "Couldn't reach Open Food Facts. Check your connection — the built-in catalog still works offline." : 'Label search needs the Larder Android app (the browser blocks it). Barcode lookup and the built-in catalog work here.'}</div>`;
  }
}

async function barcodeLookup(code, b, pick) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length < 6) { toast('That barcode looks too short'); return; }
  const msg = $('[data-scanmsg]', b);
  msg.textContent = `Looking up ${code}…`;
  try {
    const p = await lookupBarcode(code);
    if (!p) { msg.textContent = `No database knows ${code} yet.`; toast('Name it once and every phone here will know it next time', { icon: '🏷️' }); stopScan(); pick(null, { name: '', barcode: code, emoji: '📦' }); return; }
    haptic(30); stopScan(); pickProduct(p, pick);
  } catch {
    msg.textContent = 'Offline? Couldn\'t reach the product databases.';
  }
}

async function startScan(b, close) {
  stopScan();
  const video = $('video', b), msg = $('[data-scanmsg]', b);
  if (hasNativeScanner()) {
    // the Android app: Google's own scanner screen (any angle, glare, curved bags), the one most scanner apps use
    $('.scanner', b)?.classList.add('hidden');
    msg.innerHTML = `<button class="btn btn-brass btn-block" data-native-scan>📷 Scan a barcode</button>`;
    const go = async () => { const code = await nativeScan(); if (code) { $('[data-code]', b).value = code; barcodeLookup(code, b, b._pick); } else msg.innerHTML = `<button class="btn btn-brass btn-block" data-native-scan>📷 Scan a barcode</button>`; msg.querySelector('[data-native-scan]')?.addEventListener('click', go); };
    msg.querySelector('[data-native-scan]').onclick = go;
    go();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) { msg.textContent = 'Camera not available here — type the barcode instead.'; return; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch (e) { msg.textContent = 'Camera permission was denied — type the barcode instead.'; return; }
  video.srcObject = stream; await video.play().catch(() => { });
  let alive = true;
  const found = code => { if (!alive) return; alive = false; $('[data-code]', b).value = code; barcodeLookup(code, b, b._pick); };
  if ('BarcodeDetector' in window) {
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
    const tick = async () => { if (!alive) return; try { const r = await det.detect(video); if (r[0]) return found(r[0].rawValue); } catch { } setTimeout(tick, 220); };
    tick();
  } else {
    await loadZXing();
    const reader = new window.ZXing.BrowserMultiFormatReader();
    reader.decodeFromVideoElementContinuously(video, (res) => { if (res) found(res.getText()); }).catch(() => { });
    const prev = scanStop;
    scanStop = () => { prev?.(); try { reader.reset(); } catch { } };
  }
  const prevStop = scanStop;
  scanStop = () => { alive = false; prevStop?.(); stream.getTracks().forEach(t => t.stop()); scanStop = null; };
}
function stopScan() { scanStop?.(); scanStop = null; }
let zx;
function loadZXing() { return zx ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/zxing.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
