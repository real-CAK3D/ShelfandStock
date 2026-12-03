// Talking to Tote: you say what happened (or ask), and it's done in the app. He does the clear ones right away, with
// Undo on each; anything he isn't sure of he asks about first. Nothing leaves the phone to work out what you meant.

import { state, update, who, adjustQty, restockItem, addItem, addToList, groupOf, groupQty, transact, usageInfo, isPaused, addPause, endPause, setPace, stillGood, suggestions, recipeMatch, itemStatus, shelfLifeDays, storageKind, fmtQty, fmtDate, parseQty, today, addDays, paceKey, isLead } from '../store.js';
import { FOOD_BY_ID, matchFood } from '../data/foods.js';
import { openSheet, esc, attr, toast, haptic, $ } from './dom.js';
import { actions } from '../router.js';
import { understand, rank, spotFor, wordsOf, recipeIdeas, recipeNamed, expiringItems, ACTIONS } from './quick.js';
import { crumb } from './itemSheet.js';
import { paceSheet, usageSheet, paceLine, untilText } from './pace.js';
import { decide } from './boxes.js';

const item = id => state.items.find(x => x.id === id);
const label = it => `${it.brand && !it.name.toLowerCase().includes(it.brand.toLowerCase()) ? it.brand + ' ' : ''}${it.name}`;
const amt = (n, unit) => unit === 'ea' || unit === 'each' ? fmtQty(n) : `${fmtQty(n)} ${unit}${Number(n) > 1 && !/s$/.test(unit) && !['lb', 'oz', 'gal'].includes(unit) ? (/(x|ch|sh)$/.test(unit) ? 'es' : 's') : ''}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const pickOne = a => a[Math.floor(Math.random() * a.length)];
const range = w => !w.to ? (w.from <= today() ? 'until you tell me you’re back on it' : `from ${fmtDate(w.from)} on`) : w.from === w.to ? (w.from === today() ? 'today' : fmtDate(w.from)) : `${fmtDate(w.from)} through ${fmtDate(w.to)}`;
const tote = () => window.__tote?.alive?.() ? window.__tote : null;

// someone else's locked or private things aren't Tote's to change
const locked = it => { const d = decide({ kind: 'item', type: 'update', id: it.id, patch: { qty: 1 } }); return d.mode === 'apply' ? '' : d.reason || 'That one’s locked. Its owner has to say OK first.'; };

// ---------- doing it ----------
function doStock(r) {
  if (r.act === 'add') {
    if (r.pick === 'new') {
      const f = matchFood(r.name), it = addItem({ name: r.name, foodId: f?.id, qty: r.qty, ...(r.unit ? { unit: r.unit } : {}) });
      update(s => { const x = s.shopping.filter(e => !(f ? e.foodId === f.id : e.name.toLowerCase() === r.name.toLowerCase())); if (x.length !== s.shopping.length) s.shopping = x; }, 'list-stock');
      return `Added ${amt(r.qty, it.unit)} ${label(it)} to ${crumb(it)}.`;
    }
    const it = item(r.pick), food = FOOD_BY_ID[it.foodId], life = shelfLifeDays(food, storageKind(it));
    restockItem(it.id, { qty: r.qty, expires: life ? addDays(today(), life) : null, dateType: 'Estimated' });
    const off = state.shopping.filter(e => !e.done && (it.foodId ? e.foodId === it.foodId : e.name.toLowerCase() === it.name.toLowerCase()));
    if (off.length) update(s => { s.shopping = s.shopping.filter(e => !off.some(o => o.id === e.id)); }, 'list-stock');
    return `Added ${amt(r.qty, it.unit)} ${label(it)}. That’s ${amt(groupQty(it), it.unit)} now${off.length ? ', and it’s off the list' : ''}.`;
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
const EXAMPLES = ['We used the last of the milk', 'Bought 2 boxes of pasta', 'Need eggs and bread', 'We’re not drinking coffee this week', 'What can I make with chicken?', 'What should we use up?'];
let lastUndo = null;

export function talkSheet(text = '') {
  const t = tote(); let off;
  openSheet({
    title: '💬 Tote', cls: 'talk-sheet',
    html: `<div class="talk-top" data-top><div class="talk-hi"><b>Tell me what you ate, used, bought or need.</b><small>Or ask me what to cook, what’s running out, or how long something’s been here.</small></div><div class="talk-spot" data-spot></div></div>
      <div class="talk-log" data-log aria-live="polite"></div>
      <div class="chips talk-eg" data-eg>${EXAMPLES.map(e => `<button type="button" class="chip">${esc(e)}</button>`).join('')}<button type="button" class="chip" data-usage>⏱️ Time in the house</button></div>
      <form class="talk-form" data-form>${canListen() ? '<button type="button" class="btn btn-ghost" data-mic aria-label="Speak">🎤</button>' : ''}<input class="input" data-say placeholder="“ate 2 eggs, need bread”" enterkeyhint="send" autocomplete="off" aria-label="Tell Tote"><button class="btn btn-brass" aria-label="Send">➤</button></form>`,
    onMount: (b, close) => {
      const log = $('[data-log]', b), inp = $('[data-say]', b);
      const stand = () => { const r = $('[data-spot]', b)?.getBoundingClientRect(); if (r && r.width) tote()?.front({ x: r.left, y: r.top }); else tote()?.back(); };
      t?.hush?.(); t?.mute?.(true); setTimeout(stand, 480); addEventListener('resize', stand);
      const down = () => setTimeout(() => log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' }), 60);
      const me = s => { log.insertAdjacentHTML('beforeend', `<div class="talk-me">${esc(s)}</div>`); $('[data-eg]', b).hidden = true; };
      const bot = (html, { plain = '', move, face } = {}) => { const d = document.createElement('div'); d.className = 'talk-bot'; d.innerHTML = html; log.append(d); const x = tote(); if (x) { x.react(move || 'nod', face, plain || d.innerText.slice(0, 120)); } down(); return d; };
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

      const answer = {
        hello: () => bot(`<p>${pickOne(['Hi! What happened in the kitchen?', 'Hey! Tell me what you ate, or ask me anything.', 'Hello! What do you need?'])}</p>`, { move: 'bigwave' }),
        thanks: () => bot(`<p>${pickOne(['Any time!', 'That’s what I’m here for.', 'Happy to help!'])}</p>`, { move: 'bow', face: 'happy' }),
        undo: () => { if (lastUndo) { const ok = lastUndo(); bot(`<p>${ok ? 'Took that back.' : 'Part of it had been changed since, so I left that alone.'}</p>`); } else bot('<p>There’s nothing to undo.</p>', { move: 'shrug' }); },
        clyde: () => { const d = bot('<p>Good boy, Clyde! I go by his cups a day, so there’s nothing to take off.</p><div class="row talk-acts"><button class="chip" data-c>🐕 His page</button></div>', { move: 'love' }); $('[data-c]', d).onclick = () => import('./pets.js').then(m => m.petSheet()); },
        unlist: r => {
          const w = wordsOf(r.what), f = matchFood(w.join(' ')), hit = state.shopping.filter(e => !e.done && ((f && e.foodId === f.id) || (w.length && w.every(x => e.name.toLowerCase().includes(x)))));
          if (!hit.length) return bot(`<p>${esc(nice(r.what))} isn’t on the list.</p>`, { move: 'shrug' });
          const x = transact(() => update(s => { s.shopping = s.shopping.filter(e => !hit.some(h => h.id === e.id)); }, 'list-del')); did({ kind: 'need' }, `Took ${hit.map(h => h.name).join(' and ')} off the list.`, x.undo);
        },
        recipes: r => {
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
          const help = await tote()?.askHelp?.(r.text) || [];
          if (r.cands?.[0]?.all && r.words?.length && !/^how\b/.test(r.text)) { const it = spotFor(r.cands[0].it); const d = bot(`<p>${esc(label(it))}: what about it?</p><div class="row wrap talk-acts"><button class="chip" data-k="use">Used some</button><button class="chip" data-k="gone">Used it up</button><button class="chip" data-k="need">Need more</button><button class="chip" data-k="add">Bought some</button><button class="chip" data-k="usage">How’s it going?</button><button class="chip" data-k="recipes">Recipes</button></div>`, { move: 'think' }); d.querySelectorAll('[data-k]').forEach(x => x.onclick = () => { const k = x.dataset.k; d.querySelector('.talk-acts').remove(); if (k === 'usage' || k === 'recipes') return answer[k](k === 'usage' ? { what: r.text } : { foods: [r.text] }); const s = { kind: 'stock', act: k, qty: 1, text: r.text, cands: r.cands, pick: it.id, name: it.name, sure: false, partial: k === 'use' }; k === 'need' ? perform({ kind: 'need', name: it.name, item: it.id, qty: 1 }) : k === 'gone' && r.sure ? perform({ ...s, sure: true }) : card(s); }); return; }
          if (help.length) { const d = bot(`<p>This might help:</p>${help.slice(0, 3).map((e, i) => `<button class="irow" data-hp="${i}" style="width:100%;text-align:left"><span class="t"><b>${esc(e.title)}</b><small style="white-space:normal">${esc(e.body.slice(0, 110))}${e.body.length > 110 ? '…' : ''}</small></span></button>`).join('')}`, { move: 'think' }); d.querySelectorAll('[data-hp]').forEach(x => x.onclick = () => go(() => tote()?.answerHelp(help[Number(x.dataset.hp)]))); return; }
          bot(`<p>I didn’t get “${esc(r.text)}”. Try it like “ate 2 eggs”, “need bread”, “bought milk”, “not drinking coffee this week” or “what can I make with rice?”</p>`, { move: 'shrug', face: 'confused' });
        },
      };
      const nice = s => { const w = wordsOf(s).join(' '); return matchFood(w)?.name || w.replace(/\b\w/g, c => c.toUpperCase()); };
      const held = () => state.items.filter(i => isLead(i) && isPaused(i)).filter((i, n, a) => a.findIndex(x => paceKey(x) === paceKey(i)) === n);

      const hear = async s => {
        s = String(s).trim().slice(0, 400); if (!s) return;
        me(s); down();
        let steps = []; try { steps = understand(s); } catch (e) { console.warn('talk', e); }
        if (!steps.length) steps = [{ kind: 'unknown', text: s }];
        for (const r of steps) {
          if (r.kind === 'stock' && r.act === 'add' && !r.pick && r.name && !r.cands.some(c => c.all)) { r.pick = 'new'; r.sure = true; }
          if (answer[r.kind]) await answer[r.kind](r);
          else if (ready(r)) perform(r);
          else if (r.pick && r.pick !== 'new' && item(r.pick) && locked(item(r.pick))) bot(`<p>🔒 ${esc(label(item(r.pick)))}: ${esc(locked(item(r.pick)))}</p>`, { move: 'shrug' });
          else card(r);
        }
      };
      $('[data-form]', b).addEventListener('submit', e => { e.preventDefault(); const v = inp.value; inp.value = ''; hear(v); });
      b.querySelectorAll('[data-eg] .chip').forEach(c => c.onclick = () => c.dataset.usage != null ? usageSheet() : hear(c.textContent));
      $('[data-mic]', b)?.addEventListener('click', async e => { const m = e.currentTarget; m.classList.add('on'); tote()?.react('think', 'curious'); const s = await listen(); m.classList.remove('on'); if (s) hear(s); });
      if (text) setTimeout(() => hear(text), 350); else setTimeout(() => inp.focus({ preventScroll: true }), 420);
      off = () => removeEventListener('resize', stand);
    },
    onClose: () => { off?.(); tote()?.mute?.(false); tote()?.back?.(); },
  });
}

// ---------- listening ----------
// The app uses the phone's own speech box; a browser uses its built-in one where it has it.
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !!(window.LarderNative?.listen || SR());
export const listen = () => new Promise(res => {
  if (window.LarderNative?.listen) { window.__heard = s => { window.__heard = null; res(String(s || '')); }; window.LarderNative.listen('Tell Tote'); return; }
  const r = new (SR())(); let got = ''; r.lang = navigator.language || 'en-US'; r.onresult = e => { got = e.results[0][0].transcript; }; r.onerror = e => { if (e.error === 'not-allowed') toast('The microphone is blocked for this site', { icon: '🎤' }); }; r.onend = () => res(got);
  try { r.start(); } catch { res(''); }
});
