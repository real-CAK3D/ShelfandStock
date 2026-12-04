// Tote's optional AI helper: your own Ollama on nukebox, reached over Tailscale. Off until an address is set on this phone.
// It only ever answers with words; anything it thinks you want done is shown for you to tap.
import { state, itemStatus, today, fmtDate } from '../store.js';

const KEY = 'tote.brain';
export function brainPrefs() { try { return { url: '', token: '', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { url: '', token: '' }; } }
export function setBrain(p) { try { localStorage.setItem(KEY, JSON.stringify({ ...brainPrefs(), ...p })); } catch { } }
export const brainOn = () => /^https:\/\//.test(brainPrefs().url) && !!brainPrefs().token;
export async function post(path, body, ms = 45000) {
  const p = brainPrefs(), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(p.url.replace(/\/+$/, '') + path, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + p.token }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(r.status === 401 ? 'The key is wrong' : 'HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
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
