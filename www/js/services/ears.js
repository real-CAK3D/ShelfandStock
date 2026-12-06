// Listening through nukebox: this phone records until you stop talking, your own Whisper there turns it into words.
// The word-list prompt and the "it just read the list back" check are adapted from OpenWhispr (MIT, see
// nukebox/OPENWHISPR-LICENSE), reworked to know this house's food instead of a typed dictionary.
import { state } from '../store.js';
import { post } from './brain.js';

export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext));
const RATE = 16000, MAX_S = 15, QUIET_S = 1.8, WAIT_S = 6, PROMPT_CHARS = 550; // what Whisper's prompt window is worth
let stop = null;
export function stopRecording() { stop?.(); stop = null; }

// names Whisper wouldn't guess ("Rice-A-Roni", "Velveeta"), rarest-sounding last because it keeps the end of a long prompt
export function houseWords() {
  const seen = new Set(), brand = [], plain = [];
  for (const i of state.items) for (const [list, w] of [[plain, i.name], [brand, i.brand]]) { const t = String(w || '').replace(/[,\n]/g, ' ').trim(), k = t.toLowerCase(); if (t.length < 3 || t.length > 30 || seen.has(k)) continue; seen.add(k); list.push(t); }
  const out = []; let n = 0;
  for (const w of ['Tote', 'Clyde', ...brand, ...plain]) { if (n + w.length + 2 > PROMPT_CHARS || out.length >= 80) break; out.push(w); n += w.length + 2; }
  return out.reverse();
}
const wav = pcm => {
  const b = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Uint8Array(b);
};
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
// any sample rate → 16 kHz
const resample = (x, from) => { if (from === RATE) return x; const n = Math.floor(x.length * RATE / from), y = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * from / RATE, a = Math.floor(p), f = p - a; y[i] = x[a] * (1 - f) + (x[a + 1] ?? x[a]) * f; } return y; };

// record until they stop talking. null if nothing was said
export async function record() {
  stopRecording();
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); } catch (e) { throw Object.assign(new Error('no microphone'), { mic: true, why: e?.name || String(e) }); }
  const ctx = new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume?.();
  const src = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(2048, 1, 1), parts = [];
  let floor = 0, frames = 0, spoke = 0, quiet = 0, total = 0;
  return new Promise(res => {
    let done = false;
    const end = ok => { if (done) return; done = true; stop = null; node.onaudioprocess = null; node.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => { }); if (!ok || spoke < .2) return res(null); const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } res(wav(resample(all, ctx.sampleRate))); };
    stop = () => end(false);
    node.onaudioprocess = e => {
      const x = e.inputBuffer.getChannelData(0), s = x.length / ctx.sampleRate; let sum = 0; for (let i = 0; i < x.length; i++) sum += x[i] * x[i]; const rms = Math.sqrt(sum / x.length);
      parts.push(new Float32Array(x)); total += s; frames++;
      if (frames < 6) floor = Math.max(floor * .7, Math.min(rms, .03)); else if (!spoke) floor = floor * .95 + Math.min(rms, .03) * .05;
      if (rms > Math.max(.012, floor * 2.4)) { spoke += s; quiet = 0; } else quiet += s;
      if (total > MAX_S) end(true); else if (spoke >= .2 && quiet > QUIET_S) end(true); else if (spoke < .2 && total > WAIT_S) end(false);
    };
    src.connect(node); node.connect(ctx.destination);
  });
}

// ---- adapted from OpenWhispr's dictionaryEchoFilter.js: given silence, Whisper recites its word list
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
export function isEcho(text, words) {
  const t = norm(text); if (!t) return true;
  const tw = t.split(' '), terms = words.map(norm).filter(Boolean), all = new Set(terms.join(' ').split(' ')), uniq = new Set(tw);
  if ([...uniq].filter(w => all.has(w)).length / uniq.size < .9) return false;
  const count = {}; for (const w of tw) if ((count[w] = (count[w] || 0) + 1) >= 3) return true;
  const line = terms.flatMap((x, i) => x.split(' ').map(w => [w, i]));
  for (let i = 0; i + tw.length <= line.length; i++) { let k = 0; while (k < tw.length && line[i + k][0] === tw[k]) k++; if (k === tw.length && line[i + k - 1][1] - line[i][1] >= 2) return true; }
  return /[,]\s*$/.test(text) && t.length <= 30;
}
export async function recordAndHear() {
  const audio = await record(); if (!audio) return '';
  const words = houseWords(), { text = '' } = await post('/hear', { task: 'hear', audio: b64(audio), words }, 30000);
  const t = String(text).replace(/\[[^\]]*\]|\([^)]*\)|♪/g, ' ').replace(/\s+/g, ' ').trim();
  return isEcho(t, words) ? '' : t.slice(0, 400);
}
