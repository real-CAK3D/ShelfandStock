// Choosing Tote's voice, and connecting his optional AI helper.
import { openSheet, esc, attr, toast, haptic, $ } from './dom.js';
import { voicePrefs, setVoice, voices, speak, stopSpeaking, canSpeak, CHARACTERS } from '../services/voice.js';
import { brainWanted, setBrainWanted, brainHere, brainOn, testBrain } from '../services/brain.js';

const HELLO = 'Hi, I’m Tote! What’s for dinner?';
const region = l => { try { return new Intl.DisplayNames([navigator.language || 'en'], { type: 'region' }).of(l.replace('_', '-').split('-')[1]) || l; } catch { return l; } };

export function voiceSheet() {
  openSheet({
    title: '🗣️ Tote’s voice',
    html: canSpeak() ? `<div class="group-h">When he talks<span class="line"></span></div><div class="row wrap" data-when style="gap:6px;margin-bottom:10px">${[['off', '🔇 Never'], ['spoken', '🎤 When I speak to him, and cooking'], ['talk', '💬 Any conversation'], ['all', '📢 Everything he says']].map(([v, l]) => `<button class="chip" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="group-h">Who listens<span class="line"></span></div><div class="row wrap" data-ears style="gap:6px;margin-bottom:10px"><button class="chip" data-v="auto">✨ Best one on</button><button class="chip" data-v="phone">📱 This phone</button><button class="chip" data-v="nukebox">🖥️ nukebox (Whisper)</button></div>
      <div class="group-h">Character<span class="line"></span></div><div class="row wrap" data-char style="gap:6px;margin-bottom:10px">${CHARACTERS.map(([v, l]) => `<button class="chip" data-v="${v}">${l}</button>`).join('')}</div>
      <label class="field"><span>Speed</span><input type="range" data-rate min="0.6" max="1.6" step="0.05" style="width:100%"></label><label class="field"><span>Pitch</span><input type="range" data-pitch min="0.5" max="2" step="0.05" style="width:100%"></label>
      <div class="group-h">Voice<span class="line"></span></div><div data-list><p class="muted small">Looking for voices…</p></div><p class="small muted">These are the voices on this phone, free and unlimited. More: the phone’s Settings, search “Text-to-speech”, then add voices.</p>` : '<p class="muted">This device has no voices to use.</p>',
    onMount: async b => {
      if (!canSpeak()) return;
      const mark = () => { const p = voicePrefs(); b.querySelectorAll('[data-when] [data-v]').forEach(x => x.classList.toggle('on', x.dataset.v === p.when)); b.querySelectorAll('[data-char] [data-v]').forEach(x => x.classList.toggle('on', x.dataset.v === p.character)); $('[data-rate]', b).value = p.rate; $('[data-pitch]', b).value = p.pitch; b.querySelectorAll('[data-voice]').forEach(x => x.classList.toggle('sel', x.dataset.voice === p.name)); };
      const ears = voicePrefs().ears || 'auto'; b.querySelectorAll('[data-ears] [data-v]').forEach(x => { x.classList.toggle('on', x.dataset.v === ears); x.onclick = () => { if (x.dataset.v === 'nukebox' && !brainOn()) return toast('nukebox isn’t answering right now', { icon: '🖥️' }); setVoice({ ears: x.dataset.v }); haptic(); b.querySelectorAll('[data-ears] [data-v]').forEach(y => y.classList.toggle('on', y === x)); }; });
      const hear = () => { speak(HELLO); window.__tote?.react?.('wave', 'happy', HELLO); };
      b.querySelectorAll('[data-when] [data-v]').forEach(x => x.onclick = () => { setVoice({ when: x.dataset.v }); haptic(); if (x.dataset.v === 'off') stopSpeaking(); mark(); });
      b.querySelectorAll('[data-char] [data-v]').forEach(x => x.onclick = () => { const c = CHARACTERS.find(y => y[0] === x.dataset.v); setVoice({ character: c[0], rate: c[2], pitch: c[3] }); haptic(); mark(); hear(); });
      for (const k of ['rate', 'pitch']) $(`[data-${k}]`, b).onchange = e => { setVoice({ [k]: Number(e.target.value), character: '' }); mark(); hear(); };
      mark();
      const lang = (navigator.language || 'en').slice(0, 2).toLowerCase(), all = await voices(), mine = all.filter(v => v.lang.toLowerCase().startsWith(lang));
      const list = (mine.length ? mine : all).sort((x, y) => Number(!!x.net) - Number(!!y.net) || (x.lang < y.lang ? 1 : -1)); const count = {};
      $('[data-list]', b).innerHTML = `<button class="irow" data-voice="" style="width:100%;text-align:left"><span class="t"><b>The phone’s usual voice</b></span></button>` + list.map(v => { const rg = region(v.lang); count[rg] = (count[rg] || 0) + 1; return `<button class="irow" data-voice="${attr(v.name)}" style="width:100%;text-align:left"><span class="t"><b>${esc(v.label && !/x-/.test(v.label) ? v.label : `${rg} ${count[rg]}`)}</b><small>${esc(rg)}${v.net ? ' · needs internet' : ''}</small></span></button>`; }).join('');
      b.querySelectorAll('[data-voice]').forEach(x => x.onclick = () => { setVoice({ name: x.dataset.voice }); haptic(); mark(); hear(); });
      mark();
    },
    onClose: () => stopSpeaking(),
  });
}

export function brainSheet() {
  openSheet({
    title: '🧠 Tote’s AI helper',
    html: `<p class="small muted" style="margin-top:0">Runs on the house computer (nukebox), for everyone in the household. Free, private, nothing to set up. It helps with odd phrasing and cooking questions.</p>
      <div class="irow" style="padding:10px 12px"><span class="t"><b data-st></b><small data-sub style="white-space:normal"></small></span></div>
      <label class="row" style="margin:12px 0;gap:10px"><span class="toggle"><input type="checkbox" data-on ${brainWanted() ? 'checked' : ''}><i></i></span><span>Let Tote use it on this phone</span></label>
      <button class="btn btn-brass btn-block" data-try>Try it</button><p class="small" data-out></p>`,
    onMount: b => {
      const draw = () => { if (!b.isConnected) return removeEventListener('brain:here', draw); $('[data-st]', b).textContent = brainHere() ? '🟢 nukebox is on' : '⚪ nukebox isn’t answering'; $('[data-sub]', b).textContent = brainHere() ? 'Ready.' : 'Tote still works, just without the AI. Needs Household sync and the house computer on.'; };
      draw(); setTimeout(draw, 2500); addEventListener('brain:here', draw);
      $('[data-on]', b).onchange = e => { setBrainWanted(e.target.checked); haptic(); };
      $('[data-try]', b).onclick = async () => { const o = $('[data-out]', b); o.textContent = 'Asking… the first answer can take half a minute.'; try { const r = await testBrain(); o.textContent = `It says: ${r.text}`; draw(); } catch (e) { o.textContent = `No answer (${e.message}).`; } };
    },
  });
}
