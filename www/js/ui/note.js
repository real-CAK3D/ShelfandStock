// Messages to the house: they scroll across the widget and flash its light red. Also the widget's settings.
import { state, who } from '../store.js';
import { openSheet, esc, attr, toast, haptic, $, $$ } from './dom.js';
import { sendNote, LIGHTS, lightPrefs, setLight } from '../services/notify.js';
import { syncInfo } from '../services/sync.js';

const QUICK = ['Stop at the store on the way home', 'Can you grab milk?', 'Check the list, I added something', 'Going to the store, need anything?', 'Dinner’s ready', 'Call me when you can'];
export function noteSheet({ text = '', to = '' } = {}) {
  if (!syncInfo().code) return toast('Turn on Household sync first', { icon: '🏠' });
  const people = (state.members || []).filter(m => m.id !== who());
  openSheet({
    title: '📣 Message the house',
    html: `<p class="small muted" style="margin-top:0">It scrolls across their widget and flashes the light. Stays up to 12 hours, or until they tap the light.</p>
      <div class="row wrap" data-to style="gap:6px;margin-bottom:10px"><button class="chip" data-v="">🏠 Everyone</button>${people.map(m => `<button class="chip" data-v="${attr(m.id)}">${esc(m.emoji)} ${esc(m.name)}</button>`).join('')}</div>
      <textarea class="input" data-t rows="2" maxlength="140" placeholder="Stop at the store on the way home">${esc(text)}</textarea>
      <div class="row wrap" style="gap:6px;margin:8px 0 12px">${QUICK.map(q => `<button class="chip" data-q>${esc(q)}</button>`).join('')}</div>
      <button class="btn btn-brass btn-block" data-send>Send</button>`,
    onMount: (b, close) => {
      const mark = () => $$('[data-to] [data-v]', b).forEach(x => x.classList.toggle('on', x.dataset.v === to)); mark();
      $$('[data-to] [data-v]', b).forEach(x => x.onclick = () => { to = x.dataset.v; haptic(); mark(); });
      $$('[data-q]', b).forEach(x => x.onclick = () => { $('[data-t]', b).value = x.textContent; haptic(); });
      $('[data-send]', b).onclick = async () => { const v = $('[data-t]', b).value.trim(); if (!v) return toast('Type a message first', { icon: '📣' }); await sendNote(v, to); haptic(20); close(); toast(`Sent to ${to ? people.find(m => m.id === to)?.name : 'everyone'}`, { icon: '📣' }); };
    },
  });
}
export function lightSheet() {
  const draw = b => {
    const p = lightPrefs();
    b.innerHTML = `<p class="small muted" style="margin-top:0">The little light on the list widget flashes in these colors. If there’s more than one reason, it takes turns. Tap the light on the widget to say you’ve seen it.</p>${LIGHTS.map(([k, l, c]) => `<div class="irow" style="padding:10px 12px"><input type="color" data-c="${k}" value="${attr(p[k]?.c || c)}" aria-label="Color" style="width:38px;height:38px;border:0;background:none;padding:0"><span class="t"><b>${esc(l)}</b></span><span class="toggle"><input type="checkbox" data-on="${k}" ${p[k]?.on === false ? '' : 'checked'}><i></i></span></div>`).join('')}<p class="small muted">Add the widget: hold an empty spot on your home screen, Widgets, Shelf & Stock.</p>${window.LarderNative?.liveWidget ? `<label class="row" style="gap:10px;margin-top:8px"><span class="toggle"><input type="checkbox" data-live ${localStorage.getItem('widget.live') === '0' ? '' : 'checked'}><i></i></span><span>Update live while the screen is on (shows a small silent notice)</span></label>` : ''}`;
    $$('[data-c]', b).forEach(x => x.onchange = () => setLight(x.dataset.c, { c: x.value }));
    $$('[data-on]', b).forEach(x => x.onchange = () => { setLight(x.dataset.on, { on: x.checked }); haptic(); });
    $('[data-live]', b)?.addEventListener('change', e => { localStorage.setItem('widget.live', e.target.checked ? '1' : '0'); window.LarderNative.liveWidget(e.target.checked); });
  };
  openSheet({ title: '💡 List widget', html: '<div data-l></div>', onMount: b => draw($('[data-l]', b)) });
}
