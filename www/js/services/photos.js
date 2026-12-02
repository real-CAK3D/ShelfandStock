// Box photos (outside and inside), kept out of the saved house so it stays small. Each photo lives on
// this phone (IndexedDB) and, with household sync on, in the household's photo store so every phone
// sees it. A photo taken offline waits on this phone and goes up the next time there's a connection.

import { syncInfo, onSyncChange } from './sync.js';
import { uid, state, update, subscribe } from '../store.js';

const URL = 'https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU';
const DB = 'shelfstock-photos';

let dbp;
const db = () => dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('p');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('p', mode), s = t.objectStore('p'); const r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
const local = id => tx('readonly', s => s.get(id)).catch(() => null);
const keep = (id, rec) => tx('readwrite', s => s.put(rec, id)).catch(() => { });

async function rpc(fn, body) {
  const r = await fetch(URL + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// A photo file → a JPEG data URL no bigger than `max` px on its long side
export async function shrink(file, max = 1280, q = 0.78) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(async () => {
    const url = URL_.createObjectURL(file); const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; }); return img;
  });
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}
const URL_ = globalThis.URL;

// Save a new photo; returns its id right away (the upload happens in the background)
export async function savePhoto(dataUrl) {
  const id = 'ph' + uid();
  await keep(id, { data: dataUrl, sent: false });
  upload(id);
  return id;
}

// Keep a photo that already has an id (one brought in from Home Inventory)
export async function keepPhoto(id, dataUrl) {
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(id) || !/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl)) return;
  const had = await local(id);
  if (!had) await keep(id, { data: dataUrl, sent: false });
  await upload(id);
}

async function upload(id) {
  const code = syncInfo().code; if (!code) return;
  const rec = await local(id); if (!rec || rec.sent) return;
  try { await rpc('shelfstock_photo_put', { p_code: code, p_id: id, p_data: rec.data }); await keep(id, { ...rec, sent: true }); } catch { }
}

// Any photos taken offline (or before sync was set up) go up now
export async function sendWaiting() {
  if (!syncInfo().code) return;
  const keys = await tx('readonly', s => s.getAllKeys()).catch(() => []);
  for (const id of keys || []) await upload(id);
}

// A photo's data URL: from this phone, else from the household (then kept here). Asks for many at once,
// so a shelf of 20 pictures is one trip to the household, not 20.
const mem = globalThis.__ssPhotos ||= new Map();
let want = new Map(), timer = null;
function fetchBatch() {
  timer = null; const batch = want; want = new Map();
  const code = syncInfo().code;
  const done = (id, data) => { batch.get(id)?.forEach(r => r(data)); };
  if (!code) { for (const id of batch.keys()) done(id, null); return; }
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += 40) {
    const part = ids.slice(i, i + 40);
    rpc('shelfstock_photo_get', { p_code: code, p_ids: part }).then(rows => {
      const got = new Map((rows || []).map(r => [r.id, r.data]));
      for (const id of part) { const d = got.get(id) || null; if (d) { mem.set(id, d); keep(id, { data: d, sent: true }); } done(id, d); }
    }).catch(() => part.forEach(id => done(id, null)));
  }
}
export async function photoURL(id) {
  if (!id) return null;
  if (mem.has(id)) return mem.get(id);
  const rec = await local(id);
  if (rec) { mem.set(id, rec.data); return rec.data; }
  return new Promise(res => { if (!want.has(id)) want.set(id, []); want.get(id).push(res); timer ||= setTimeout(fetchBatch, 30); });
}

// Fill every <img data-photo="id"> under root once its photo is at hand
export function fillPhotos(root) {
  root.querySelectorAll('img[data-photo]').forEach(async img => { if (img.dataset.filled) return; img.dataset.filled = '1'; const u = await photoURL(img.dataset.photo); if (u) { img.src = u; img.closest('.ph-wrap')?.classList.add('has'); } else if (img.dataset.fallback != null) img.replaceWith(Object.assign(document.createElement('span'), { className: img.className, textContent: img.dataset.fallback || '📦' })); });
}
// any picture drawn anywhere gets filled in, without each screen having to ask
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  new MutationObserver(list => { for (const m of list) m.addedNodes.forEach(n => { if (n.nodeType !== 1) return; if (n.matches?.('img[data-photo]')) fillPhotos(n.parentNode || n); else if (n.querySelector?.('img[data-photo]')) fillPhotos(n); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
}

// Item pictures live in the photo store, not in the saved house: the house syncs as one piece with a size
// cap, and a few hundred inline pictures filled it. Any item that gets a picture (a new photo, a label front)
// has it moved out here, leaving "photo:<id>" in its place.
let moving = false;
async function moveItemPictures() {
  if (moving) return; moving = true;
  try {
    const todo = (state.items || []).filter(i => typeof i.image === 'string' && i.image.startsWith('data:'));
    if (!todo.length) return;
    const ids = new Map();
    for (const it of todo) { const id = await savePhoto(it.image); mem.set(id, it.image); ids.set(it.id, { id, was: it.image }); }
    update(s => { for (const it of s.items) { const m = ids.get(it.id); if (m && it.image === m.was) it.image = 'photo:' + m.id; } }, 'item-photos');
  } finally { moving = false; }
}
let mt = null;
subscribe(() => { clearTimeout(mt); mt = setTimeout(moveItemPictures, 1500); });
setTimeout(moveItemPictures, 3000);

addEventListener('online', sendWaiting);
onSyncChange(() => sendWaiting());
