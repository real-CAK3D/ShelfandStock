// Sales and coupons read off store pages that were opened in a real browser: Hannaford's ad and coupons, Market Basket's
// flyer, Family Dollar's and Dollar General's coupons. Nothing here fetches those sites (some turn automated readers
// away): the pages' own text is saved to files, and this turns those files into storepages.json, which tote-sales.mjs adds
// to the household's sales until each one ends. Coupon ids start with "sc-", so the app can list them apart.
// node storepages.mjs <Hannaford ad start> <ad end> <saved file>...
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catOf, dayOf } from './cats.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'storepages.json');
const cash = n => '$' + n.toFixed(2), trim = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…';
const pic = u => /^https:\/\/(f\.wishabi\.net|d19hn3jcfcdeky\.cloudfront\.net|cdn\.cpnscdn\.com|family-dollar\.ipn-assets\.com|dollar-general\.ipn-assets\.com|www\.shopmarketbasket\.com)\/[\w./-]+$/.test(u) ? u : '';
// "2/ $5.00" is two for $5; "$0.79 lb." is by the pound
export function adRow({ id, price, name, about, img }, start, end) {
  const m = price.match(/^(?:(\d+)\s*\/\s*)?\$(\d+(?:\.\d+)?)\s*(lb)?\.?$/i);
  if (!id || !name) return null;
  const n = Number(m?.[1]) || 1, p = m ? Number(m[2]) : null, unit = m?.[3] ? 'lb' : '';
  return { id: 'ha-' + id, store: 'Hannaford', item: trim(name, 120), cat: catOf(`${name} ${about}`), label: m ? `${n > 1 ? `${n} for ` : ''}${cash(p)}${unit && '/lb'}` : trim(price, 60), terms: trim(about, 160), price: p, n, unit, off: null, was: null, start, end, img: pic(img) };
}
export function couponRow({ id, text, img }) {
  const [value, brand, ...rest] = text.split('\n').map(s => s.trim()), exp = rest.find(s => /^Exp /.test(s))?.match(/(\d\d)\/(\d\d)\/(\d{4})/), off = Number(value?.match(/\$(\d+(?:\.\d+)?)/)?.[1]) || null;
  const what = rest.filter(s => !/^Exp |^Clip|^\d+ Days? Left/i.test(s)).join(' ');
  if (!id || !brand || !what) return null;
  const count = { TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }[what.match(/\b(ONE|TWO|THREE|FOUR|FIVE)\b/)?.[1]] || 1;
  let item = what.replace(/^save\s+\$[\d.]+\s+(on|when you buy)\s+/i, '').replace(/^when you buy\s+/i, '').replace(/^any\s+/i, '').replace(/^(ONE|SIX|TWO|THREE|FOUR|FIVE)\s*(\(\d+\))?\s*/, '').replace(/^(any flavor\/variety|any|all|packs? of|boxes of|Individual)\s+/i, '').replace(/\s*\([^)]*\)?/g, '').replace(/[®™©]/g, '').replace(/[.\s]+$/, '').trim();
  if (!item.toLowerCase().includes(brand.toLowerCase().replace(/[®™©]/g, '').split(/[ '’]/)[0])) item = `${brand} ${item}`;
  return { id: 'sc-ha' + id, store: 'Hannaford', item: trim(item, 120), cat: catOf(item), label: off ? `Save ${cash(off)}` : trim(value, 40), terms: trim(`Clip it on your Hannaford account first${count > 1 ? ` · buy ${count}` : ''} · ${what}`, 170), price: null, n: 1, unit: '', off, was: null, start: null, end: exp ? `${exp[3]}-${exp[1]}-${exp[2]}` : null, img: pic(img.split('?')[0]) };
}
const clean = s => String(s || '').replace(/[®™©]/g, '').replace(/\s+/g, ' ').trim();
// Market Basket: "name|2 for $4|size|•kinds|SAVE|$1 LB.|SHARE|+ ADD TO LIST"
export function basketRow([text, img], start, end) {
  const p = text.split('|').map(s => s.trim()).filter(s => s && !/^(share|\+ add to list)$/i.test(s)), name = clean(p[0]), at = p.findIndex(s => /^(\d+ for )?\$?\d*\.?\d+\s*¢?\s*(lb\.?|ea\.?)?$/i.test(s));
  if (!name || at < 1) return null;
  const m = p[at].match(/^(?:(\d+) for )?\$?(\d*\.?\d+)\s*(¢)?\s*(lb)?/i), n = Number(m[1]) || 1, price = Number(m[2]) / (m[3] ? 100 : 1), unit = m[4] ? 'lb' : '', sv = p.findIndex(s => /^save$/i.test(s));
  const about = p.slice(at + 1, sv > 0 ? sv : undefined).map(s => /[a-z]/.test(s) ? s : s.charAt(0) + s.slice(1).toLowerCase()).join(' ').replace(/•/g, '· ');
  return { id: 'mb-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60), store: 'Market Basket', item: trim(name, 120), cat: catOf(`${name} ${about}`), label: `${n > 1 ? `${n} for ` : ''}${cash(price)}${unit && '/lb'}`, terms: trim([about, sv > 0 ? `Save ${p.slice(sv + 1).join(' ').toLowerCase()}` : ''].filter(Boolean).join(' · '), 150), price, n, unit, off: null, was: null, start, end, img: pic(img) };
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Family Dollar: "BUY 2|Save $3|Daise Products|Expires: Dec 19". Most don't say when they end: those drop off after a week.
export function familyRow([text, img], read, week) {
  const p = text.split('|').map(s => s.trim()).filter(s => s && !/^(un)?clip/i.test(s)), save = p.find(s => /^(save|get|free)/i.test(s)), buy = Number(p.find(s => /^buy \d/i.test(s))?.match(/\d+/)?.[0]) || 1, ex = p.find(s => /^Expires:/.test(s))?.match(/([A-Z][a-z]{2}) (\d+)/);
  const item = clean(p.find(s => s !== save && !/^(buy \d|expires)/i.test(s))), off = Number(save?.match(/\$(\d+(?:\.\d+)?)/)?.[1]) || null; if (!save || !item) return null;
  const mo = ex && MON.indexOf(ex[1]) + 1, yr = Number(read.slice(0, 4)) + (mo && mo < Number(read.slice(5, 7)) ? 1 : 0);
  return { id: 'sc-fd' + (img.match(/\/([^/]+?)(?:-v\d+)?\.\w+$/)?.[1] || item.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)), store: 'Family Dollar', item: trim(item, 120), cat: catOf(item), label: off ? `Save ${cash(off)}` : trim(save, 40), terms: `Clip it on your Family Dollar account first${buy > 1 ? ` · buy ${buy}` : ''}${ex ? '' : ' · no end date shown'}`, price: null, n: 1, unit: '', off, was: null, start: null, end: ex ? `${yr}-${String(mo).padStart(2, '0')}-${ex[2].padStart(2, '0')}` : week, img: pic(img) };
}
// Dollar General: digital coupons, and cash back that lands on the account afterwards
export function generalRow([id, tag, brand, sum, about, pills, , img], week) {
  const off = Number(sum.match(/\$(\d+(?:\.\d+)?)/)?.[1]) || null, d = pills.match(/(\d\d)\/(\d\d)\/(\d\d)/), back = /cash back/i.test(tag), what = clean(about), count = Number(what.match(/\((\d+)\)/)?.[1]) || 1; if (!id || !brand) return null;
  const item = back || /^Dollar General$/i.test(brand) ? clean(/^Dollar General$/i.test(brand) ? what.replace(/^.*?\b(any|on)\b\s*(participating)?\s*/i, '') : `${brand}, ${what.replace(/ only$/i, '')}`) : clean(what.replace(/^((on|off|any|when you buy|ONE|TWO|THREE|FOUR|FIVE|\(\d+\))\s*\b|\(\d+\)\s*)+/i, '').replace(/\s*\([^)]*\)?/g, '').replace(/^\d+ ct of /, '')) || clean(brand);
  return { id: 'sc-dg' + id, store: 'Dollar General', item: trim(item, 120), cat: catOf(`${brand} ${item}`), label: off ? `${back ? 'Cash back' : 'Save'} ${cash(off)}` : trim(sum, 40), terms: trim(`Clip it on your Dollar General account first${!back && count > 1 ? ` · buy ${count}` : ''}${d ? '' : ' · no end date shown'} · ${what}`, 170), price: null, n: 1, unit: '', off, was: null, start: null, end: d ? `20${d[3]}-${d[1]}-${d[2]}` : week, img: pic(img) };
}
export function readStorePages() {
  try { const t = dayOf(new Date().toISOString()); return JSON.parse(fs.readFileSync(OUT, 'utf8')).filter(s => !s.end || s.end >= t); } catch { return []; }
}
// the browser tool saves a page's result as [{type,text}], and the text is itself a JSON string
const open = f => { const t = JSON.parse(fs.readFileSync(f, 'utf8')).map(x => x.text || '').find(x => /^(\[javascript_tool[^\]]*\] )?"/.test(x)); return JSON.parse(t.match(/"(?:[^"\\]|\\.)*"/s)[0]); };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [start, end, ...files] = process.argv.slice(2), all = new Map(); let tail = null;
  const read = dayOf(new Date().toISOString()), week = dayOf(new Date(Date.now() + 7 * 864e5).toISOString()), iso = s => new Date(s + ' 12:00').toISOString();
  for (const f of files) {
    const t = open(f).trim(), tag = t.match(/^(FD|DG|MB) /)?.[1];
    if (tag) {
      const d = JSON.parse(t.slice(3)), [a, b] = tag === 'MB' ? d.dates[0].split(' - ').map(s => dayOf(iso(s))) : [];
      const rows = tag === 'MB' ? Object.values(d.all).flat().map(r => basketRow(r, a, b)) : d.a.map(r => tag === 'FD' ? familyRow(r, read, week) : generalRow(r, week));
      for (const r of rows) if (r && !all.has(r.id)) all.set(r.id, r); continue;
    }
    if (t.startsWith('IMG ')) { for (const [id, u] of JSON.parse(t.slice(4))) if (all.has(id)) all.get(id).img = pic(u); continue; } // pictures load as the page scrolls, so they come after
    const rows = t.startsWith('[') ? JSON.parse(t).map(couponRow) : t.split('\n').map(l => {
      const h = l.match(/^(\d+) ([0-9a-f-]+)$/); if (h) { tail = h; return null; }
      const [id, price, name, about, pid] = l.split('|');
      return adRow({ id: id.length <= 4 ? '105899' + id : id, price, name, about: (about || '').replace(/\bSV\b/g, 'Select Varieties'), img: tail && /^[0-9a-f]{8}$/.test(pid) ? `https://f.wishabi.net/page_pdf_images/${tail[1]}/${pid}-${tail[2]}/medium` : '' }, start, end);
    });
    for (const r of rows) if (r) all.set(r.id, r);
  }
  fs.writeFileSync(OUT, JSON.stringify([...all.values()])); const c = [...all.values()];
  const n = {}; for (const x of c) { const k = `${x.store} ${x.id.startsWith('sc-') ? 'coupons' : 'sales'}`; n[k] = (n[k] || 0) + 1; } console.log(n);
}
