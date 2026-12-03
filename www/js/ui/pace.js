// How a thing goes in this house: how long it's been here, how long one lasts, every use, and the weeks to skip.
// All of it can be corrected, so nobody is told to buy coffee because of a week they didn't drink any.

import { state, usageInfo, setPace, addPause, endPause, editPace, editUse, setAdded, stillGood, groupOf, groupQty, isLead, paceOf, isPaused, pausedUntil, fmtDate, fmtQty, parseQty, today, addDays, span } from '../store.js';
import { GEAR_CATS } from '../data/foods.js';
import { openSheet, esc, attr, toast, haptic, $ } from './dom.js';

const days = n => `${n} day${n === 1 ? '' : 's'}`;
export const untilText = x => { const u = pausedUntil(x); return u == null ? '' : u === '' ? 'until you start again' : `through ${fmtDate(u)}`; };

// one line about how it's going, for rows and for Tote
export function paceLine(it) {
  const u = usageInfo(it), out = [];
  if (u.here != null) out.push(u.here === 0 ? 'in the house since today' : `in the house ${span(u.here, true)}`);
  if (u.lastsEach) out.push(`one lasts about ${days(u.lastsEach)}`);
  if (u.paused) out.push(`skipping it ${untilText(it)}`); else if (u.runsOut != null) out.push(u.runsOut === 0 ? 'about gone' : `about ${days(u.runsOut)} left`);
  return out.join(' · ');
}

export function paceSheet(itemId, after) {
  const it0 = state.items.find(x => x.id === itemId); if (!it0) return;
  openSheet({ title: `⏱️ ${esc(it0.name)}`, html: '<div data-pace></div>', onMount: b => draw($('[data-pace]', b)), onClose: () => after?.() });

  function draw(host) {
    const it = state.items.find(x => x.id === itemId); if (!it) return;
    const u = usageInfo(it), p = paceOf(it), log = u.uses.slice(-15).reverse(), pauses = (p?.pauses || []).slice().reverse();
    const cell = (k, v) => `<div><small>${k}</small><b>${v}</b></div>`;
    host.innerHTML = `
      ${u.paused ? `<div class="where-banner" style="margin-bottom:12px">⏸️ <span class="grow"><b>Skipping it ${esc(untilText(it))}.</b> No reminders to buy it until then.</span><button class="btn btn-brass btn-sm" data-resume>Start again</button></div>` : ''}
      <div class="kv">
        ${cell('In the house', u.here == null ? 'None here' : u.here === 0 ? 'Since today' : span(u.here, true))}
        ${cell('One usually stays', u.stays == null ? 'Still learning' : days(u.stays))}
        ${cell('One lasts', u.lastsEach ? `${days(u.lastsEach)}${u.override ? ' (you set)' : ''}` : 'Still learning')}
        ${cell('Left at that pace', u.runsOut == null ? (u.paused ? 'On hold' : 'Not known yet') : u.runsOut === 0 ? 'About gone' : days(u.runsOut))}
        ${cell('Used in 30 days', `${fmtQty(u.used30)} ${esc(it.unit)}`)}
        ${cell('You buy it', u.buyEvery ? `Every ${days(u.buyEvery)}` : 'Still learning')}
      </div>

      <div class="group-h">Not having it for a while?<span class="line"></span></div>
      <p class="small muted" style="margin:0 0 6px">Those days don’t count. No reminders to buy it, and your usual pace stays right.</p>
      <div class="row wrap" style="gap:6px;margin-bottom:8px">
        <button class="chip" data-skip="week">⏸️ Skip the next 7 days</button><button class="chip" data-skip="two">⏸️ Next 2 weeks</button><button class="chip" data-skip="past">↩️ We skipped the last 7 days</button><button class="chip" data-skip="open">⏸️ Until I say</button>
      </div>
      <div class="row" style="gap:8px;align-items:flex-end"><label class="field grow"><span>From</span><input class="input" type="date" data-from value="${today()}"></label><label class="field grow"><span>Through</span><input class="input" type="date" data-to value="${addDays(today(), 6)}"></label><button class="btn btn-ghost btn-sm" data-addpause style="margin-bottom:14px">Add</button></div>
      ${pauses.map(x => `<div class="irow" style="padding:8px 10px"><span class="t"><b>${fmtDate(x.from)} ${x.to ? `– ${fmtDate(x.to)}` : 'until you start again'}</b><small>${esc(x.why || 'Skipped')}</small></span><button class="btn btn-ghost btn-sm" data-delpause="${attr(x.id)}" aria-label="Remove">✕</button></div>`).join('')}

      <div class="group-h">How long one lasts<span class="line"></span></div>
      <label class="field"><span>One ${esc(it.unit === 'ea' ? it.name : it.unit)} lasts us (days). Leave empty to let it learn</span><div class="row" style="gap:8px"><input class="input" inputmode="decimal" data-each value="${u.override ?? ''}" placeholder="${u.lastsEach && !u.override ? attr(u.lastsEach) + ' (learned)' : 'e.g. 7'}"><button class="btn btn-brass btn-sm" data-seteach>Save</button></div></label>
      <label class="field"><span>It came into the house on</span><input class="input" type="date" data-added value="${attr(u.since || it.added || today())}" max="${today()}"></label>
      <button class="btn btn-ghost btn-sm btn-block" data-good>👍 We still have plenty, count from today</button>

      <div class="group-h">What was used<span class="n">${u.uses.length}</span><span class="line"></span></div>
      ${log.map((h, n) => `<div class="irow" style="padding:8px 10px"><span class="t"><b>${fmtDate(new Date(h.ts).toLocaleDateString('en-CA'))}</b><small>${h.held != null ? `after ${h.held === 0 ? 'less than a day' : days(h.held)} in the house` : 'Used'}</small></span><input class="input" style="width:64px" inputmode="decimal" data-amt="${n}" value="${attr(h.qty)}" aria-label="How much"><button class="btn btn-ghost btn-sm" data-skipuse="${n}" aria-label="Leave this out">✕</button></div>`).join('') || '<p class="small muted">Nothing logged yet. Tell Tote when you use some, or use the − button.</p>'}
      ${log.length ? '<p class="small muted">Fixing these corrects the pace. It doesn’t change how much is on the shelf.</p>' : ''}`;
    const redo = msg => { haptic(12); if (msg) toast(msg, { icon: '⏱️' }); draw(host); };
    const T = today();
    const skip = { week: () => addPause(it, T, addDays(T, 6)), two: () => addPause(it, T, addDays(T, 13)), past: () => addPause(it, addDays(T, -7), addDays(T, -1)), open: () => addPause(it, T, '') };
    host.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => { skip[b.dataset.skip](); redo(b.dataset.skip === 'past' ? 'Those days won’t count' : 'On hold'); });
    $('[data-addpause]', host).onclick = () => { const f = $('[data-from]', host).value, t = $('[data-to]', host).value; if (!f || (t && t < f)) return toast('Pick a start, then an end after it', { icon: '📅' }); addPause(it, f, t); redo('Saved'); };
    $('[data-resume]', host)?.addEventListener('click', () => { endPause(it); redo('Back to normal'); });
    host.querySelectorAll('[data-delpause]').forEach(b => b.onclick = () => { editPace(it, x => { x.pauses = x.pauses.filter(y => y.id !== b.dataset.delpause); }); redo(); });
    $('[data-seteach]', host).onclick = () => { const v = $('[data-each]', host).value.trim(), n = parseQty(v); if (v && !(n > 0)) return toast('Type a number of days', { icon: '⏱️' }); setPace(it, v ? n : null); redo(v ? `One lasts ${days(n)}` : 'Back to learning'); };
    $('[data-added]', host).onchange = e => { if (!e.target.value || e.target.value > T) return; const oldest = groupOf(it).filter(x => Number(x.qty) > 0).sort((a, b) => ((a.batches?.[0]?.added || a.added) < (b.batches?.[0]?.added || b.added) ? -1 : 1))[0] || it; setAdded(oldest.id, e.target.value); redo('Date fixed'); };
    $('[data-good]', host).onclick = () => { stillGood(it.id); redo('Counting from today'); };
    host.querySelectorAll('[data-amt]').forEach(i => i.onchange = () => { const n = parseQty(i.value); if (!(n > 0)) return redo('Type an amount, or ✕ to leave it out'); editUse(log[Number(i.dataset.amt)], { qty: n }); redo('Fixed'); });
    host.querySelectorAll('[data-skipuse]').forEach(b => b.onclick = () => { editUse(log[Number(b.dataset.skipuse)], { skip: true }); redo('Left out'); });
  }
}

// the whole house: what's on hold, what's going, and how long things have sat here
export function usageSheet() {
  openSheet({
    title: '⏱️ Time in the house',
    html: `<div class="chips" data-tabs style="margin:0 0 10px"></div><div data-rows></div>`,
    onMount: (b, close) => {
      let tab = 'going', all = false;
      const redraw = () => {
        const list = state.items.filter(i => isLead(i) && groupQty(i) > 0 && !GEAR_CATS.has(i.cat)).map(it => ({ it, u: usageInfo(it) }));
        const sets = {
          going: list.filter(x => x.u.runsOut != null && !x.u.paused).sort((a, c) => a.u.runsOut - c.u.runsOut),
          hold: list.filter(x => x.u.paused),
          longest: list.filter(x => x.u.here != null).sort((a, c) => c.u.here - a.u.here),
          used: list.filter(x => x.u.used30 > 0).sort((a, c) => c.u.uses.length - a.u.uses.length),
        };
        const label = { going: 'Running out', hold: 'On hold', used: 'Used lately', longest: 'Here longest' };
        $('[data-tabs]', b).innerHTML = Object.keys(sets).map(k => `<button class="chip ${k === tab ? 'on' : ''}" data-tab="${k}">${label[k]} <span class="n">${sets[k].length}</span></button>`).join('');
        const empty = { going: 'Nothing has enough history yet. Tell Tote what you use, or set how long one lasts on any item.', hold: 'Nothing is on hold. Tell Tote “we’re not drinking coffee this week”.', used: 'Nothing used in the last 30 days.', longest: 'Nothing here.' };
        $('[data-rows]', b).innerHTML = sets[tab].slice(0, all ? 400 : 40).map(({ it, u }) => `<button class="irow" data-it="${attr(it.id)}" style="width:100%;text-align:left"><span class="em">${it.emoji}</span><span class="t"><b>${esc(it.name)}</b><small style="white-space:normal">${esc(tab === 'used' ? `${fmtQty(u.used30)} ${it.unit} in 30 days · ${paceLine(it)}` : paceLine(it))}</small></span></button>`).join('') + (!all && sets[tab].length > 40 ? `<button class="btn btn-ghost btn-sm btn-block" data-all>Show all ${sets[tab].length}</button>` : '') || `<p class="muted small">${empty[tab]}</p>`;
        b.querySelectorAll('[data-tab]').forEach(x => x.onclick = () => { tab = x.dataset.tab; haptic(); redraw(); });
        b.querySelectorAll('[data-it]').forEach(x => x.onclick = () => paceSheet(x.dataset.it, () => b.isConnected && redraw()));
        $('[data-all]', b)?.addEventListener('click', () => { all = true; redraw(); });
      };
      redraw();
    },
  });
}
export { isPaused };
