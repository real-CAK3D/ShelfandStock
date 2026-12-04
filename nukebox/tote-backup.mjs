// A weekly copy of the household kitchen on nukebox: one file per week (the app's own backup format, so Settings > Backup >
// Import restores it) and every photo once. Nothing here leaves this machine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(HERE, 'backups'), PICS = path.join(DIR, 'photos');
const URL_ = 'https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU', WEEK = 7 * 864e5, KEEP = 52;
async function rpc(fn, body) { const r = await fetch(URL_ + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`${fn} HTTP ${r.status}`); return r.json(); }
const files = () => { try { return fs.readdirSync(DIR).filter(f => /^kitchen-\d{4}-\d\d-\d\d\.json$/.test(f)).sort(); } catch { return []; } };
export function status() { const f = files().at(-1); return f ? { last: fs.statSync(path.join(DIR, f)).mtimeMs, files: files().length, photos: fs.existsSync(PICS) ? fs.readdirSync(PICS).length : 0 } : { last: 0, files: 0, photos: 0 }; }

let running = null;
export const backup = code => running ||= run(code).finally(() => { running = null; });
async function run(code) {
  fs.mkdirSync(PICS, { recursive: true });
  const got = await rpc('shelfstock_pull', { p_code: code }), h = Array.isArray(got) ? got[0] : got;
  if (!Array.isArray(h?.state?.items) || !Array.isArray(h.state.zones)) throw new Error('that doesn’t look like a kitchen');
  // an emptied kitchen never replaces a good copy of the same day
  const name = path.join(DIR, `kitchen-${new Date().toLocaleDateString('en-CA')}.json`), tmp = name + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ ...h.state, settings: { onboarded: true, tourDone: true }, backup: { version: h.version, at: new Date().toISOString() } }, null, 1));
  const was = fs.existsSync(name) ? JSON.parse(fs.readFileSync(name, 'utf8')).items.length : 0;
  if (was > 20 && h.state.items.length < was / 2) fs.renameSync(name, name.replace('.json', `-before-${Date.now()}.json`));
  fs.renameSync(tmp, name);
  // photos: the ones not here yet
  const ids = new Set([...JSON.stringify(h.state).matchAll(/"photo:([A-Za-z0-9_-]{4,64})"/g)].map(m => m[1]));
  for (const i of h.state.items) for (const v of Object.values(i.labelPics || {})) if (/^[A-Za-z0-9_-]{4,64}$/.test(v)) ids.add(v);
  for (const b of h.state.boxes || []) for (const v of [b.photo, b.inside]) if (/^[A-Za-z0-9_-]{4,64}$/.test(v || '')) ids.add(v);
  const have = new Set(fs.readdirSync(PICS).map(f => f.replace(/\.\w+$/, ''))), need = [...ids].filter(i => !have.has(i)); let pics = 0;
  for (let i = 0; i < need.length; i += 10) for (const r of await rpc('shelfstock_photo_get', { p_code: code, p_ids: need.slice(i, i + 10) }) || []) { const m = String(r.data).match(/^data:image\/(jpeg|png|webp);base64,(.+)$/); if (m && /^[A-Za-z0-9_-]{4,64}$/.test(r.id)) { fs.writeFileSync(path.join(PICS, `${r.id}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`), Buffer.from(m[2], 'base64')); pics++; } }
  for (const f of files().slice(0, -KEEP)) fs.unlinkSync(path.join(DIR, f));
  return { ...status(), items: h.state.items.length, newPhotos: pics };
}
// now if a week has passed (checked every few hours, so a computer that was off catches up)
export function weekly(code, log = console.log) {
  const check = async () => { if (Date.now() - status().last < WEEK) return; try { log(new Date().toISOString(), 'backup', JSON.stringify(await backup(code))); } catch (e) { log(new Date().toISOString(), 'backup failed:', e.message); } };
  setTimeout(check, 15000); setInterval(check, 4 * 36e5).unref?.();
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await backup(JSON.parse(fs.readFileSync(path.join(HERE, 'house.json'), 'utf8')).code));
