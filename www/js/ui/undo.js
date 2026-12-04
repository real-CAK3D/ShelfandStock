// Undo for anything: every change to the house made on this phone is remembered, and a button puts it back.
import { state, subscribe, undoLast, redoLast, undoList, undoOne, canUndo, canRedo } from '../store.js';
import { openSheet, esc, toast, haptic, $ } from './dom.js';

const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`; };
let btn, t;

export function doUndo() {
  const r = undoLast(); haptic(20);
  if (!r) return toast('Nothing to undo', { icon: '↩️' });
  toast(`Undid: ${r.label}`, { icon: '↩️', action: 'Redo', onAction: () => doRedo() });
  return true;
}
export function doRedo() { const r = redoLast(); haptic(12); toast(r ? `Redid: ${r.label}` : 'Nothing to redo', { icon: '↪️' }); }

export function undoSheet() {
  openSheet({
    title: 'Undo',
    html: '<div data-u></div>',
    onMount: b => {
      const draw = () => {
        const list = undoList();
        $('[data-u]', b).innerHTML = `${canRedo() ? '<button class="btn btn-ghost btn-block btn-sm" data-redo style="margin-bottom:8px">Redo the last one</button>' : ''}${list.map(x => `<div class="irow"><span class="t"><b style="white-space:normal">${esc(x.label)}</b><small>${ago(x.ts)}</small></span><button class="btn btn-ghost btn-sm" data-one="${x.id}">Undo</button></div>`).join('') || '<p class="muted">Nothing to undo yet. Changes you make on this phone show up here until you close the app.</p>'}`;
        $('[data-redo]', b)?.addEventListener('click', () => { doRedo(); draw(); });
        b.querySelectorAll('[data-one]').forEach(x => x.onclick = () => { const r = undoOne(x.dataset.one); haptic(15); toast(r ? `Undid: ${r.label}` : 'It’s been changed again since, so it was left alone', { icon: '↩️' }); draw(); });
      };
      draw();
    },
  });
}

export function startUndo() {
  btn = document.createElement('button');
  btn.className = 'undo-btn'; btn.type = 'button'; btn.hidden = true; btn.setAttribute('aria-label', 'Undo');
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -3)" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span>';
  document.body.append(btn);
  // tap: undo the last thing · hold: the list of everything that can be undone
  let hold, held = false;
  btn.onpointerdown = () => { held = false; hold = setTimeout(() => { held = true; haptic(25); undoSheet(); }, 550); };
  btn.onpointerup = btn.onpointerleave = btn.onpointercancel = () => clearTimeout(hold);
  btn.oncontextmenu = e => e.preventDefault();
  btn.onclick = () => { if (!held) doUndo(); };
  let was = 0;
  const show = () => {
    const list = undoList(); btn.hidden = !list.length; if (!list.length) return;
    if (list[0].ts !== was) { was = list[0].ts; $('span', btn).textContent = `Undo: ${list[0].label}`; btn.classList.add('wide'); clearTimeout(t); t = setTimeout(() => btn.classList.remove('wide'), 6000); }
  };
  subscribe(() => setTimeout(show, 80));
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.closest?.('input,textarea,[contenteditable]')) { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); } });
}
export { canUndo, state };
