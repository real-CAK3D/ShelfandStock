// Easier to see: reading glasses (everything's text a size bigger, and bigger jars inside the fridge and
// cabinets) and a magnifying glass you drag around with your finger. Each person turns them on for
// themselves in Settings; each gets a floating button that can be dragged wherever suits them.
import { update, subscribe } from '../store.js';
import { me } from '../services/people.js';
import { haptic } from './dom.js';

export const SIZES = [[1.15, 'A bit bigger'], [1.3, 'Bigger'], [1.5, 'Big'], [1.75, 'Huge'], [2, 'Biggest']];
export const SHAPES = [['round', 'Round', '⚪'], ['square', 'Square', '⬜'], ['rect', 'Rectangle', '▭'], ['oval', 'Oval', '⬭'], ['strip', 'Reading strip', '📏']];
export const ZOOMS = [1.5, 2, 2.5, 3];
export const LENSES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']];
const DEF = { glassesBtn: false, glassesOn: false, size: 1.3, magBtn: false, shape: 'round', zoom: 2, lens: 'm' };

// ---------------------------------------------------------------- whose settings
// kept with the person (so it follows them to any phone they sign in on); before anyone signs in, on this phone
const local = () => { try { return JSON.parse(localStorage.getItem('eyes.see') || 'null') || {}; } catch { return {}; } };
export const see = () => ({ ...DEF, ...(me() ? me().prefs?.see || {} : local()) });
export function setSee(patch) {
  const next = { ...see(), ...patch }, id = me()?.id;
  if (id) update(s => { const m = s.members.find(x => x.id === id); if (m) m.prefs = { ...(m.prefs || {}), see: next }; }, 'prefs');
  else try { localStorage.setItem('eyes.see', JSON.stringify(next)); } catch { }
  apply();
}

// ---------------------------------------------------------------- reading glasses
// Every font size in the stylesheet gets a twin that's multiplied by --rg while <html> has .glasses on,
// and the jars inside the fridge and cabinets grow with it. Layout widths stay put, so screens keep their shape.
let built = false;
const splitSel = sel => { const out = []; let d = 0, cur = ''; for (const ch of sel) { if (ch === '(' || ch === '[') d++; if (ch === ')' || ch === ']') d--; if (ch === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
const scope = sel => splitSel(sel).map(p => /^html\b/.test(p) ? p.replace(/^html/, 'html.glasses') : /^:root\b/.test(p) ? p.replace(/^:root/, ':root.glasses') : `html.glasses ${p}`).join(', ');
const PX = /^(-?[\d.]+)px$/;
const JARS = /\.jar\b|\.add-jar\b/;
function rulesCSS(rules) {
  let css = '';
  for (const r of rules) {
    if (r instanceof CSSMediaRule) { const inner = rulesCSS(r.cssRules); if (inner) css += `@media ${r.conditionText}{${inner}}`; continue; }
    if (!(r instanceof CSSStyleRule)) continue;
    const st = r.style, d = [];
    const fs = st.getPropertyValue('font-size').trim(), imp = st.getPropertyPriority('font-size') ? ' !important' : '';
    if (PX.test(fs)) d.push(`font-size:calc(${fs} * var(--rg))${imp}`);
    if (JARS.test(r.selectorText)) for (const p of ['width', 'height', 'min-height']) { const v = st.getPropertyValue(p).trim(); if (PX.test(v)) d.push(`${p}:calc(${v} * var(--rg))${st.getPropertyPriority(p) ? ' !important' : ''}`); }
    if (d.length) css += `${scope(r.selectorText)}{${d.join(';')}}`;
  }
  return css;
}
function buildGlasses() {
  if (built) return; built = true;
  let css = '';
  for (const sh of document.styleSheets) { if (!/app\.css/.test(sh.href || '')) continue; try { css += rulesCSS(sh.cssRules); } catch { } }
  const tag = document.createElement('style'); tag.id = 'glasses-css'; tag.textContent = css; document.head.append(tag);
}
// font sizes written straight onto elements by the views
let mo = null, rafT = 0;
function scaleInline(on, f) {
  for (const el of document.querySelectorAll('[style*="font-size"], [data-rgfs]')) {
    if (el.closest('.mag-lens, [data-rgskip]')) continue;
    if (!on) { if (el.dataset.rgfs) { el.style.fontSize = el.dataset.rgfs; delete el.dataset.rgfs; } continue; }
    const base = el.dataset.rgfs || el.style.fontSize, m = PX.exec(base || '');
    if (!m) continue;
    el.dataset.rgfs = base; const want = `${+(m[1] * f).toFixed(2)}px`;
    if (el.style.fontSize !== want) el.style.fontSize = want;
  }
}
function glasses(on, f) {
  const root = document.documentElement;
  if (on) { buildGlasses(); root.style.setProperty('--rg', f); }
  root.classList.toggle('glasses', on);
  scaleInline(on, f);
  if (on && !mo) {
    mo = new MutationObserver(() => { if (rafT) return; rafT = requestAnimationFrame(() => { rafT = 0; const s = see(); scaleInline(s.glassesOn, s.size); }); });
    mo.observe(document.body, { childList: true, subtree: true });
  } else if (!on && mo) { mo.disconnect(); mo = null; }
}

// ---------------------------------------------------------------- the floating buttons
const btns = {};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function btnPos(kind) {
  let p = null; try { p = JSON.parse(localStorage.getItem('eyes.pos.' + kind) || 'null'); } catch { }
  const nav = document.querySelector('.tabbar')?.getBoundingClientRect().top || innerHeight;
  const def = { x: innerWidth - 66, y: Math.round(innerHeight * .38) + (kind === 'mag' ? 66 : 0) };
  const q = p && isFinite(p.x) ? p : def;
  return { x: clamp(q.x, 4, innerWidth - 60), y: clamp(q.y, 40, nav - 60) };
}
function floatBtn(kind, emoji, label, onTap) {
  const b = document.createElement('button');
  b.className = 'eye-btn'; b.dataset.eye = kind; b.setAttribute('aria-label', label); b.innerHTML = `<span>${emoji}</span>`;
  const place = () => { const p = btnPos(kind); b.style.transform = `translate(${p.x}px, ${p.y}px)`; };
  place(); addEventListener('resize', place);
  let drag = null;
  b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); const p = btnPos(kind); drag = { x0: e.clientX, y0: e.clientY, ox: p.x, oy: p.y, moved: false }; });
  b.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) > 8) { drag.moved = true; b.classList.add('dragging'); }
    if (drag.moved) { drag.x = clamp(drag.ox + dx, 4, innerWidth - 60); drag.y = clamp(drag.oy + dy, 40, innerHeight - 60); b.style.transform = `translate(${drag.x}px, ${drag.y}px)`; }
  });
  const end = () => {
    if (!drag) return; const d = drag; drag = null; b.classList.remove('dragging');
    if (d.moved) { try { localStorage.setItem('eyes.pos.' + kind, JSON.stringify({ x: d.x, y: d.y })); } catch { } return; }
    haptic(); onTap();
  };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', () => { drag = null; b.classList.remove('dragging'); });
  b.addEventListener('click', e => e.preventDefault());
  document.body.append(b);
  return b;
}
function setBtn(kind, show, on, make) {
  if (show && !btns[kind]) btns[kind] = make();
  if (!show && btns[kind]) { btns[kind].remove(); delete btns[kind]; }
  btns[kind]?.classList.toggle('on', !!on);
}

// ---------------------------------------------------------------- the magnifying glass
// A live copy of the screen, blown up inside a lens you drag with your finger. Tap inside the lens and
// the tap goes through to whatever is under that spot, so the buttons you see big still work.
let lens = null, view = null, page = null, lx = 0, ly = 0, snapT = 0, watch = null;
const lensSize = s => {
  const d = { s: 150, m: 200, l: 260 }[s.lens] || 200;
  if (s.shape === 'rect') return { w: Math.min(innerWidth - 16, Math.round(d * 1.7)), h: Math.round(d * .8) };
  if (s.shape === 'oval') return { w: Math.min(innerWidth - 16, Math.round(d * 1.45)), h: d };
  if (s.shape === 'strip') return { w: innerWidth - 12, h: Math.round(d * .55) };
  return { w: d, h: d };
};
function snap() {
  if (!lens) return;
  const src = document.body, copy = src.cloneNode(true);
  const A = src.querySelectorAll('*'), B = copy.querySelectorAll('*'), scrolls = [];
  for (let i = 0; i < A.length; i++) {
    const a = A[i], b = B[i];
    if (a.scrollTop || a.scrollLeft) scrolls.push([b, a.scrollTop, a.scrollLeft]);
    if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') { if (a.type === 'checkbox' || a.type === 'radio') b.checked = a.checked; else b.setAttribute('value', a.value); }
    else if (a.tagName === 'SELECT') b.value = a.value;
    else if (a.tagName === 'CANVAS' && a.width && a.height) { try { b.getContext('2d').drawImage(a, 0, 0); } catch { } }
  }
  copy.querySelectorAll('.mag-lens, .eye-btn, script, #glasses-css').forEach(n => n.remove());
  // ids stay: the stylesheet needs #app, and the real page comes first so lookups by id still find it
  page.replaceChildren(...copy.childNodes);
  for (const [b, t, l] of scrolls) { b.scrollTop = t; b.scrollLeft = l; }
  aim();
}
const queueSnap = (ms = 120) => { if (!lens || snapT) return; snapT = setTimeout(() => { snapT = 0; snap(); }, ms); };
function aim() {
  if (!lens) return; const s = see(), z = s.zoom, w = lens.offsetWidth, h = lens.offsetHeight;
  const cx = lx + w / 2, cy = ly + h / 2;
  lens.style.transform = `translate(${lx}px, ${ly}px)`;
  page.style.transform = `translate(${w / 2 - cx * z}px, ${h / 2 - cy * z}px) scale(${z})`;
}
function openLens() {
  if (lens) return;
  const s = see(), { w, h } = lensSize(s);
  lens = document.createElement('div');
  lens.className = `mag-lens mag-${s.shape}`; lens.style.width = w + 'px'; lens.style.height = h + 'px';
  lens.innerHTML = `<div class="mag-view"><div class="mag-page"></div></div><span class="mag-glare"></span><span class="mag-handle" aria-hidden="true"></span>`;
  view = lens.querySelector('.mag-view'); page = lens.querySelector('.mag-page');
  const bs = getComputedStyle(document.body);
  Object.assign(page.style, { width: innerWidth + 'px', height: innerHeight + 'px', font: bs.font, color: bs.color, background: bs.background });
  lx = s.shape === 'strip' ? 6 : clamp(innerWidth / 2 - w / 2, 4, innerWidth - w - 4); ly = clamp(innerHeight * .3 - h / 2, 30, innerHeight - h - 30);
  document.body.append(lens);
  let drag = null;
  lens.addEventListener('pointerdown', e => { lens.setPointerCapture(e.pointerId); drag = { x0: e.clientX, y0: e.clientY, ox: lx, oy: ly, moved: false }; });
  lens.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) > 8) { drag.moved = true; lens.classList.add('dragging'); }
    if (!drag.moved) return;
    const W = lens.offsetWidth, H = lens.offsetHeight;
    lx = see().shape === 'strip' ? 6 : clamp(drag.ox + dx, -W / 2, innerWidth - W / 2); ly = clamp(drag.oy + dy, -H / 2, innerHeight - H / 2); aim();
  });
  lens.addEventListener('pointerup', e => {
    const d = drag; drag = null; lens.classList.remove('dragging'); if (!d || d.moved) return;
    // a tap: send it to what's really under that spot of the glass
    const z = see().zoom, W = lens.offsetWidth, H = lens.offsetHeight, cx = lx + W / 2, cy = ly + H / 2;
    const x = cx + (e.clientX - cx) / z, y = cy + (e.clientY - cy) / z;
    lens.style.pointerEvents = 'none'; Object.values(btns).forEach(b => b.style.pointerEvents = 'none');
    const t = document.elementFromPoint(x, y);
    lens.style.pointerEvents = ''; Object.values(btns).forEach(b => b.style.pointerEvents = '');
    if (!t) return;
    haptic(8);
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) t.focus();
    t.click(); queueSnap(350);
  });
  lens.addEventListener('pointercancel', () => { drag = null; lens.classList.remove('dragging'); });
  watch = new MutationObserver(rs => { if (rs.some(r => !r.target.closest?.('.mag-lens, .eye-btn') && !(r.target.parentElement?.closest('.mag-lens, .eye-btn')))) queueSnap(); });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'value', 'checked'] });
  addEventListener('scroll', onScroll, true); addEventListener('resize', onScroll);
  snap();
}
const onScroll = () => queueSnap(60);
function closeLens() {
  if (!lens) return;
  watch?.disconnect(); watch = null; clearTimeout(snapT); snapT = 0;
  removeEventListener('scroll', onScroll, true); removeEventListener('resize', onScroll);
  lens.remove(); lens = view = page = null;
}
// ---------------------------------------------------------------- keep everything matching the settings
let last = '';
export function apply() {
  const s = see(), key = JSON.stringify([s, !!me()]);
  if (key === last) return; last = key;
  glasses(s.glassesBtn && s.glassesOn, s.size);
  setBtn('glasses', s.glassesBtn, s.glassesOn, () => floatBtn('glasses', '👓', 'Reading glasses', () => setSee({ glassesOn: !see().glassesOn })));
  setBtn('mag', s.magBtn, !!lens, () => floatBtn('mag', '🔍', 'Magnifying glass', () => { lens ? closeLens() : openLens(); btns.mag?.classList.toggle('on', !!lens); }));
  if (!s.magBtn) closeLens();
  else if (lens) { const keep = [lx, ly]; closeLens(); openLens(); [lx, ly] = keep; aim(); btns.mag?.classList.add('on'); }
}
export function startEyes() { apply(); subscribe(() => apply()); }
export const lensOpen = () => !!lens;
