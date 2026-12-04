// Tote's ears on nukebox: whisper.cpp's server, started when first needed, on this machine only.
// Server arguments, thread tuning and the anti-hallucination thresholds are adapted from OpenWhispr's
// src/helpers/whisperServer.js (MIT, Copyright (c) 2024 OpenWhispr Team, see OPENWHISPR-LICENSE).
//   whisper/whisper-server-win32-x64-cpu.exe   (OpenWhispr/whisper.cpp release 0.0.11)
//   whisper/ggml-small.bin                     (ggerganov/whisper.cpp on Hugging Face)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'whisper'), PORT = Number(process.env.TOTE_WHISPER_PORT) || 8178;
const find = re => { try { return fs.readdirSync(DIR).filter(f => re.test(f)).sort().map(f => path.join(DIR, f)); } catch { return []; } };
export const serverExe = () => find(/^whisper-server.*\.exe$/i)[0] || '';
export const modelFile = () => process.env.TOTE_WHISPER_MODEL || find(/^ggml-(small|base|medium|tiny).*\.bin$/i).pop() || '';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const threads = (n = os.availableParallelism()) => clamp(Math.floor(n * .75), 4, 12);
// max-len: newer builds wrap text at 60 letters and split words; --no-timestamps would drop audio instead
export const serverArgs = model => ['--model', model, '--host', '127.0.0.1', '--port', String(PORT), '--threads', String(threads()), '--language', 'en', '--max-len', '4096'];
export const DECODER = Object.freeze({ entropy_thold: '2.8', logprob_thold: '-1.25' });

let proc = null, starting = null;
async function up() { try { await fetch(`http://127.0.0.1:${PORT}/`, { signal: AbortSignal.timeout(800) }); return true; } catch { return false; } }
async function ensure() {
  if (await up()) return;
  return starting ||= (async () => {
    const exe = serverExe(), model = modelFile();
    if (!exe || !model) throw new Error('Whisper isn’t set up on nukebox yet');
    proc = spawn(exe, serverArgs(model), { cwd: DIR, windowsHide: true, stdio: 'ignore', env: { ...process.env, GGML_NO_BACKTRACE: '1' } });
    proc.on('exit', () => { proc = null; }); proc.on('error', () => { proc = null; });
    for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 500)); if (await up()) return; if (!proc) throw new Error('Whisper stopped'); }
    throw new Error('Whisper took too long to start');
  })().finally(() => { starting = null; });
}
process.on('exit', () => proc?.kill());
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit());

// a 16 kHz mono wav → what was said. words = this house's names, as a spelling hint
export async function hear(wav, words = []) {
  if (wav.length < 4000 || wav.length > 1048576 || wav.toString('latin1', 0, 4) !== 'RIFF' || wav.toString('latin1', 8, 12) !== 'WAVE') throw new Error('not a recording');
  await ensure();
  const f = new FormData();
  f.append('file', new Blob([wav], { type: 'audio/wav' }), 'a.wav'); f.append('response_format', 'json'); f.append('temperature', '0');
  if (words.length) f.append('prompt', words.join(', ').slice(-900));
  for (const [k, v] of Object.entries(DECODER)) f.append(k, v);
  const r = await fetch(`http://127.0.0.1:${PORT}/inference`, { method: 'POST', body: f, signal: AbortSignal.timeout(28000) });
  if (!r.ok) throw new Error('Whisper said ' + r.status);
  return String((await r.json()).text || '').trim();
}
