// Tote's voice and ears. In the app both come from the phone itself (its installed voices, its own speech recognizer), so
// they're free with no word limit. In a browser, the browser's own. Choices are kept on each phone.
import { toast } from '../ui/dom.js';
import { brainOn } from './brain.js';
import { canRecord, recordAndHear, stopRecording } from './ears.js';

const N = () => window.LarderNative;
const KEY = 'tote.voice';
export const CHARACTERS = [['natural', '🛍️ Just Tote', 1, 1], ['cheery', '😄 Cheery', 1.08, 1.25], ['little', '🐭 Little bag', 1.08, 1.75], ['calm', '🌙 Calm', .88, .95], ['grandpa', '👴 Grandpa', .86, .62], ['chef', '🧑‍🍳 Big chef', .98, .78], ['speedy', '⚡ Speedy', 1.4, 1.1]];
// when: 'off' · 'spoken' (when you talk to him out loud, and while cooking) · 'talk' (any conversation) · 'all' (everything he says)
export function voicePrefs() { try { return { when: 'spoken', name: '', rate: 1, pitch: 1, character: 'natural', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { when: 'spoken', name: '', rate: 1, pitch: 1, character: 'natural' }; } }
export function setVoice(p) { try { localStorage.setItem(KEY, JSON.stringify({ ...voicePrefs(), ...p })); } catch { } }

// ---------- speaking ----------
export const canSpeak = () => !!(N()?.ttsSpeak || window.speechSynthesis);
let voicesP;
export function voices() {
  if (N()?.ttsVoices) return voicesP ||= new Promise(res => {
    const t = setTimeout(() => { voicesP = null; res([]); }, 6000);
    window.__ttsVoices = json => { clearTimeout(t); let v = []; try { v = JSON.parse(json); } catch { } if (!v.length) voicesP = null; res(v); };
    N().ttsVoices();
  });
  if (!window.speechSynthesis) return Promise.resolve([]);
  const get = () => speechSynthesis.getVoices().map(v => ({ name: v.voiceURI, label: v.name, lang: v.lang, net: !v.localService }));
  return new Promise(res => { const v = get(); if (v.length) return res(v); const done = () => res(get()); speechSynthesis.addEventListener('voiceschanged', done, { once: true }); setTimeout(done, 1500); });
}
const words = t => String(t).replace(/<[^>]+>/g, ' ').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/°F/g, ' degrees').replace(/°C/g, ' degrees Celsius').replace(/(\d)\s*[–-]\s*(\d)/g, '$1 to $2').replace(/½/g, ' and a half').replace(/¼/g, ' and a quarter').replace(/¾/g, ' and three quarters').replace(/⅓/g, ' and a third').replace(/⅔/g, ' and two thirds').replace(/(^|\s)and (a half|a quarter|three quarters|a third|two thirds)/g, (m, a, b, i, s) => /\d\s*$/.test(s.slice(0, i)) ? m : `${a}${b}`).replace(/\btbsp\b/g, 'tablespoons').replace(/\btsp\b/g, 'teaspoons').replace(/\boz\b/g, 'ounces').replace(/\blbs?\b/g, 'pounds').replace(/\b(a half|a quarter|three quarters|a third|two thirds) (teaspoon|tablespoon|cup|pound|ounce)s\b/g, (m, f, u, i, s) => /and $/.test(s.slice(0, i)) ? m : `${f} ${u}`).replace(/›/g, ',').replace(/\s+/g, ' ').trim();
export const spokenForm = words;
let speakId = 0, ending = null, talking = false;
export const isSpeaking = () => talking;
export function stopSpeaking() { speakId++; talking = false; try { N()?.ttsStop ? N().ttsStop() : window.speechSynthesis?.cancel(); } catch { } ending?.(); ending = null; }
// resolves when he's finished saying it
export function speak(text, opts = {}) {
  const t = words(text).slice(0, 900); if (!t || !canSpeak() || document.hidden) return Promise.resolve();
  stopSpeaking();
  const p = { ...voicePrefs(), ...opts }, id = ++speakId;
  return new Promise(res => {
    talking = true;
    const done = () => { clearTimeout(guard); if (id === speakId) talking = false; if (ending === done) ending = null; res(); };
    const guard = setTimeout(done, 4000 + t.length * 110 / (p.rate || 1)); ending = done;
    if (N()?.ttsSpeak) { window.__ttsDone = n => { if (Number(n) === id) done(); }; N().ttsSpeak(t, p.name || '', Number(p.rate) || 1, Number(p.pitch) || 1, id); return; }
    const u = new SpeechSynthesisUtterance(t); u.rate = Number(p.rate) || 1; u.pitch = Math.min(2, Number(p.pitch) || 1);
    const v = speechSynthesis.getVoices().find(x => x.voiceURI === p.name); if (v) u.voice = v;
    u.onend = u.onerror = done; speechSynthesis.speak(u);
  });
}

// ---------- listening ----------
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
let pageMicBroke = false; // this phone's web view wouldn't open the mic: its own speech recognizer handles it for the rest of the run
const useNukebox = () => !pageMicBroke && (voicePrefs().ears || 'auto') !== 'phone' && brainOn() && canRecord(); // auto: nukebox's Whisper whenever it's on
export const canListen = () => !!(N()?.hear || N()?.listen || SR() || useNukebox());
let rec = null;
export function stopListening() { stopRecording(); try { N()?.hearStop ? N().hearStop() : rec?.abort(); } catch { } }
// what was said, or ''. quiet = no popups (hands-free)
export async function listen(opts = {}) {
  stopSpeaking();
  if (useNukebox()) {
    try { return await recordAndHear(opts); } catch (e) {
      // some phones (seen on a Galaxy S24) refuse the page the mic even with the app's microphone permission on.
      // Don't stop at a "needs the microphone" message: the phone's own speech recognizer asks for and uses it natively.
      if (e.mic) { pageMicBroke = true; console.warn('page mic refused:', e.why); }
      else if (!opts.quiet) toast('nukebox didn’t answer, so I’m using this phone’s ears', { icon: '🎤' });
    }
  }
  return phoneListen(opts);
}
const phoneListen = ({ onPartial, quiet = false } = {}) => new Promise(res => {
  if (N()?.hear) {
    const t = setTimeout(() => { window.__heard = window.__hearing = null; res(''); }, 30000);
    window.__hearing = s => onPartial?.(String(s || ''));
    window.__heard = (s, why) => { clearTimeout(t); window.__heard = window.__hearing = null; if (why && !quiet) toast(why, { icon: '🎤' }); res(String(s || '')); };
    N().hear(); return;
  }
  if (N()?.listen) { window.__heard = s => { window.__heard = null; res(String(s || '')); }; N().listen('Tell Tote'); return; }
  if (!SR()) return res('');
  const r = rec = new (SR())(); let got = ''; r.lang = navigator.language || 'en-US'; r.interimResults = !!onPartial;
  r.onresult = e => { const x = e.results[e.results.length - 1]; got = x[0].transcript; if (!x.isFinal) onPartial?.(got); };
  r.onerror = e => { if (e.error === 'not-allowed' && !quiet) toast('The microphone is blocked for this site', { icon: '🎤' }); };
  r.onend = () => { rec = null; res(got); };
  try { r.start(); } catch { res(''); }
});
