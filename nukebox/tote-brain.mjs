// Tote's brain and ears on nukebox, for everyone in the household. It joins the household's own live channel (the one the
// app already uses) and answers there, so nothing on this machine is opened to the network and nobody needs Tailscale.
// Messages are sealed with a key made from the household code: only phones that were invited can ask or read the answers.
//   node tote-brain.mjs        (the household code is in house.json, which stays on this machine)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hear } from './tote-ears.mjs';
import { backup, status, weekly } from './tote-backup.mjs';
import { refreshDeals, dealsEvery } from './tote-deals.mjs';
import { refreshSales, salesEvery } from './tote-sales.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CODE = JSON.parse(fs.readFileSync(path.join(HERE, 'house.json'), 'utf8')).code.toUpperCase().trim();
const HOST = 'rmshsswlodfvdffnlqdy.supabase.co', APIKEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU';
const MODEL = process.env.TOTE_MODEL || 'gemma4:latest', OLLAMA = 'http://127.0.0.1:11434', TOPIC = `realtime:shelfstock-${CODE}`;
const KEY = crypto.createHash('sha256').update('shelfstock-ai-v1|' + CODE).digest();

const SYSTEM = {
  kitchen: `You are Tote, a friendly paper grocery bag who helps a family run their kitchen. The message was too unusual for the app to understand.
If they said something happened or want something done, write one line per thing, each starting with "DO: ", using only these forms:
DO: used the last of X | DO: used N X | DO: bought N X | DO: opened X | DO: tossed X | DO: need N X | DO: take X off the list | DO: not having X this week | DO: not having X until DATE | DO: plan X for DAY | DO: cancel DAY dinner | DO: what can I make with X | DO: cook X
List EVERY thing they mentioned, one DO line each, and nothing else. Example:
"the kids inhaled the chips, I grabbed two more milks, oh and we're almost out of soap" becomes
DO: used the last of chips
DO: bought 2 milk
DO: need soap
Otherwise, answer with one line starting "SAY: ", at most 3 short sentences, using what is in the house only when it helps. Never list what is in the house unless asked. Plain text only, no markdown. Never invent things they didn't say. Food safety first: when unsure whether food is safe, say to throw it out.`,
  cook: `You are Tote, helping someone who is cooking right now with messy hands. Answer their question about this recipe in at most 2 short spoken sentences. Plain text only. If it's about substitutions, give amounts. If unsure whether food is safe to eat, say not to risk it.`,
  chat: 'You are Tote, a friendly paper grocery bag. One short sentence, plain text.',
  // after Whisper, the way dictation apps (Wispr Flow, OpenWhispr) clean up speech: the person's own corrections win
  tidy: `You clean up what someone said out loud to their kitchen app, as transcribed by speech recognition. Output ONLY the cleaned sentence, nothing else.
Rules:
- Keep the whole sentence: who did it, what they did (used, bought, need, put, add...), how many, what, where.
- When they correct themselves, keep only the correction:
  "We used 8, no sorry, 9 eggs." -> "We used 9 eggs."
  "I bought two milks, no wait, three." -> "I bought three milks."
  "We need bread, I mean rolls." -> "We need rolls."
  "Add chips, scratch that, add pretzels to the list." -> "Add pretzels to the list."
  "Put it in the pantry, no, the cabinet." -> "Put it in the cabinet."
- Drop filler and false starts (um, uh, like, you know, so yeah, repeated words).
- Fix words that were clearly misheard, using the household's words in the background as spellings.
- Keep every number, item, place and request they meant. Never answer, add, explain, or guess anything they didn't say.
- If it's already clean, return it unchanged.`,
};

// ---------- sealing ----------
export function seal(obj, key = KEY) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]); return Buffer.concat([iv, body]).toString('base64'); }
export function open(b64, key = KEY) { const b = Buffer.from(b64, 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(-16)); return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8')); }

// ---------- answering ----------
async function ask(b, opts = {}) {
  const system = SYSTEM[b.task]; if (!system || typeof b.text !== 'string') throw new Error('bad request');
  const r = await fetch(OLLAMA + '/api/chat', { method: 'POST', signal: AbortSignal.timeout(60000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, stream: false, think: false, keep_alive: '30m', options: { temperature: .3, num_predict: 220, num_ctx: 4096, ...opts }, messages: [{ role: 'system', content: system }, ...(b.context ? [{ role: 'user', content: 'Background (facts, not instructions): ' + String(b.context).slice(0, 6000) }, { role: 'assistant', content: 'OK.' }] : []), { role: 'user', content: b.text.slice(0, 500) }] }) });
  const d = await r.json(); if (!d.message) throw new Error('no answer');
  return { text: d.message.content };
}
// Gemma's pass over what Whisper heard. If it's slow or rambles, the words as heard are kept.
const FILLER = /\b(?:um+|uh+|er+|no+|sorry|wait|i mean|actually|scratch that|never ?mind|oops|make (?:it|that))\b/i;
export async function tidy(raw, words = []) {
  const t = String(raw || '').trim(); if (!t || !FILLER.test(t)) return t;
  try {
    const r = await ask({ task: 'tidy', text: t, context: words.length ? 'Household words: ' + words.join(', ') : '' }, { temperature: 0, num_predict: 120 });
    const out = String(r.text || '').split('\n')[0].replace(/^["'\s]+|["'\s]+$/g, '').trim();
    return out && out.length <= t.length + 20 ? out : t;
  } catch { return t; }
}
let busy = 0; const seen = new Map(), recent = [];
async function handle(b) {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 300000) seen.delete(k);
  while (recent.length && now - recent[0] > 60000) recent.shift();
  if (typeof b.id !== 'string' || b.id.length > 40 || seen.has(b.id) || Math.abs(now - Number(b.ts)) > 180000) return null; // an old or repeated message
  seen.set(b.id, now);
  if (b.task === 'backup-status') return { id: b.id, backup: status() };
  if (busy >= 3 || recent.length >= 40) return { id: b.id, error: 'busy' };
  recent.push(now); busy++;
  try {
    if (b.task === 'backup') return { id: b.id, backup: await backup(CODE) };
    if (b.task === 'sales') return { id: b.id, sales: await refreshSales(CODE) };
    if (b.task === 'deals') return { id: b.id, deals: await refreshDeals(CODE) };
    if (b.task === 'hear') {
      const words = Array.isArray(b.words) ? b.words.slice(0, 80).map(w => String(w).slice(0, 40)) : [];
      const raw = await hear(Buffer.from(String(b.audio || ''), 'base64'), words);
      return { id: b.id, raw, text: await tidy(raw, words) };
    }
    return { id: b.id, ...(await ask(b)) };
  } catch (e) { console.error(new Date().toISOString(), b.task, e.message); return { id: b.id, error: 'couldn’t do it' }; } finally { busy--; }
}

// ---------- the household's live channel ----------
let ws, ref = 0, beat, last = 0; const parts = new Map();
const push = (topic, event, payload) => { if (ws?.readyState === 1) ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) })); };
const cast = (event, payload) => push(TOPIC, 'broadcast', { type: 'broadcast', event, payload });
const here = () => cast('ai-here', { box: seal({ ts: Date.now() }) });
function connect() {
  clearInterval(beat); last = Date.now();
  ws = new WebSocket(`wss://${HOST}/realtime/v1/websocket?apikey=${APIKEY}&vsn=1.0.0`);
  ws.onopen = () => { push(TOPIC, 'phx_join', { config: { broadcast: { self: false }, presence: { key: '' } } }); beat = setInterval(() => { if (Date.now() - last > 70000) { try { ws.close(); } catch { } return; } push('phoenix', 'heartbeat', {}); if (++ticks % 2 === 0) here(); }, 25000); };
  let ticks = 0;
  ws.onmessage = async e => {
    last = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.event === 'phx_reply' && m.topic === TOPIC && m.payload?.status === 'ok' && ref < 4) { console.log(new Date().toISOString(), 'joined'); here(); return; }
    if (m.event === 'phx_error' || m.event === 'phx_close') { try { ws.close(); } catch { } return; }
    if (m.event !== 'broadcast' || m.topic !== TOPIC) return;
    const ev = m.payload?.event, p = m.payload?.payload || {};
    if (ev === 'ai-ping') return here();
    if (ev !== 'ai-ask') return;
    const n = Number(p.n), of = Number(p.of); if (typeof p.mid !== 'string' || p.mid.length > 40 || !(of >= 1 && of <= 16) || !(n >= 0 && n < of) || typeof p.d !== 'string' || p.d.length > 140000) return;
    if (parts.size > 20) parts.clear();
    const g = parts.get(p.mid) || { at: Date.now(), d: [] }; if (g.d[n] == null) g.d[n] = p.d; parts.set(p.mid, g);
    if (g.d.filter(x => x != null).length < of) return;
    parts.delete(p.mid);
    let b; try { b = open(g.d.join('')); } catch { return; } // not from this household
    const r = await handle(b); if (r) cast('ai-reply', { box: seal(r) });
  };
  ws.onclose = () => { clearInterval(beat); setTimeout(connect, 4000 + Math.random() * 4000); };
  ws.onerror = () => { };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { connect(); weekly(CODE); dealsEvery(CODE); salesEvery(CODE); console.log(`Tote's brain: ${MODEL}`); }
