// Sweat Shop: everything in the house that's missing something, looks wrong, or needs a yes, one at a time.
// Fix it and save, say it's right, toss it, or skip. "It's right" is remembered per thing, so it won't ask again.
// Restock run: things whose grab-from spot is empty while more is put away, as a list of moves to make by hand.

import { state, saveItem, removeItem, adjustQty, addToList, itemStatus, fmtQty, parseQty, setBatchDate, groupOf, pullOf, pullInfo, moveToPull, PULLS } from '../store.js';
import { FOOD_BY_ID, GEAR_CATS, SUPPLY_CATS } from '../data/foods.js';
import { openSheet, esc, icon, toast, haptic, confirmBox, $, imgOrEmoji, confetti } from './dom.js';
import { crumb, showItem, labelSheet, editItem, datePickerHTML, wireDatePicker, stepFor, afterPull } from './itemSheet.js';
import { savePhoto, shrink } from '../services/photos.js';

const isFood = it => { const c = FOOD_BY_ID[it.foodId]?.cat || it.cat; return !GEAR_CATS.has(c) && !SUPPLY_CATS.has(c) && !['bath', 'medicine', 'household'].includes(c); };
const said = (it, k) => (it.okd || []).includes(k);

// the checks, most important first; each one says what's off and what fixing it looks like
const CHECKS = [
  { key: 'flag', test: it => !!it.needsCheck, title: it => 'Needs a look', why: it => it.needsCheck },
  { key: 'expired', test: it => itemStatus(it).key === 'expired', title: () => 'Past its date', why: it => `The package date has passed. Still have it and still good? Put in a new date. Gone or bad? Toss it.` },
  { key: 'empty', test: it => Number(it.qty) === 0 && !groupOf(it).some(x => x.id !== it.id && Number(x.qty) > 0), title: () => 'None left', why: () => 'This spot is at 0 and there are none put away. Put it on the list, fix the count, or toss the spot.' },
  { key: 'dupe', test: it => !it.group && state.items.some(x => x.id !== it.id && !x.group && x.name === it.name && (x.brand || '') === (it.brand || '')), title: () => 'In two places?', why: it => { const o = state.items.filter(x => x.id !== it.id && x.name === it.name && (x.brand || '') === (it.brand || '')); return `Also at ${o.map(crumb).join(', ')}. If it's the same thing, link them so the grab order and the list count them together.`; } },
  { key: 'nodate', test: it => isFood(it) && (!it.expires || !it.dated) && !it.noExpiry, title: () => 'No real date', why: () => 'Read the date printed on the package, or tap No date if there isn\'t one.' },
  { key: 'nopic', test: it => !it.image, title: () => 'No picture', why: () => 'Snap the front so it\'s easy to spot on the shelf.' },
  { key: 'nolabel', test: it => isFood(it) && !it.facts?.nutrition?.kcal && it.facts?.nutrition?.kcal !== 0 && !it.labelPics?.nutrition, title: () => 'No nutrition label', why: () => 'Add photos of the Nutrition Facts and ingredients; the numbers get read for you.' },
];

// every thing with something to fix, most urgent first; each with all of its problems
export const keysFor = it => CHECKS.filter(c => !said(it, c.key) && c.test(it)).map(c => c.key);
export function sweatIssues() {
  const out = [];
  for (const it of state.items) { const keys = keysFor(it); if (keys.length) out.push({ id: it.id, keys, rank: CHECKS.findIndex(c => c.key === keys[0]) }); }
  return out.sort((a, b) => a.rank - b.rank);
}
export const sweatCount = () => sweatIssues().length;

export function sweatShop({ only } = {}) {
  let list = sweatIssues().filter(x => !only || x.keys.includes(only));
  if (!list.length) { toast('Nothing to fix. The house is in order.', { icon: '🧵' }); return; }
  let i = 0, fixed = 0;
  const total = list.length;
  const sheet = openSheet({ title: '🧵 Sweat Shop', html: '<div data-ss></div>' });
  const host = $('[data-ss]', sheet.body);
  const next = () => { i++; i < list.length ? render() : finish(); };
  const finish = () => { sheet.close(); if (fixed) confetti(innerWidth / 2, innerHeight / 2, 30); toast(fixed ? `${fixed} fixed. Nice work.` : 'All done for now', { icon: '🧵' }); };
  const render = () => {
    const it = state.items.find(x => x.id === list[i].id); const keys = it ? keysFor(it) : [];
    if (!keys.length) return next();
    const row = { key: keys[0] }, has = k => keys.includes(k), c = CHECKS.find(x => x.key === row.key);
    const others = keys.slice(1).map(k => CHECKS.find(c => c.key === k).title(it));
    host.innerHTML = `
      <div class="row" style="justify-content:space-between;margin-bottom:10px"><span class="pill">${i + 1} of ${total}</span><div style="flex:1;height:6px;border-radius:3px;background:var(--paper-2);margin:0 10px;overflow:hidden"><div style="height:100%;width:${(i / total) * 100}%;background:var(--sage);transition:width .4s var(--ease)"></div></div><button class="btn btn-ghost btn-sm" data-stop>Done</button></div>
      <div class="sheet-hero wood-mid" style="margin:0 -18px 12px;padding:14px">${imgOrEmoji(it)}<h2 style="font-size:20px">${esc(it.name)}</h2><div class="crumb">${esc([it.brand, it.kind, it.size].filter(Boolean).join(' · '))}</div><div class="crumb">📍 ${esc(crumb(it))} · ${pullInfo(it).emoji} ${pullInfo(it).name}</div></div>
      <div class="where-banner" style="margin-bottom:12px">⚠️ <span class="grow"><b>${esc(c.title(it))}.</b> ${esc(c.why(it))}${others.length ? `<br><small class="muted">Also: ${esc(others.join(', '))}</small>` : ''}</span></div>
      <label class="field"><span>How much is there?</span><div class="row"><div class="stepper"><button type="button" data-d="-1">−</button><input data-qty inputmode="decimal" value="${fmtQty(it.qty)}"><button type="button" data-d="1">+</button></div><span class="muted" style="font-weight:600">${esc(it.unit)}</span></div></label>
      ${(has('expired') || has('nodate') || has('flag')) && isFood(it) ? datePickerHTML(it, it.dated ? it.expires : '', it.dateType) : ''}
      <label class="field"><span>Notes</span><input class="input" data-notes value="${esc(it.notes || '')}" placeholder="Anything to remember"></label>
      <div class="row wrap" style="gap:8px;margin-bottom:12px">
        ${has('nopic') || has('flag') ? `<label class="btn btn-ghost btn-sm">📸 ${it.image ? 'New picture' : 'Add a picture'}<input type="file" accept="image/*" capture="environment" data-pic hidden></label>` : ''}
        ${has('nolabel') || has('flag') ? '<button class="btn btn-ghost btn-sm" data-label>🏷️ Label photos</button>' : ''}
        ${has('empty') ? '<button class="btn btn-ghost btn-sm" data-list>🛒 Put it on the list</button>' : ''}
        ${has('dupe') ? '<button class="btn btn-ghost btn-sm" data-link>🔗 Same thing, link them</button>' : ''}
        <button class="btn btn-ghost btn-sm" data-edit>✏️ Edit everything</button>
        <button class="btn btn-ghost btn-sm" data-open>${icon('next')} Open it</button>
      </div>
      <div class="row" style="gap:8px;margin-bottom:8px"><button class="btn btn-ghost grow" data-toss style="color:var(--tomato)">🗑️ Toss it</button>${Number(it.qty) > 0 ? '<button class="btn btn-ghost grow" data-usedup>✅ Used it up</button>' : ''}<button class="btn btn-ghost grow" data-ok>👍 It's right</button></div>
      <div class="row" style="gap:8px"><button class="btn btn-ghost grow" data-skip>Skip</button><button class="btn btn-brass grow" data-save>${icon('check')} Save &amp; next</button></div>`;
    host.children[1].animate([{ opacity: 0, transform: 'translateX(30px)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.2,.8,.2,1)' });
    const q = $('[data-qty]', host);
    host.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { q.value = Math.max(0, Math.round(((parseQty(q.value) || 0) + Number(b.dataset.d) * stepFor(it.unit)) * 100) / 100); haptic(); });
    const readDate = $('[data-date]', host) ? wireDatePicker(host) : null;
    let pic = null;
    $('[data-pic]', host)?.addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; pic = await shrink(f, 400, .8); host.querySelector('.sheet-hero .em')?.replaceWith(Object.assign(document.createElement('img'), { className: 'em', src: pic })); haptic(); });
    const save = ({ ok } = {}) => {
      const cur = structuredClone(state.items.find(x => x.id === it.id)); if (!cur) return;
      const nq = parseQty(q.value); if (!cur.batches?.length && isFinite(nq)) cur.qty = nq;
      cur.notes = $('[data-notes]', host).value.trim();
      delete cur.needsCheck;
      if (ok) cur.okd = [...new Set([...(cur.okd || []), ...keys])];
      if (pic) cur.image = pic;
      saveItem(cur);
      if (readDate) { const v = readDate(); if (v.expires) setBatchDate(it.id, null, v.expires, v.dateType); else if (has('nodate')) saveItem({ ...state.items.find(x => x.id === it.id), noExpiry: true, expires: null, dated: false }); }
      haptic(15);
    };
    $('[data-save]', host).onclick = () => { save(); fixed++; next(); };
    $('[data-ok]', host).onclick = () => { save({ ok: true }); fixed++; next(); };
    $('[data-skip]', host).onclick = next;
    $('[data-stop]', host).onclick = finish;
    $('[data-toss]', host).onclick = async () => { if (!await confirmBox(`Toss ${it.name}? It comes out of the house.`, { ok: 'Toss it', danger: true })) return; removeItem(it.id, 'tossed'); toast(`Tossed ${it.name}`, { icon: '🗑️' }); fixed++; next(); };
    $('[data-list]', host)?.addEventListener('click', () => { addToList({ name: it.name, foodId: it.foodId, unit: it.unit, brand: it.brand || '', kind: it.kind || '', size: it.size || '', cat: it.cat, emoji: it.emoji, reason: 'Ran out' }); toast('On the list', { icon: '🛒' }); save({ ok: true }); fixed++; next(); });
    $('[data-link]', host)?.addEventListener('click', () => {
      const same = state.items.filter(x => x.name === it.name && (x.brand || '') === (it.brand || '') && !x.group);
      const lead = same.find(x => pullOf(x) === 'now') || same[0];
      for (const x of same) saveItem({ ...structuredClone(x), group: lead.id, pull: x.id === lead.id ? pullOf(x) : (pullOf(x) === 'now' ? 'stock' : pullOf(x)) });
      toast(`Linked ${same.length} spots`, { icon: '🔗' }); fixed++; next();
    });
    // eaten before anyone wrote it down: the count goes to 0 (and counts toward how fast the house uses it)
    $('[data-usedup]', host)?.addEventListener('click', () => { adjustQty(it.id, -Number(it.qty)); const cur = state.items.find(x => x.id === it.id); if (cur?.needsCheck) { const c = structuredClone(cur); delete c.needsCheck; saveItem(c); } toast(`${it.name}: used up`, { icon: '✅' }); fixed++; next(); });
    $('[data-label]', host)?.addEventListener('click', () => labelSheet(it.id));
    $('[data-edit]', host).onclick = () => editItem(structuredClone(it));
    $('[data-open]', host).onclick = () => showItem(it.id);
  };
  render();
}

// ---------- restock run ----------
// A grab-from spot that's empty (or missing) while more sits in Pull later / Stock somewhere else.
export function restockNeeds() {
  const seen = new Set(), out = [];
  for (const it of state.items) {
    if (!it.group || seen.has(it.group)) continue; seen.add(it.group);
    const g = groupOf(it), here = g.find(x => pullOf(x) === 'now');
    const from = g.filter(x => pullOf(x) !== 'now' && Number(x.qty) > 0).sort((a, b) => ({ later: 0, stock: 1 }[pullOf(a)] - { later: 0, stock: 1 }[pullOf(b)]));
    if (!from.length) continue;
    if (here && Number(here.qty) > 0) continue;
    out.push({ to: here || null, from: from[0], name: it.name });
  }
  return out;
}

export function restockRun() {
  const draw = (b, close) => {
    const rows = restockNeeds();
    if (!rows.length) { close(); toast('Everything you grab from is stocked', { icon: '📦' }); return; }
    b.innerHTML = `<p class="muted small" style="margin-top:0">These ran out where you grab them, but there's more put away. Bring them over, then tap <b>Done</b> and the count moves with it.</p>
      ${rows.map((r, n) => `<div class="irow" style="padding:10px"><span class="em">${imgOrEmoji(r.from)}</span><span class="t"><b>${esc(r.name)}</b><small style="white-space:normal">From ${pullInfo(r.from).emoji} ${esc(crumb(r.from))} (${fmtQty(r.from.qty)} ${esc(r.from.unit)})<br>To 🟢 ${esc(r.to ? crumb(r.to) : crumb(r.from))}</small></span><button class="btn btn-brass btn-sm" data-done="${n}">${icon('check')} Done</button></div>`).join('')}`;
    b.querySelectorAll('[data-done]').forEach(btn => btn.onclick = () => {
      const r = rows[Number(btn.dataset.done)], step = Math.min(Number(r.from.qty), 1);
      moveToPull(r.from.id, { qty: step, pull: 'now', sectionId: r.to ? r.to.sectionId : r.from.sectionId });
      haptic(15); const lead = groupOf(state.items.find(x => x.group === r.from.group) || r.from).find(x => pullOf(x) === 'now'); if (lead) afterPull(lead.id);
      draw(b, close);
    });
  };
  openSheet({ title: '📦 Restock run', html: '<div data-rr></div>', onMount: (b, close) => draw($('[data-rr]', b), close) });
}
