// Talking to Tote: you say what happened (or ask), and it's done in the app. He does the clear ones right away, with
// Undo on each; anything he isn't sure of he asks about first. Nothing leaves the phone to work out what you meant.

import { putAwayTarget, matchingItem, state, update, undoLast, undoList, recipeById, removeEvent, saveEvent, who, adjustQty, restockItem, addItem, addToList, groupOf, groupQty, transact, usageInfo, isPaused, addPause, endPause, setPace, stillGood, suggestions, recipeMatch, itemStatus, shelfLifeDays, storageKind, fmtQty, fmtDate, parseQty, today, addDays, paceKey, isLead } from '../store.js';
import { FOOD_BY_ID, matchFood } from '../data/foods.js';
import { openSheet, esc, attr, toast, haptic, $ } from './dom.js';
import { actions } from '../router.js';
import { understand, rank, spotFor, wordsOf, recipeIdeas, recipeNamed, expiringItems, ACTIONS } from './quick.js';
import { crumb } from './itemSheet.js';
import { paceSheet, usageSheet, paceLine, untilText } from './pace.js';
import { decide } from './boxes.js';
import { canListen, listen, speak, stopSpeaking, canSpeak, voicePrefs } from '../services/voice.js';
import { brainOn, think } from '../services/brain.js';
import { mealsBetween, planMeal, suggestDays, shopFor, missingFor, moveMeal, swapMeal } from '../services/mealplan.js';
import { SITES, canBrowse } from '../services/recipeweb.js';

const item = id => state.items.find(x => x.id === id);
const label = it => `${it.brand && !it.name.toLowerCase().includes(it.brand.toLowerCase()) ? it.brand + ' ' : ''}${it.name}`;
const amt = (n, unit) => unit === 'ea' || unit === 'each' ? fmtQty(n) : `${fmtQty(n)} ${unit}${Number(n) > 1 && !/s$/.test(unit) && !['lb', 'oz', 'gal'].includes(unit) ? (/(x|ch|sh)$/.test(unit) ? 'es' : 's') : ''}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const pickOne = a => a[Math.floor(Math.random() * a.length)];
const range = w => !w.to ? (w.from <= today() ? 'until you tell me you’re back on it' : `from ${fmtDate(w.from)} on`) : w.from === w.to ? (w.from === today() ? 'today' : fmtDate(w.from)) : `${fmtDate(w.from)} through ${fmtDate(w.to)}`;
const tote = () => window.__tote?.alive?.() ? window.__tote : null;

// someone else's locked or private things aren't Tote's to change
const locked = it => { const d = decide({ kind: 'item', type: 'update', id: it.id, patch: { qty: 1 } }); return d.mode === 'apply' ? '' : d.reason || 'That one’s locked. Its owner has to say OK first.'; };

// ---------- a photo of something we bought ----------
// "put it in the pantry, top shelf" → that shelf. The laundry shelves are what this house calls "the pantry";
// the closet one is "the closet pantry".
const ALIAS = { 'laundry-top': 'pantry laundry washer dryer', 'laundry-mid': 'pantry laundry washer dryer', 'laundry-counter': 'laundry washer dryer counter', pantry: 'closet pantry', fridge: 'fridge refrigerator', freezer: 'freezer', counter: 'counter', island: 'island' };
const SHELF = ['top', 'middle', 'bottom', 'door', 'drawer', 'left', 'right', 'floor', 'bin', 'butter', 'crisper', 'second', 'third'];
export function placeNamed(text) {
  const said = new Set(String(text || '').toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !['the', 'put', 'and', 'with', 'shelf', 'one', 'them', 'goes', 'into'].includes(w)));
  if (!said.size) return null;
  let best = null;
  for (const z of state.zones) {
    const zw = new Set(`${z.name} ${ALIAS[z.id] || ''}`.toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(w => w.length > 2));
    let zs = 0; for (const w of said) if (zw.has(w) && !SHELF.includes(w)) zs += w === 'pantry' && z.id === 'pantry' && !said.has('closet') ? 1 : 2;
    if (!zs) continue;
    for (const s of z.sections) {
      const sw = s.name.toLowerCase(); let ss = 0; for (const w of said) if (SHELF.includes(w) && sw.includes(w)) ss++;
      const score = zs * 10 + ss;
      if (!best || score > best.score) best = { score, zone: z, section: s, exact: ss > 0 };
    }
  }
  return best;
}
function fromPhoto(seen, said) {
  const p = seen.product, food = p?.foodId ? FOOD_BY_ID[p.foodId] : seen.candidates[0]?.food;
  if (!p && !food) return null;
  const n = Number((said.match(/\b(\d+)\b/) || [])[1]) || ({ two: 2, three: 3, four: 4, five: 5, six: 6 }[(said.match(/\b(two|three|four|five|six)\b/i) || [])[1]?.toLowerCase()]) || 1;
  const place = placeNamed(said), date = seen.date?.date || null, dateType = date ? (seen.date.type || 'Best by') : 'Estimated';
  const name = p?.name || food.name, brand = p?.brand || '';
  // the same barcode is the same thing; then the same food and brand, whatever unit it was counted in
  const low = x => String(x || '').toLowerCase();
  const have = (seen.code && state.items.find(x => x.barcode === seen.code && !x.boxId))
    || matchingItem(food?.id || null, p?.unit || food?.unit, brand, '', name)
    || (food && state.items.find(x => x.foodId === food.id && !x.boxId && (!brand || low(x.brand).includes(low(brand)) || low(brand).includes(low(x.brand)))))
    || (() => { const c = rank(wordsOf(name))[0]; return c?.all && !c.it.boxId ? c.it : null; })() || null;
  if (have && seen.code && !have.barcode) update(s => { const x = s.items.find(y => y.id === have.id); if (x) x.barcode = seen.code; }, 'item-save'); // next time it's instant
  const life = food ? shelfLifeDays(food, have ? storageKind(have) : 'pantry') : 0, expires = date || (life ? addDays(today(), life) : null);
  // somewhere new, or the same shelf we already keep it on: a new batch there. Otherwise its usual home.
  if (have && (!place || (place.zone.sections.some(s => s.id === have.sectionId)))) {
    const to = place ? have : putAwayTarget(have);
    restockItem(to.id, { qty: n, expires, dateType });
    if (p?.image && !String(to.image || '').startsWith('http')) update(s => { const x = s.items.find(y => y.id === to.id); if (x) { if (String(x.image || '').startsWith('photo:')) x.ownPhoto = x.image; x.image = p.image; } }, 'item-photos');
    return { id: to.id, msg: `Added ${amt(n, to.unit)} ${label(to)} to ${crumb(to)}${have.id !== to.id ? ', with the others' : ''}. That’s ${amt(groupQty(to), to.unit)} in all now${date ? `. ${dateType} ${fmtDate(date)}` : ''}.` };
  }
  // something we have, put somewhere new: a linked copy of ours there, counted as backup
  if (have && place) {
    const g = have.group || have.id;
    if (!have.group) update(s => { const x = s.items.find(y => y.id === have.id); if (x) x.group = g; }, 'item-save');
    const it = addItem({ name: have.name, foodId: have.foodId, cat: have.cat, emoji: have.emoji, brand: have.brand || '', kind: have.kind || '', size: have.size || '', barcode: have.barcode || seen.code || '', image: have.image || p?.image || '', unit: have.unit, qty: n, expires, dateType, sectionId: place.section.id });
    update(s => { const x = s.items.find(y => y.id === it.id); if (x) { x.group = g; x.pull = 'stock'; if (have.ownPhoto) x.ownPhoto = have.ownPhoto; } }, 'item-save');
    const at = state.items.find(x => x.id === it.id) || it;
    return { id: it.id, msg: `Added ${amt(n, at.unit)} ${label(at)} to ${crumb(at)}, as backup for the one in ${crumb(have)}${place.exact ? '' : ' (say which shelf and I’ll move it)'}${date ? `. ${dateType} ${fmtDate(date)}` : ''}.` };
  }
  const it = addItem({ name, foodId: food?.id || null, brand, size: p?.quantity || '', barcode: seen.code || '', image: p?.image || '', qty: n, expires, dateType, ...(place ? { sectionId: place.section.id } : {}), ...(food?.unit ? { unit: food.unit } : {}) });
  if (seen.photo) import('../services/photos.js').then(async ph => { const id = 'photo:' + await ph.savePhoto(seen.photo); update(s => { const x = s.items.find(y => y.id === it.id); if (!x) return; if (x.image) x.ownPhoto = id; else x.image = id; }, 'item-photos'); });
  const at = state.items.find(x => x.id === it.id) || it;
  return { id: it.id, msg: `Added ${amt(n, at.unit)} ${label(at)} to ${crumb(at)}${place && !place.exact ? ' (say which shelf and I’ll move it)' : ''}${date ? `. ${dateType} ${fmtDate(date)}` : ''}.` };
}

// ---------- doing it ----------
function doStock(r) {
  if (r.act === 'add') {
    if (r.pick === 'new') {
      const f = matchFood(r.name), it = addItem({ name: r.name, foodId: f?.id, qty: r.qty, ...(r.unit ? { unit: r.unit } : {}) });
      update(s => { const x = s.shopping.filter(e => !(f ? e.foodId === f.id : e.name.toLowerCase() === r.name.toLowerCase())); if (x.length !== s.shopping.length) s.shopping = x; }, 'list-stock');
      return `Added ${amt(r.qty, it.unit)} ${label(it)} to ${crumb(it)}.`;
    }
    const it = putAwayTarget(item(r.pick)), food = FOOD_BY_ID[it.foodId], life = shelfLifeDays(food, storageKind(it));
    restockItem(it.id, { qty: r.qty, expires: life ? addDays(today(), life) : null, dateType: 'Estimated' });
    const off = state.shopping.filter(e => !e.done && (it.foodId ? e.foodId === it.foodId : e.name.toLowerCase() === it.name.toLowerCase()));
    if (off.length) update(s => { s.shopping = s.shopping.filter(e => !off.some(o => o.id === e.id)); }, 'list-stock');
    return `Added ${amt(r.qty, it.unit)} ${label(it)} to ${crumb(it)}. That’s ${amt(groupQty(it), it.unit)} in all now${off.length ? ', and it’s off the list' : ''}.`;
  }
  const it = item(r.pick), have = Number(it.qty) || 0;
  if (r.act === 'open') { update(s => { const x = s.items.find(y => y.id === it.id); x.opened = true; x.openedOn = today(); }, 'item-save'); return `Marked ${label(it)} as opened today.`; }
  if (r.act === 'toss') {
    const n = r.said ? Math.min(r.qty, have) : have;
    update(s => {
      s.history.push({ ts: Date.now(), by: who(), type: 'tossed', name: it.name, foodId: it.foodId, qty: n, unit: it.unit, cat: it.cat });
    }, 'item-qty');
    // the amount comes off without counting as used
    const hn = state.history.length; adjustQty(it.id, -n); update(s => { s.history.splice(hn); }, 'item-qty');
    return `Tossed ${amt(n, it.unit)} ${label(it)}.`;
  }
  const n = r.act === 'gone' ? have : Math.min(r.frac ? (have >= 1 ? r.frac : have * r.frac) : r.qty, have);
  if (n <= 0) return `${label(it)} was already at zero.`;
  adjustQty(it.id, -n);
  const left = groupQty(item(it.id) || it), behind = groupOf(item(it.id)).filter(x => Number(x.qty) > 0 && x.id !== it.id)[0];
  return r.act === 'gone' || left === 0 ? `Used up the ${label(it)}${left > 0 && behind ? `. There’s ${amt(left, it.unit)} more in ${crumb(behind)}` : ''}.` : `Took off ${amt(n, it.unit)} ${label(it)}. ${amt(left, it.unit)} left${Number(item(it.id).qty) === 0 && behind ? `, in ${crumb(behind)}` : ''}.`;
}
function doNeed(r) {
  const it = item(r.item), f = it ? FOOD_BY_ID[it.foodId] : matchFood(r.name);
  const name = it && it.foodId && f ? f.name : r.name;
  const added = addToList({ name, foodId: f?.id, qty: r.qty, ...(r.unit ? { unit: r.unit } : it ? { unit: it.unit } : {}), ...(it && it.foodId === f?.id ? { brand: it.brand || '', kind: it.kind || '', size: it.size || '' } : {}) });
  const e = state.shopping.find(x => !x.done && (f ? x.foodId === f.id : x.name.toLowerCase() === name.toLowerCase()));
  return added ? `Put ${e && Number(e.qty) > 1 ? amt(e.qty, e.unit) + ' ' : ''}${name} on the list.` : `${name} was already on the list${r.qty > 1 && e ? `. It’s ${amt(e.qty, e.unit)} now` : ''}.`;
}
function doPause(r) {
  const it = item(r.pick);
  addPause(it, r.when.from, r.when.to, r.why || '');
  if (r.plenty) { stillGood(it.id); }
  const nm = (FOOD_BY_ID[it.foodId]?.name || it.name), past = r.when.to && r.when.to < today();
  update(s => { for (const x of s.items) if (paceKey(x) === paceKey(it)) x.buySoon = false; }, 'pace');
  const d = usageInfo(item(r.pick)).runsOut;
  return past ? `Got it, ${range(r.when)} won’t count for ${nm}. Your usual pace stays right${d != null ? `, and what you have lasts about ${plural(d, 'day')} more` : ''}.` : `${nm} is on hold ${range(r.when)}. I won’t tell you to buy it${d != null ? `, and what you have should last about ${plural(d, 'day')}` : ''}.`;
}
function doPace(r) { const it = item(r.pick); setPace(it, r.each); const d = usageInfo(it).runsOut; return `Got it: one ${it.unit === 'ea' ? it.name : it.unit + ' of ' + (FOOD_BY_ID[it.foodId]?.name || it.name)} lasts about ${plural(r.each, 'day')} here.${d != null && !isPaused(it) ? (d === 0 ? ' By that, it should be about gone.' : ` What you have lasts about ${plural(d, 'day')} more.`) : ''}`; }
const run = r => ({ stock: doStock, need: doNeed, pause: doPause, pace: doPace, resume: x => { const it = item(x.pick); const was = isPaused(it); endPause(it); const nm = FOOD_BY_ID[it.foodId]?.name || it.name; return was ? `${nm} is back to normal.` : `${nm} wasn’t on hold.`; } })[r.kind](r);

// clear enough to just do?
function ready(r) {
  if (r.kind === 'need') return !!r.name;
  if (r.pick && r.pick !== 'new' && item(r.pick) && locked(item(r.pick))) return false;
  if (r.kind === 'stock') return r.act === 'toss' ? false : !!r.sure && !!r.pick && r.qty > 0;
  return !!r.pick; // holds and paces are by food, so which jar doesn't matter
}

// ---------- the conversation ----------
const EXAMPLES = ['We used the last of the milk', 'Bought 2 boxes of pasta', 'Need eggs and bread', 'We’re not drinking coffee this week', 'What can I make with chicken?', 'Plan dinners for next week', 'What’s planned this week?', 'Let’s cook', 'What should we use up?'];
let lastUndo = null;

export function talkSheet(text = '') {
  const t = tote(); let off, loud = false, gone = false, queue = Promise.resolve();
  openSheet({
    title: '💬 Tote', cls: 'talk-sheet',
    html: `<div class="talk-top" data-top><div class="talk-hi"><b>Tell me what you ate, used, bought or need.</b><small>Or ask me what to cook, what’s running out, or how long something’s been here. 📷 Show me what you bought (type where it goes first, like “pantry, top shelf”), or a receipt.</small></div><div class="talk-spot" data-spot></div></div>
      <div class="talk-log" data-log aria-live="polite"></div>
      <div class="chips talk-eg" data-eg>${EXAMPLES.map(e => `<button type="button" class="chip">${esc(e)}</button>`).join('')}<button type="button" class="chip" data-usage>⏱️ Time in the house</button></div>
      <form class="talk-form" data-form><label class="btn btn-ghost" data-snap aria-label="Show Tote a photo">📷<input type="file" accept="image/*" multiple hidden data-snapin></label>${canListen() ? '<button type="button" class="btn btn-ghost" data-mic aria-label="Speak">🎤</button>' : ''}<input class="input" data-say placeholder="“ate 2 eggs, need bread”" enterkeyhint="send" autocomplete="off" aria-label="Tell Tote"><button class="btn btn-brass" aria-label="Send">➤</button></form>`,
    onMount: (b, close) => {
      const log = $('[data-log]', b), inp = $('[data-say]', b);
      const stand = () => { const r = $('[data-spot]', b)?.getBoundingClientRect(); if (r && r.width) tote()?.front({ x: r.left, y: r.top }); else tote()?.back(); };
      t?.hush?.(); t?.mute?.(true); setTimeout(stand, 480); addEventListener('resize', stand);
      const down = () => setTimeout(() => log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' }), 60);
      const me = s => { log.insertAdjacentHTML('beforeend', `<div class="talk-me">${esc(s)}</div>`); $('[data-eg]', b).hidden = true; };
      const bot = (html, { plain = '', move, face } = {}) => { const d = document.createElement('div'); d.className = 'talk-bot'; d.innerHTML = html; log.append(d); const x = tote(), words = plain || (d.querySelector('p')?.innerText || ''); if (x) { x.react(move || 'nod', face, words.slice(0, 160)); } const w = voicePrefs().when; if (!gone && canSpeak() && words && (w === 'talk' || w === 'all' || (w === 'spoken' && loud))) queue = queue.then(() => gone ? null : speak(words)); down(); return d; };
      const go = fn => { close(); setTimeout(fn, 320); };

      // did it: what happened, with Undo and the obvious next thing
      const did = (r, msg, undo) => {
        const it = item(r.pick), out = r.kind === 'stock' && ['gone', 'use'].includes(r.act) && it && groupQty(it) === 0 && !isPaused(it);
        const d = bot(`<p>${esc(msg)}</p><div class="row wrap talk-acts">${out ? '<button class="chip" data-list>🛒 Put it on the list</button>' : ''}${['pause', 'pace'].includes(r.kind) ? '<button class="chip" data-adj>✏️ Adjust</button>' : ''}${r.kind === 'stock' && r.act === 'add' && r.pick === 'new' ? '<button class="chip" data-see>📍 Show me</button>' : ''}${r.kind === 'stock' && r.pick !== 'new' ? '<button class="chip" data-change>✏️ Not that</button>' : ''}<button class="chip" data-undo>↩️ Undo</button></div>`,
          { plain: msg, move: out ? 'cry' : r.kind === 'need' || r.act === 'add' ? 'pack' : r.kind === 'pause' ? 'bow' : 'nod' });
        const undoIt = say => { const ok = undo(); d.querySelector('.talk-acts').innerHTML = ok ? '<small class="muted">Undone</small>' : '<small class="muted">Someone changed it since, so I left that part alone.</small>'; haptic(); if (lastUndo === undoIt) lastUndo = null; return ok; };
        lastUndo = undoIt;
        $('[data-undo]', d).onclick = undoIt;
        $('[data-list]', d)?.addEventListener('click', e => { e.target.remove(); const m = transact(() => doNeed({ name: FOOD_BY_ID[it.foodId]?.name || it.name, item: it.id, qty: 1 })); did({ kind: 'need' }, m.out, m.undo); });
        $('[data-adj]', d)?.addEventListener('click', () => paceSheet(r.pick));
        $('[data-see]', d)?.addEventListener('click', () => { const n = [...state.items].reverse().find(x => x.name === (matchFood(r.name)?.name || r.name) || x.name === r.name); if (n) go(() => actions.openItem(n.id)); });
        $('[data-change]', d)?.addEventListener('click', () => { if (undoIt()) card({ ...r, sure: false }); });
      };
      const perform = r => { const x = transact(() => run(r)); haptic(15); did(r, x.out, x.undo); };

      // not sure: ask, with everything changeable
      const card = r => {
        if (r.kind === 'stock') {
          const it = item(r.pick), opts = r.cands.map(c => spotFor(c.it));
          if (!opts.length && r.act !== 'add') { const d = bot(`<p>I don’t see ${esc(r.name || 'that')} in the house.</p><div class="row wrap talk-acts">${r.name ? `<button class="chip" data-l>🛒 Put ${esc(r.name)} on the list</button>` : ''}</div>`, { move: 'shrug', face: 'confused' }); $('[data-l]', d)?.addEventListener('click', e => { e.target.remove(); perform({ kind: 'need', name: r.name, qty: 1 }); }); return; }
          const d = bot(`<p>${r.act === 'toss' ? 'Toss this one?' : !r.pick ? `I’m not sure about “${esc(r.name || r.text)}”. Which one?` : r.partial ? `How much of the ${esc(label(it))}?` : 'Which one was it?'}</p>
            <select class="input" data-p>${r.pick ? '' : r.act === 'add' ? '' : '<option value="">Pick one…</option>'}${r.act === 'add' ? `<option value="new" ${r.pick ? '' : 'selected'}>➕ New: ${esc(r.name || 'something')}</option>` : ''}${opts.map(s => `<option value="${attr(s.id)}" ${s.id === r.pick ? 'selected' : ''}>${esc(label(s))} · ${esc(amt(s.qty, s.unit))} · ${esc(crumb(s))}</option>`).join('')}</select>
            ${r.act === 'add' ? `<input class="input" data-nm value="${attr(r.name)}" placeholder="What is it?" style="margin-top:6px" aria-label="Name" ${r.pick ? 'hidden' : ''}>` : ''}
            <div class="row" style="gap:6px;margin-top:6px"><select class="input" data-a style="flex:1">${Object.entries(ACTIONS).map(([k, a]) => `<option value="${k}" ${k === r.act ? 'selected' : ''}>${a.label}</option>`).join('')}</select><input class="input" data-n inputmode="decimal" value="${attr(r.frac ? '' : r.partial ? .25 : r.qty)}" style="width:66px" aria-label="How many" ${['gone', 'open'].includes(r.act) ? 'hidden' : ''}></div>
            <div class="row wrap" data-some style="gap:6px;margin-top:6px"></div>
            <div class="row talk-acts"><button class="btn btn-ghost btn-sm" data-no>Never mind</button><button class="btn btn-brass btn-sm grow" data-ok>Do it</button></div>`, { move: 'think', face: 'thinking', plain: 'Which one was it?' });
          const P = $('[data-p]', d), A = $('[data-a]', d), N = $('[data-n]', d), some = $('[data-some]', d); let frac = r.frac;
          const parts = () => {
            N.hidden = ['gone', 'open'].includes(A.value); const nm = $('[data-nm]', d); if (nm) nm.hidden = P.value !== 'new';
            const x = item(P.value), bulk = x && A.value === 'use' && !['ea', 'can', 'packet'].includes(x.unit);
            some.innerHTML = bulk ? [['A little', .1], ['¼', .25], ['Half', .5], [`1 whole ${x.unit}`, 1]].map(([l, v]) => `<button type="button" class="chip ${Number(N.value) === v ? 'on' : ''}" data-v="${v}">${esc(l)}</button>`).join('') + '<button type="button" class="chip" data-v="all">All of it</button>' : '';
            some.querySelectorAll('[data-v]').forEach(c => c.onclick = () => { if (c.dataset.v === 'all') A.value = 'gone'; else N.value = c.dataset.v; frac = 0; parts(); submit(); });
          };
          const submit = () => {
            const x = { ...r, pick: P.value, act: A.value, frac: 0, partial: false, sure: true, said: true };
            if (x.act === 'add' && x.pick === 'new') x.name = $('[data-nm]', d)?.value.trim() || r.name;
            if (!x.pick) return toast('Pick which one first', { icon: '👆' });
            if (x.pick === 'new' && (x.act !== 'add' || !x.name)) return toast(x.name ? 'It isn’t in the house yet, so it can only be added' : 'What is it?', { icon: '💬' });
            const typed = N.value.trim(); x.qty = typed ? parseQty(typed) : 1; if (!typed && frac) x.frac = frac;
            if (!['gone', 'open'].includes(x.act) && !(x.qty > 0)) return toast('How many?', { icon: '🔢' });
            const L = x.pick !== 'new' && locked(item(x.pick)); if (L) return toast(L, { icon: '🔒' });
            d.remove(); perform(x);
          };
          P.onchange = parts; A.onchange = parts; N.oninput = () => { frac = 0; }; parts();
          $('[data-ok]', d).onclick = submit; $('[data-no]', d).onclick = () => { d.innerHTML = '<p class="muted">OK, left it alone.</p>'; };
          return;
        }
        // hold / pace / resume for something I couldn't place
        const opts = r.cands.map(c => spotFor(c.it));
        if (!opts.length) return bot('<p>I’m not sure which food you mean. Say it the way it’s written on your shelf.</p>', { move: 'shrug', face: 'confused' });
        const d = bot(`<p>Which one do you mean?</p><div class="row wrap talk-acts">${opts.map((s, i) => `<button class="chip" data-o="${i}">${s.emoji} ${esc(label(s))}</button>`).join('')}</div>`, { move: 'think' });
        d.querySelectorAll('[data-o]').forEach(x => x.onclick = () => { d.remove(); perform({ ...r, pick: opts[Number(x.dataset.o)].id }); });
      };

      // ---------- answers ----------
      const recipeCards = (rows, head, retry) => {
        if (!rows.length) { const d = bot(`<p>${esc(head.none)}</p><div class="row wrap talk-acts">${retry?.length ? '<button class="chip" data-web>🌐 Look online</button>' : ''}<button class="chip" data-all>📖 Open recipes</button></div>`, { move: 'shrug' }); $('[data-all]', d).onclick = () => go(() => actions.go('recipes')); $('[data-web]', d)?.addEventListener('click', e => online(retry, e.target)); return; }
        const d = bot(`<p>${esc(head.some)}</p>${rows.map(({ r, m }, i) => `<div class="talk-rec"><button class="irow" data-r="${i}"><span class="em">${r.emoji || '🍽️'}</span><span class="t"><b>${esc(r.title)}</b><small>${m ? (m.missing.length ? `Have ${m.have} of ${m.total} · need ${esc(m.missing.slice(0, 4).map(x => (x.food?.name || x.ing.name).toLowerCase()).join(', '))}${m.missing.length > 4 ? '…' : ''}` : `You have everything${r.time ? ` · ${r.time} min` : ''}`) : 'From the web'}</small></span></button>${m?.missing.length ? `<button class="chip" data-miss="${i}" aria-label="Add what’s missing to the list">🛒 ${m.missing.length}</button>` : ''}</div>`).join('')}<div class="row wrap talk-acts">${retry?.length ? '<button class="chip" data-web>🌐 More online</button>' : ''}</div>`, { plain: head.some, move: 'celebrate', face: 'hungry' });
        d.querySelectorAll('[data-r]').forEach(x => x.onclick = () => actions.openRecipe(rows[Number(x.dataset.r)].r.id));
        d.querySelectorAll('[data-miss]').forEach(x => x.onclick = () => { const { r, m } = rows[Number(x.dataset.miss)]; x.remove(); const u = transact(() => { for (const k of m.missing) addToList({ name: k.food?.name || k.ing.name, foodId: k.food?.id, qty: k.short || k.need, unit: k.ing.unit, reason: r.title }); }); did({ kind: 'need' }, `Put ${plural(m.missing.length, 'thing')} for ${r.title} on the list.`, u.undo); });
        $('[data-web]', d)?.addEventListener('click', e => online(retry, e.target));
      };
      const online = async (foods, btn) => {
        btn.disabled = true; btn.textContent = 'Looking…';
        try {
          const { mealsFromKitchen } = await import('../services/mealdb.js');
          const list = await mealsFromKitchen(foods.map(f => matchFood(f) || { id: f, name: f }), { limit: 6 });
          btn.remove();
          if (!list.length) return bot('<p>Nothing online for that.</p>', { move: 'shrug' });
          const rows = list.map(r => ({ r, m: recipeMatch(r) })).sort((a, c) => c.m.pct - a.m.pct);
          (await import('../views/recipes.js')).keepOnline(list);
          const d = bot(`<p>From TheMealDB:</p>${rows.map(({ r, m }, i) => `<button class="irow" data-r="${i}" style="width:100%;text-align:left"><span class="em">${r.emoji || '🍽️'}</span><span class="t"><b>${esc(r.title)}</b><small>Have ${m.have} of ${m.total}</small></span></button>`).join('')}`, { plain: 'I found some online!', move: 'celebrate' });
          d.querySelectorAll('[data-r]').forEach(x => x.onclick = () => actions.openRecipe(rows[Number(x.dataset.r)].r.id));
        } catch { btn.disabled = false; btn.textContent = '🌐 Look online'; toast('Couldn’t reach the recipe site', { icon: '📡' }); }
      };
      const found = what => { const c = rank(wordsOf(what)).filter(x => x.all); const best = c.filter(x => x.same); return (best.length ? best : c).map(x => x.it); };
      const none = what => bot(`<p>I don’t see ${esc(wordsOf(what).join(' ') || 'that')} in the house.</p>`, { move: 'shrug', face: 'confused' });
      const rowsOf = (list, small, n = 6) => list.slice(0, n).map(it => `<button class="irow" data-it="${attr(it.id)}" style="width:100%;text-align:left"><span class="em">${it.emoji}</span><span class="t"><b>${esc(label(it))}</b><small style="white-space:normal">${esc(small(it))}</small></span></button>`).join('');
      const items = (d, fn = id => actions.openItem(id)) => d.querySelectorAll('[data-it]').forEach(x => x.onclick = () => fn(x.dataset.it));

      // ---------- meal plans ----------
      const dayName = d => d === today() ? 'today' : d === addDays(today(), 1) ? 'tomorrow' : fmtDate(d);
      const planRow = e => { const rs = (e.recipeIds || []).map(recipeById).filter(Boolean), miss = missingFor([e]).length; return `<div class="talk-rec"><button class="irow" data-ev="${attr(e.id)}"><span class="em">${e.emoji || '🍽️'}</span><span class="t"><b>${esc(e.title)}</b><small>${esc(fmtDate(e.date))} · ${esc(e.slot || '')}${rs.length ? miss ? ` · need ${miss}` : ' · have everything' : ''}</small></span></button>${rs.length ? `<button class="chip" data-ck="${attr(rs[0].id)}" aria-label="Cook it">👩‍🍳</button>` : ''}</div>`; };
      const planBits = d => { d.querySelectorAll('[data-ev]').forEach(x => x.onclick = () => actions.openEvent(x.dataset.ev)); d.querySelectorAll('[data-ck]').forEach(x => x.onclick = () => cookIt(recipeById(x.dataset.ck))); };
      const cookIt = r => go(() => import('./cook.js').then(m => m.cookMode(r)));
      const findMeal = r => { const all = mealsBetween(r.fromDate || r.date || today(), r.fromDate || r.date || addDays(today(), 30), r.slot || undefined), w = wordsOf(r.what || ''); const hit = w.length ? all.filter(e => w.every(x => e.title.toLowerCase().includes(x))) : all; return hit.length ? hit : w.length && (r.date || r.fromDate) ? all : []; };
      const planDid = (msg, undo, ev, extra = '') => { const d = bot(`<p>${esc(msg)}</p>${ev ? planRow(ev) : ''}<div class="row wrap talk-acts">${extra}<button class="chip" data-undo>↩️ Undo</button></div>`, { plain: msg, move: 'celebrate', face: 'happy' }); planBits(d); const u = () => { const ok = undo(); d.querySelector('.talk-acts').innerHTML = `<small class="muted">${ok ? 'Undone' : 'Changed since, so part was left alone'}</small>`; d.querySelector('.talk-rec')?.remove(); haptic(); return ok; }; lastUndo = u; $('[data-undo]', d).onclick = u; return d; };
      const shopBtn = (d, evs) => $('[data-shop]', d)?.addEventListener('click', e => { e.target.remove(); const x = transact(() => shopFor(evs)); did({ kind: 'need' }, x.out ? `Put ${plural(x.out, 'thing')} on the list for ${evs.length > 1 ? 'the plan' : evs[0].title}.` : 'Everything for it is already on the list.', x.undo); });
      const answer = {
        plan: r => {
          const recipe = recipeNamed(r.what), x = transact(() => planMeal({ date: r.date, slot: r.slot, recipe, title: nice(r.what) })), ev = x.out, miss = missingFor([ev]).length;
          const d = planDid(`${ev.title} is planned for ${dayName(r.date)}, ${r.slot.toLowerCase()}.${recipe ? miss ? ` You need ${plural(miss, 'thing')}.` : ' You have everything.' : ''}`, x.undo, ev, `${miss ? `<button class="chip" data-shop>🛒 Add ${miss} to the list</button>` : ''}${recipe ? '' : '<button class="chip" data-find>🔎 Find a recipe</button>'}`);
          shopBtn(d, [ev]); $('[data-find]', d)?.addEventListener('click', () => answer.findweb({ what: r.what, site: '' }));
        },
        planweek: r => {
          const list = suggestDays(r); if (!list.length) { const d = bot(`<p>${r.days === 1 ? `${cap(dayName(r.from))} already has ${r.slot.toLowerCase()} planned.` : `Every ${r.slot.toLowerCase()} is already planned.`}</p><div class="row talk-acts"><button class="chip" data-2w>📋 See the plan</button></div>`); $('[data-2w]', d).onclick = twoWeeks; return; }
          const alts = suggestDays({ ...r, days: 60 }).map(x => x.r); let extra = list.length;
          const d = bot(`<p>How about this?</p><div data-l></div><div class="row wrap talk-acts"><button class="chip" data-ok>✅ Plan ${list.length > 1 ? `these ${list.length}` : 'it'}</button><button class="chip" data-2w>📋 Two-week planner</button></div>`, { plain: list.length > 4 ? `Here are ${list.length} ${r.slot.toLowerCase()}s.` : list.map(x => `${dayName(x.date)}, ${x.r.title}`).join('. '), move: 'think' });
          const draw = () => { $('[data-l]', d).innerHTML = list.map((x, i) => x.r ? `<div class="talk-rec"><button class="irow" data-r="${i}"><span class="em">${x.r.emoji || '🍽️'}</span><span class="t"><b>${esc(x.r.title)}</b><small>${esc(fmtDate(x.date))} · ${x.m.missing.length ? 'need ' + x.m.missing.length : 'have everything'}</small></span></button><button class="chip" data-sw="${i}" aria-label="Pick another">🔀</button><button class="chip" data-no="${i}" aria-label="Leave this day open">✕</button></div>` : '').join(''); d.querySelectorAll('[data-r]').forEach(b2 => b2.onclick = () => actions.openRecipe(list[b2.dataset.r].r.id)); d.querySelectorAll('[data-sw]').forEach(b2 => b2.onclick = () => { const n = alts[extra++ % alts.length]; if (n) { list[b2.dataset.sw].r = n; list[b2.dataset.sw].m = recipeMatch(n); } haptic(); draw(); }); d.querySelectorAll('[data-no]').forEach(b2 => b2.onclick = () => { list[b2.dataset.no].r = null; draw(); }); };
          draw(); $('[data-2w]', d).onclick = twoWeeks;
          $('[data-ok]', d).onclick = () => { const pick = list.filter(x => x.r); if (!pick.length) return; d.remove(); const x = transact(() => pick.map(y => planMeal({ date: y.date, slot: y.slot, recipe: y.r }))), miss = missingFor(x.out).length; const n = planDid(`Planned ${plural(pick.length, r.slot.toLowerCase())}.${miss ? ` You need ${plural(miss, 'thing')} for ${pick.length > 1 ? 'them' : 'it'}.` : ' You have everything.'}`, x.undo, null, miss ? `<button class="chip" data-shop>🛒 Add what’s missing</button>` : ''); shopBtn(n, x.out); };
        },
        planq: r => {
          const list = mealsBetween(r.from, addDays(r.from, r.days - 1), r.slot || undefined), one = r.days === 1;
          if (!list.length) { const d = bot(`<p>Nothing’s planned ${one ? dayName(r.from) : 'yet'}${r.slot ? ` for ${r.slot.toLowerCase()}` : ''}.</p><div class="row wrap talk-acts"><button class="chip" data-go>✨ Suggest ${one ? 'something' : 'a plan'}</button></div>`, { move: 'shrug' }); $('[data-go]', d).onclick = e => { e.target.remove(); answer.planweek({ ...r, slot: r.slot || 'Dinner' }); }; return; }
          const d = bot(`<p>${one ? `${cap(dayName(r.from))}:` : 'Here’s the plan:'}</p>${list.map(planRow).join('')}<div class="row wrap talk-acts">${missingFor(list).length ? '<button class="chip" data-shop>🛒 Shop for it</button>' : ''}<button class="chip" data-2w>📋 Two weeks</button></div>`, { plain: list.slice(0, 5).map(e => `${one ? e.slot : dayName(e.date)}: ${e.title}`).join('. '), move: 'point' });
          planBits(d); shopBtn(d, list); $('[data-2w]', d).onclick = twoWeeks;
        },
        planshop: r => { const l = mealsBetween(r.from, addDays(r.from, r.days - 1)), x = transact(() => shopFor(l)); if (!l.length) return bot('<p>Nothing’s planned for then.</p>', { move: 'shrug' }); if (!x.out) return bot('<p>You have everything, or it’s already on the list.</p>', { move: 'celebrate' }); did({ kind: 'need' }, `Put ${plural(x.out, 'thing')} on the list for ${plural(l.length, 'planned meal')}.`, x.undo); },
        planmove: r => { const l = findMeal({ what: r.what, slot: r.slot, fromDate: r.fromDate }); if (!l.length) return bot(`<p>I don’t see ${r.what ? esc(nice(r.what)) : 'that'} in the plan.</p>`, { move: 'shrug' }); const e = l[0], x = transact(() => moveMeal(e.id, r.date)); planDid(`Moved ${e.title} to ${dayName(r.date)}.`, x.undo, state.events.find(y => y.id === e.id)); },
        planswap: r => { const e = findMeal({ date: r.date, slot: r.slot })[0]; if (!e) return answer.planweek({ from: r.date, days: 1, slot: r.slot || 'Dinner' }); const n = r.what && recipeNamed(r.what), x = transact(() => n ? (saveEvent({ ...e, title: n.title, emoji: n.emoji, recipeIds: [n.id] }), { r: n }) : r.what ? (saveEvent({ ...e, title: nice(r.what), recipeIds: [] }), { r: { title: nice(r.what) } }) : swapMeal(e.id)); if (!x.out) return bot('<p>I’m out of ideas for that one.</p>', { move: 'shrug' }); planDid(`Swapped ${e.title} for ${x.out.r.title}.`, x.undo, state.events.find(y => y.id === e.id)); },
        plandrop: r => { const l = findMeal(r); if (!l.length) return bot('<p>I don’t see that in the plan.</p>', { move: 'shrug' }); if (l.length > 1 && !r.date) { const d = bot(`<p>Which one?</p>${l.slice(0, 6).map((e, i) => `<button class="irow" data-i="${i}" style="width:100%;text-align:left"><span class="em">${e.emoji}</span><span class="t"><b>${esc(e.title)}</b><small>${esc(fmtDate(e.date))}</small></span></button>`).join('')}`); d.querySelectorAll('[data-i]').forEach(b2 => b2.onclick = () => { d.remove(); const e = l[b2.dataset.i], x = transact(() => removeEvent(e.id)); planDid(`Took ${e.title} off the plan.`, x.undo); }); return; } const x = transact(() => l.forEach(e => removeEvent(e.id))); planDid(`Took ${l.map(e => e.title).join(' and ')} off the plan.`, x.undo); },
        cook: async r => {
          const C = await import('./cook.js'), s = C.cookingNow();
          const x = r.what ? recipeNamed(r.what) : (r.resume && s ? recipeById(s.id) : null) || C.tonight() || (s && recipeById(s.id));
          if (x?.steps?.length) { bot(`<p>Let’s cook ${esc(x.title)}!</p>`, { move: 'celebrate', face: 'joy' }); return setTimeout(() => cookIt(x), 700); }
          if (r.what) return answer.findweb({ what: r.what, site: '', none: true });
          const rows = recipeIdeas({}, 5); recipeCards(rows, { some: 'Nothing’s planned for today. Pick one:', none: 'Pick a recipe first.' });
        },
        findweb: r => {
          const what = wordsOf(r.what).join(' ') || r.what, key = String(r.site || '').toLowerCase(), q = encodeURIComponent(what), hit = key && SITES.find(x => x[0].toLowerCase().replace(/\s/g, '').startsWith(key.slice(0, 6)));
          const sites = hit ? [hit] : /web|internet|online|google/.test(key) ? SITES.slice(-1) : SITES;
          const d = bot(`<p>${r.none ? `I don’t have ${esc(nice(r.what))} in the book. ` : ''}Where should I look${what ? ` for ${esc(what)}` : ''}?</p><div class="row wrap talk-acts">${(sites.length === 1 ? sites : SITES).map(([n, em, home, mk]) => `<button class="chip" data-s="${attr(what ? mk(q) : home)}">${em} ${esc(n)}</button>`).join('')}</div>`, { move: 'think' });
          d.querySelectorAll('[data-s]').forEach(x => x.onclick = () => import('../views/recipes.js').then(m => m.fromWeb(x.dataset.s)));
          if (hit && canBrowse()) import('../views/recipes.js').then(m => m.fromWeb(what ? hit[3](q) : hit[2]));
        },
        note: r => { const m = r.to && (state.members || []).find(x => x.name.toLowerCase() === r.to); go(() => import('./note.js').then(n => n.noteSheet({ text: r.msg, to: m?.id || '' }))); },
        hello: () => bot(`<p>${pickOne(['Hi! What happened in the kitchen?', 'Hey! Tell me what you ate, or ask me anything.', 'Hello! What do you need?'])}</p>`, { move: 'bigwave' }),
        thanks: () => bot(`<p>${pickOne(['Any time!', 'That’s what I’m here for.', 'Happy to help!'])}</p>`, { move: 'bow', face: 'happy' }),
        undo: () => { const e = undoList()[0] && undoLast(); if (e) { lastUndo = null; bot(`<p>Undid: ${esc(e.label)}.</p>`); } else if (lastUndo) { const ok = lastUndo(); bot(`<p>${ok ? 'Took that back.' : 'Part of it had been changed since, so I left that alone.'}</p>`); } else bot('<p>There’s nothing to undo.</p>', { move: 'shrug' }); },
        clyde: () => { const d = bot('<p>Good boy, Clyde! I go by his cups a day, so there’s nothing to take off.</p><div class="row talk-acts"><button class="chip" data-c>🐕 His page</button></div>', { move: 'love' }); $('[data-c]', d).onclick = () => import('./pets.js').then(m => m.petSheet()); },
        unlist: r => {
          const w = wordsOf(r.what), f = matchFood(w.join(' ')), hit = state.shopping.filter(e => !e.done && ((f && e.foodId === f.id) || (w.length && w.every(x => e.name.toLowerCase().includes(x)))));
          if (!hit.length) return bot(`<p>${esc(nice(r.what))} isn’t on the list.</p>`, { move: 'shrug' });
          const x = transact(() => update(s => { s.shopping = s.shopping.filter(e => !hit.some(h => h.id === e.id)); }, 'list-del')); did({ kind: 'need' }, `Took ${hit.map(h => h.name).join(' and ')} off the list.`, x.undo);
        },
        recipes: r => {
          const tn = r.type === 'dinner' && !r.foods.length && !r.more && mealsBetween(today(), today(), 'Dinner'); if (tn?.length) return answer.planq({ from: today(), days: 1, slot: 'Dinner' });
          if (r.foods.length) { const rows = recipeIdeas(r); return recipeCards(rows, { some: `With ${r.foods.map(nice).join(' and ').toLowerCase()}:`, none: `I don’t have a recipe with ${r.foods.map(nice).join(' and ').toLowerCase()} in the book.` }, r.foods.map(nice)); }
          const rows = recipeIdeas(r), ready = rows.filter(x => !x.m.missing.length).length;
          recipeCards(rows, { some: r.expiring ? 'These use up what’s going soon:' : ready === rows.length ? 'You have everything for these:' : ready ? `You can make ${ready === 1 ? 'the first one' : `the first ${ready}`} right now:` : 'You’re closest to these:', none: r.expiring ? 'Nothing in the book uses what’s going soon.' : 'I couldn’t find one that fits.' });
        },
        canmake: r => {
          const x = recipeNamed(r.what); if (!x) return answer.recipes({ foods: [r.what] });
          const m = recipeMatch(x);
          recipeCards([{ r: x, m }], { some: !m.missing.length ? `Yes! You have everything for ${x.title}.` : `Almost: ${x.title} needs ${plural(m.missing.length, 'more thing')}.` });
        },
        cooked: r => { const d = bot(`<p>Yum, ${esc(r.recipe.title)}! Open it and tap “I cooked this”, and I’ll take the ingredients off.</p><div class="row talk-acts"><button class="chip" data-o>📖 ${esc(r.recipe.title)}</button></div>`, { move: 'love', face: 'hungry' }); $('[data-o]', d).onclick = () => actions.openRecipe(r.recipe.id); },
        expiring: () => {
          const every = expiringItems(), l = every.filter(i => itemStatus(i).key !== 'expired'), past = every.length - l.length;
          if (!l.length) { const d = bot(`<p>Nothing’s going bad in the next few days. 🎉${past ? ` ${plural(past, 'thing')} ${past === 1 ? 'is' : 'are'} already past the date, though.` : ''}</p>${past ? '<div class="row talk-acts"><button class="chip" data-all>See them</button></div>' : ''}`, { move: 'celebrate' }); $('[data-all]', d)?.addEventListener('click', () => go(() => actions.go('stock', { status: 'expiring' }))); return; }
          const d = bot(`<p>${plural(l.length, 'thing')} to use first${past ? ` (and ${past} already past the date)` : ''}:</p>${rowsOf(l, it => `${itemStatus(it).label} · ${crumb(it)}`)}<div class="row wrap talk-acts"><button class="chip" data-rec>🍳 Recipes that use them</button>${l.length > 6 || past ? '<button class="chip" data-all>See all</button>' : ''}</div>`, { move: 'worried' });
          items(d); $('[data-rec]', d).onclick = () => answer.recipes({ foods: [], expiring: true }); $('[data-all]', d)?.addEventListener('click', () => go(() => actions.go('stock', { status: 'expiring' })));
        },
        recommend: () => {
          const s = suggestions().filter(x => x.group !== 'check'), checks = suggestions().filter(x => x.group === 'check'), holds = held();
          const top = s.slice(0, 6), ex = expiringItems().filter(i => itemStatus(i).key !== 'expired'), rec = recipeIdeas({ expiring: ex.length > 0 }, 1)[0];
          const d = bot(`<p>${top.length ? 'Here’s what I’d get:' : 'You’re well stocked. Nothing to buy right now.'}</p>${top.map((x, i) => `<div class="talk-rec"><span class="irow"><span class="em">${x.emoji}</span><span class="t"><b>${esc(x.name)}</b><small style="white-space:normal">${x.icon} ${esc(x.reason)}</small></span></span><button class="chip" data-b="${i}" aria-label="Add to list">🛒</button><button class="chip" data-h="${i}" aria-label="Not this week">⏸️</button></div>`).join('')}
            ${checks.length ? `<p class="small muted">Worth a look: ${esc(checks.slice(0, 4).map(x => x.name).join(', '))}</p>` : ''}${rec ? `<p>And I’d cook <button class="link" data-r>${esc(rec.r.title)}</button>${rec.exp ? ', it uses something going soon' : rec.m.missing.length ? '' : ', you have everything'}.</p>` : ''}${holds.length ? `<p class="small muted">On hold: ${esc(holds.map(h => FOOD_BY_ID[h.foodId]?.name || h.name).join(', '))}</p>` : ''}${s.length ? `<div class="row wrap talk-acts"><button class="chip" data-all>🛒 Add ${top.length > 1 ? 'all ' + top.length : 'it'}</button><button class="chip" data-more>See the list</button></div>` : ''}`, { plain: 'Here’s what I’d get.', move: 'think' });
          const addOnes = list => { const x = transact(() => list.forEach(s2 => addToList({ ...s2 }))); did({ kind: 'need' }, `${list.map(z => z.name).join(', ')} ${list.length > 1 ? 'are' : 'is'} on the list.`, x.undo); };
          d.querySelectorAll('[data-b]').forEach(x => x.onclick = () => { x.closest('.talk-rec').remove(); addOnes([top[Number(x.dataset.b)]]); });
          d.querySelectorAll('[data-h]').forEach(x => x.onclick = () => { const s2 = top[Number(x.dataset.h)], it = state.items.find(i => (s2.foodId ? i.foodId === s2.foodId : i.name === s2.name)); x.closest('.talk-rec').remove(); if (it) perform({ kind: 'pause', pick: it.id, when: { from: today(), to: addDays(today(), 6) }, why: 'Not this week' }); });
          $('[data-all]', d)?.addEventListener('click', e => { e.target.remove(); addOnes(top); }); $('[data-more]', d)?.addEventListener('click', () => go(() => actions.go('list'))); $('[data-r]', d)?.addEventListener('click', () => actions.openRecipe(rec.r.id));
        },
        holds: () => { const h = held(); const d = bot(h.length ? `<p>On hold:</p>${rowsOf(h, it => untilText(it))}` : '<p>Nothing is on hold.</p>'); items(d, id => paceSheet(id)); },
        have: r => {
          const l = found(r.what).filter(i => groupQty(i) > 0); if (!l.length) { const nm = nice(r.what), d = bot(`<p>No, I don’t see any ${esc(nm.toLowerCase())}.</p><div class="row talk-acts"><button class="chip" data-l>🛒 Put it on the list</button></div>`, { move: 'shrug' }); $('[data-l]', d).onclick = e => { e.target.remove(); perform({ kind: 'need', name: nm, qty: 1 }); }; return; }
          const d = bot(`<p>${l.length === 1 ? `You have ${esc(amt(groupQty(l[0]), l[0].unit))}.` : `You have ${plural(l.length, 'kind')}:`}</p>${rowsOf(l, it => `${amt(groupQty(it), it.unit)} · ${crumb(spotFor(it))}${usageInfo(it).runsOut != null ? ` · about ${plural(usageInfo(it).runsOut, 'day')} left` : ''}`)}`); items(d);
        },
        where: r => { const l = found(r.what); if (!l.length) return none(r.what); const it = spotFor(l[0]); const d = bot(`<p>${esc(label(it))} is in <b>${esc(crumb(it))}</b>.${groupOf(it).length > 1 ? ` There’s more in ${esc(groupOf(it).filter(x => x.id !== it.id && Number(x.qty) > 0).map(crumb).join(' and '))}.` : ''}</p>${l.length > 1 ? rowsOf(l.slice(1), x => crumb(x), 3) : ''}<div class="row talk-acts"><button class="chip" data-s>📍 Show me</button></div>`, { move: 'point' }); items(d); $('[data-s]', d).onclick = () => go(() => actions.revealItem(it.id)); },
        usageall: () => { bot('<p>Here’s how everything’s going.</p>'); usageSheet(); },
        usage: r => {
          const l = found(r.what); if (!l.length) return none(r.what);
          const it = l.find(x => groupQty(x) > 0) || l[0], u = usageInfo(it), nm = label(it), bits = [];
          if (u.here != null) bits.push(u.here === 0 ? 'came into the house today' : `has been in the house ${plural(u.here, 'day')} (since ${fmtDate(u.since)})`);
          const lines = [`${nm} ${bits[0] || 'isn’t here right now'}.`, u.lastsEach ? `One lasts you about ${plural(u.lastsEach, 'day')}${u.override ? ' (you told me)' : ''}.` : 'I haven’t seen enough use yet to know how long one lasts.', u.stays != null ? `They usually stay ${plural(u.stays, 'day')} before they’re gone.` : '', u.used30 ? `You used ${amt(u.used30, it.unit)} in the last 30 days.` : '', u.buyEvery ? `You buy it about every ${plural(u.buyEvery, 'day')}.` : '', u.paused ? `It’s on hold ${untilText(it)}.` : u.runsOut != null ? (u.runsOut === 0 ? 'It should be about gone.' : `What you have lasts about ${plural(u.runsOut, 'day')} more.`) : ''].filter(Boolean);
          const d = bot(`<p>${lines.map(esc).join(' ')}</p>${l.length > 1 ? rowsOf(l.filter(x => x !== it), x => paceLine(x) || crumb(x), 4) : ''}<div class="row wrap talk-acts"><button class="chip" data-e>✏️ Adjust</button>${u.paused ? '<button class="chip" data-re>▶️ Start again</button>' : '<button class="chip" data-sk>⏸️ Skip this week</button>'}</div>`, { move: 'think' });
          items(d, id => paceSheet(id)); $('[data-e]', d).onclick = () => paceSheet(it.id);
          $('[data-sk]', d)?.addEventListener('click', e => { e.target.remove(); perform({ kind: 'pause', pick: it.id, when: { from: today(), to: addDays(today(), 6) }, why: 'Skipping it' }); }); $('[data-re]', d)?.addEventListener('click', e => { e.target.remove(); perform({ kind: 'resume', pick: it.id }); });
        },
        unknown: async r => {
          if (brainOn() && !(r.cands?.[0]?.all && r.words?.length < 4)) {
            const wait = bot('<p class="muted">Let me think…</p>', { move: 'think', face: 'thinking', plain: ' ' });
            try {
              const a = await think(r.text); wait.remove(); if (gone) return;
              if (a.does.length || a.say) { const d = bot(`${a.say ? `<p>${esc(a.say)}</p>` : '<p>Is this what you mean?</p>'}<div class="row wrap talk-acts">${a.does.map((x, i) => `<button class="chip" data-do="${i}">✅ ${esc(x)}</button>`).join('')}${a.does.length > 1 ? '<button class="chip" data-doall>Do all</button>' : ''}</div>`, { plain: a.say || 'Is this what you mean?' }); d.querySelectorAll('[data-do]').forEach(x => x.onclick = () => { x.remove(); obey(a.does[x.dataset.do]); }); $('[data-doall]', d)?.addEventListener('click', async () => { d.querySelector('.talk-acts').remove(); for (const x of a.does) await obey(x); }); return; }
            } catch { wait.remove(); }
          }
          const help = await tote()?.askHelp?.(r.text) || [];
          if (r.cands?.[0]?.all && r.words?.length && !/^how\b/.test(r.text)) { const it = spotFor(r.cands[0].it); const d = bot(`<p>${esc(label(it))}: what about it?</p><div class="row wrap talk-acts"><button class="chip" data-k="use">Used some</button><button class="chip" data-k="gone">Used it up</button><button class="chip" data-k="need">Need more</button><button class="chip" data-k="add">Bought some</button><button class="chip" data-k="usage">How’s it going?</button><button class="chip" data-k="recipes">Recipes</button></div>`, { move: 'think' }); d.querySelectorAll('[data-k]').forEach(x => x.onclick = () => { const k = x.dataset.k; d.querySelector('.talk-acts').remove(); if (k === 'usage' || k === 'recipes') return answer[k](k === 'usage' ? { what: r.text } : { foods: [r.text] }); const s = { kind: 'stock', act: k, qty: 1, text: r.text, cands: r.cands, pick: it.id, name: it.name, sure: false, partial: k === 'use' }; k === 'need' ? perform({ kind: 'need', name: it.name, item: it.id, qty: 1 }) : k === 'gone' && r.sure ? perform({ ...s, sure: true }) : card(s); }); return; }
          if (help.length) { const d = bot(`<p>This might help:</p>${help.slice(0, 3).map((e, i) => `<button class="irow" data-hp="${i}" style="width:100%;text-align:left"><span class="t"><b>${esc(e.title)}</b><small style="white-space:normal">${esc(e.body.slice(0, 110))}${e.body.length > 110 ? '…' : ''}</small></span></button>`).join('')}`, { move: 'think' }); d.querySelectorAll('[data-hp]').forEach(x => x.onclick = () => go(() => tote()?.answerHelp(help[Number(x.dataset.hp)]))); return; }
          bot(`<p>I didn’t get “${esc(r.text)}”. Try it like “ate 2 eggs”, “need bread”, “bought milk”, “not drinking coffee this week” or “what can I make with rice?”</p>`, { move: 'shrug', face: 'confused' });
        },
      };
      const cap = s => s.charAt(0).toUpperCase() + s.slice(1), twoWeeks = () => import('../views/plan.js').then(m => m.twoWeeks());
      const nice = s => { const w = wordsOf(s).join(' '); return matchFood(w)?.name || w.replace(/\b\w/g, c => c.toUpperCase()); };
      const held = () => state.items.filter(i => isLead(i) && isPaused(i)).filter((i, n, a) => a.findIndex(x => paceKey(x) === paceKey(i)) === n);

      const hear = async s => {
        s = String(s).trim().slice(0, 400); if (!s) return;
        stopSpeaking(); queue = Promise.resolve();
        me(s); down();
        return obey(s, true);
      };
      const obey = async (s, first) => {
        let steps = []; try { steps = understand(s); } catch (e) { console.warn('talk', e); }
        if (!steps.length) steps = [{ kind: 'unknown', text: s }];
        for (const r of steps) {
          if (!first && r.kind === 'unknown') { bot(`<p>I couldn’t do “${esc(s)}”.</p>`, { move: 'shrug' }); continue; }
          if (r.kind === 'stock' && r.act === 'add' && !r.pick && r.name && !r.cands.some(c => c.all)) { r.pick = 'new'; r.sure = true; }
          if (answer[r.kind]) await answer[r.kind](r);
          else if (ready(r)) perform(r);
          else if (r.pick && r.pick !== 'new' && item(r.pick) && locked(item(r.pick))) bot(`<p>🔒 ${esc(label(item(r.pick)))}: ${esc(locked(item(r.pick)))}</p>`, { move: 'shrug' });
          else card(r);
        }
      };
      $('[data-form]', b).addEventListener('submit', e => { e.preventDefault(); loud = false; const v = inp.value; inp.value = ''; hear(v); });
      // photos: what it is from the barcode and label, where it goes from what you typed or where it already lives
      $('[data-snapin]', b).addEventListener('change', async e => {
        const files = [...e.target.files].slice(0, 4); e.target.value = ''; if (!files.length) return;
        const said = inp.value.trim(); inp.value = '';
        me(`📷 ${files.length > 1 ? files.length + ' photos' : 'A photo'}${said ? ': ' + said : ''}`); down();
        const wait = bot('<p>Taking a look…</p>', { move: 'think', face: 'curious' }), say = t => { const p = wait.querySelector('p'); if (p) p.textContent = t; };
        let seen; try { seen = await (await import('../services/vision.js')).identify(files, say); } catch (err) { wait.remove(); return bot(`<p>I couldn’t read that photo (${esc(err.message || 'unknown')}).</p>`, { move: 'shrug' }); }
        wait.remove();
        // a receipt: hand it to the receipt reader, which goes through it line by line
        const { parseReceipt } = await import('../services/ocr.js'), rc = !seen.product && seen.text ? parseReceipt(seen.text) : null;
        if (rc && rc.items.length >= 3) { bot(`<p>That’s a receipt with ${rc.items.length} things on it. Let’s go through them.</p>`, { move: 'pack' }); return go(() => import('./receipt.js').then(m => m.receiptFlow({ text: seen.text }))); }
        const m = transact(() => fromPhoto(seen, said));
        if (!m.out) return bot(`<p>I couldn’t tell what that is. Try a photo of the barcode, or the front with the name showing.</p>`, { move: 'shrug' });
        did({ kind: 'stock', act: 'add', pick: m.out.id }, m.out.msg, m.undo);
      });
      b.querySelectorAll('[data-eg] .chip').forEach(c => c.onclick = () => c.dataset.usage != null ? usageSheet() : hear(c.textContent));
      $('[data-mic]', b)?.addEventListener('click', async e => { const m = e.currentTarget; m.classList.add('on'); tote()?.react('think', 'curious'); const s = await listen({ onPartial: p => { inp.value = p; } }); m.classList.remove('on'); inp.value = ''; if (s && !gone) { loud = true; await hear(s); } });
      if (text) setTimeout(() => hear(text), 350); else setTimeout(() => inp.focus({ preventScroll: true }), 420);
      off = () => removeEventListener('resize', stand);
    },
    onClose: () => { gone = true; stopSpeaking(); off?.(); tote()?.mute?.(false); tote()?.back?.(); },
  });
}

// The same thing without the conversation: do what was said if it's clear, and say what was done. Used while cooking.
export async function tellTote(text) {
  let steps = []; try { steps = understand(text); } catch { }
  const doable = steps.filter(r => ['stock', 'need', 'pause', 'pace', 'resume'].includes(r.kind));
  if (!doable.length) return { ask: '' };
  const said = []; let ask = '';
  for (const r of doable) { if (r.kind === 'stock' && r.act === 'add' && !r.pick && r.name && !r.cands.some(c => c.all)) { r.pick = 'new'; r.sure = true; } if (ready(r)) said.push(run(r)); else ask = r.partial ? `How much of the ${item(r.pick) ? label(item(r.pick)) : 'that'}? You can say, used half of it.` : 'I’m not sure which one. Tell me again after cooking, or be more exact.'; }
  return { said: said.join(' '), ask };
}
