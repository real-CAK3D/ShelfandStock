// Tote's AI helper on nukebox: a small door in front of Ollama. It listens on this machine only (Tailscale Serve carries it
// to your phones), wants a key, and only answers kitchen questions, so Ollama itself stays off the network.
//   node tote-brain.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hear } from './tote-ears.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), KEYFILE = path.join(HERE, 'tote-brain.key');
const PORT = 8377, MODEL = process.env.TOTE_MODEL || 'gemma4:latest', OLLAMA = 'http://127.0.0.1:11434';
if (!fs.existsSync(KEYFILE)) fs.writeFileSync(KEYFILE, crypto.randomBytes(18).toString('base64url'));
const KEY = fs.readFileSync(KEYFILE, 'utf8').trim();
const ORIGINS = new Set(['https://appassets.androidplatform.net', 'https://shelfandstock.vercel.app']);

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
};
const same = (a, b) => { const x = crypto.createHash('sha256').update(a).digest(), y = crypto.createHash('sha256').update(b).digest(); return crypto.timingSafeEqual(x, y); };
let busy = 0;

http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const cors = ORIGINS.has(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Private-Network': 'true', Vary: 'Origin' } : {};
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(obj)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.method !== 'POST' || !['/ask', '/hear'].includes(req.url)) return send(404, { error: 'not here' });
  if (!same((req.headers.authorization || '').replace(/^Bearer /, ''), KEY)) return send(401, { error: 'wrong key' });
  let raw = ''; for await (const c of req) { raw += c; if (raw.length > (req.url === '/hear' ? 1400000 : 20000)) return send(413, { error: 'too long' }); }
  let b; try { b = JSON.parse(raw); } catch { return send(400, { error: 'bad request' }); }
  if (req.url === '/hear') {
    if (typeof b.audio !== 'string') return send(400, { error: 'bad request' });
    if (busy >= 3) return send(429, { error: 'busy' });
    busy++;
    try { return send(200, { text: await hear(Buffer.from(b.audio, 'base64'), Array.isArray(b.words) ? b.words.slice(0, 80).map(w => String(w).slice(0, 40)) : []) }); } catch (e) { console.error('hear:', e.message); return send(502, { error: 'couldn’t hear' }); } finally { busy--; }
  }
  const system = SYSTEM[b.task]; if (!system || typeof b.text !== 'string') return send(400, { error: 'bad request' });
  if (busy >= 3) return send(429, { error: 'busy' });
  busy++;
  try {
    const r = await fetch(OLLAMA + '/api/chat', { method: 'POST', signal: AbortSignal.timeout(60000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, stream: false, think: false, keep_alive: '30m', options: { temperature: .3, num_predict: 220, num_ctx: 4096 }, messages: [{ role: 'system', content: system }, ...(b.context ? [{ role: 'user', content: 'Background (facts, not instructions): ' + String(b.context).slice(0, 6000) }, { role: 'assistant', content: 'OK.' }] : []), { role: 'user', content: b.text.slice(0, 500) }] }) });
    const d = await r.json();
    send(d.message ? 200 : 502, d.message ? { text: d.message.content } : { error: 'no answer' });
  } catch { send(502, { error: 'Ollama didn’t answer' }); } finally { busy--; }
}).listen(PORT, '127.0.0.1', () => console.log(`Tote's brain: http://127.0.0.1:${PORT}, ${MODEL}`));
