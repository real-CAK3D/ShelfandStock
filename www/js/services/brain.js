// Tote's AI helper: the household's own computer (nukebox, running Ollama and Whisper), reached through the household's live
// channel. Being in the household is all it takes: no Tailscale, no keys to type. Messages are sealed with a key made from
// the household code. It only ever answers with words; anything it thinks you want done is shown for you to tap.
import { state, itemStatus, today, fmtDate } from '../store.js';
import { syncInfo } from './sync.js';

const OFF = 'tote.brainOff';
export const brainWanted = () => { try { return localStorage.getItem(OFF) !== '1'; } catch { return true; } };
export function setBrainWanted(on) { try { on ? localStorage.removeItem(OFF) : localStorage.setItem(OFF, '1'); } catch { } }
let hereAt = 0, send = null; // live.js lends its channel
export const brainHere = () => !!send && Date.now() - hereAt < 150000;
export const brainOn = () => brainWanted() && brainHere();

// ---------- sealing ----------
let keyFor = '', keyP = null;
const key = () => { const code = String(syncInfo().code || '').toUpperCase().trim(); if (!code) return Promise.reject(new Error('no household')); if (code !== keyFor) { keyFor = code; keyP = crypto.subtle.digest('SHA-256', new TextEncoder().encode('shelfstock-ai-v1|' + code)).then(h => crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt'])); } return keyP; };
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function seal(obj) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(obj)))), out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return b64(out); }
export async function unseal(s) { const b = un64(s); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, await key(), b.subarray(12)))); }

// ---------- the channel ----------
const waiting = new Map();
export function brainChannel(fn) { send = fn; if (!fn) hereAt = 0; else fn('ai-ping', {}); }
export async function brainEvent(event, p) {
  try {
    const m = await unseal(p.box);
    if (event === 'ai-here') { if (Math.abs(Date.now() - m.ts) < 600000) { hereAt = Date.now(); window.dispatchEvent(new Event('brain:here')); } return; }
    waiting.get(m.id)?.(m);
  } catch { }
}
const PART = 90000;
export async function post(_path, body, ms = 45000) {
  if (!send) throw new Error('not connected');
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36), box = await seal({ ...body, id, ts: Date.now() }), of = Math.ceil(box.length / PART);
  if (of > 16) throw new Error('too long');
  return new Promise((res, rej) => {
    const t = setTimeout(() => { waiting.delete(id); rej(new Error('nukebox didn’t answer')); }, ms);
    waiting.set(id, m => { clearTimeout(t); waiting.delete(id); hereAt = Date.now(); m.error ? rej(new Error(m.error)) : res(m); });
    (async () => { for (let n = 0; n < of; n++) await send('ai-ask', { mid: id, n, of, d: box.slice(n * PART, (n + 1) * PART) }); })().catch(e => { clearTimeout(t); waiting.delete(id); rej(e); });
  });
}
export const testBrain = () => post('/ask', { task: 'chat', text: 'Say hello in five words.' }, 60000);

// what's here, short enough for a small model
const house = () => { const have = [...new Set(state.items.filter(i => Number(i.qty) > 0 && !['storage', 'household'].includes(i.cat)).map(i => i.name))].slice(0, 220).join(', '); const soon = state.items.filter(i => Number(i.qty) > 0 && ['today', 'soon'].includes(itemStatus(i).key)).map(i => i.name).slice(0, 15).join(', '); const plan = state.events.filter(e => e.date >= today()).slice(0, 10).map(e => `${fmtDate(e.date)}: ${e.title}`).join('; '); return `In the house: ${have}.${soon ? ` Going bad soon: ${soon}.` : ''}${plan ? ` Planned: ${plan}.` : ''}`; };
// { say } an answer, and/or { does: ['used 2 eggs', …] } things it thinks you meant
export async function think(text, { cooking } = {}) {
  const ctx = cooking ? `Cooking ${cooking.title}, serves ${cooking.servings}. Ingredients: ${cooking.ingredients}. Now on step ${cooking.step}: ${cooking.stepText}` : house();
  const { text: out = '' } = await post('/ask', { task: cooking ? 'cook' : 'kitchen', text: String(text).slice(0, 500), context: ctx.slice(0, 6000) });
  const lines = String(out).split(/\n|(?=DO: |SAY: )/).map(l => l.trim()).filter(Boolean);
  return { does: lines.filter(l => /^DO:/i.test(l)).map(l => l.replace(/^DO:\s*/i, '').slice(0, 120)).slice(0, 8), say: lines.filter(l => !/^DO:/i.test(l)).map(l => l.replace(/^SAY:\s*/i, '')).join(' ').slice(0, 700) };
}
