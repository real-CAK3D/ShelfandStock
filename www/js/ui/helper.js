// Tote: a paper shopping bag who lives in the corner and helps, like the old desktop paperclip.
// A real 3D character (three.js): a kraft bag with rope-handle arms and little feet, a face drawn live
// (so it can make any expression), and a library of moves. It reacts to what happens in the house,
// gives tips, falls asleep when you leave it alone, and wakes up when you tap it.
// If vendor/helper/model.json names a GLB in that folder (a Tripo-made model), that body is used instead of the drawn one;
// the face, the moves and the effects stay the same.

import { state, subscribe, update } from '../store.js';
import { openSheet, esc, haptic, $ } from './dom.js';

const V = 'vendor/three/';
let T, renderer, scene, camera, rig, body, face, faceTex, faceCtx, armL, armR, footL, footR, shadow, glb = null, shadowY = -.74;
let wrap, bubble, cvs, alive = false, raf = 0;

// ---------------------------------------------------------------- faces
// eyes: round wide happy closed squint x heart star spiral dot · mouth: see MOUTHS · brow: [tilt, lift]
// tilt > 0 angry (inner ends down), < 0 worried (inner ends up); lift raises them
export const FACES = {
  neutral: { eyes: 'round', mouth: 'smile', brow: [0, 0] },
  happy: { eyes: 'round', mouth: 'grin', brow: [0, 4], blush: .5 },
  joy: { eyes: 'happy', mouth: 'laugh', brow: [-.1, 10], blush: .8 },
  laugh: { eyes: 'happy', mouth: 'laugh', brow: [0, 12], blush: .9 },
  excited: { eyes: 'wide', mouth: 'open', brow: [-.15, 14], blush: .6, pupil: .8 },
  love: { eyes: 'heart', mouth: 'grin', brow: [-.1, 8], blush: 1 },
  starstruck: { eyes: 'star', mouth: 'open', brow: [-.1, 14], blush: .6 },
  wink: { eyes: 'round', R: 'happy', mouth: 'smirk', brow: [0, 4], blush: .3 },
  proud: { eyes: 'happy', mouth: 'smile', brow: [.1, 6], blush: .4 },
  cool: { eyes: 'shades', mouth: 'smirk', brow: [0, 0] },
  smug: { eyes: 'squint', mouth: 'smirk', brow: [.15, 2] },
  surprised: { eyes: 'wide', mouth: 'o', brow: [0, 18], pupil: .7 },
  shocked: { eyes: 'wide', mouth: 'scream', brow: [-.2, 22], pupil: .5 },
  curious: { eyes: 'round', L: 'wide', mouth: 'tiny', brow: [-.1, 6], browR: [.1, 0] },
  thinking: { eyes: 'round', mouth: 'flat', brow: [.12, 2], browR: [-.1, 10], look: [.7, -.7] },
  confused: { eyes: 'round', L: 'squint', mouth: 'wavy', brow: [.15, 0], browR: [-.15, 12] },
  sleepy: { eyes: 'half', mouth: 'tiny', brow: [-.05, -2] },
  asleep: { eyes: 'closed', mouth: 'o', brow: [0, -2] },
  sad: { eyes: 'round', mouth: 'frown', brow: [-.3, 4], pupil: 1.1, look: [0, .5] },
  crying: { eyes: 'closed', mouth: 'wail', brow: [-.35, 6], blush: .3 },
  worried: { eyes: 'round', mouth: 'wavy', brow: [-.3, 8], pupil: .9 },
  nervous: { eyes: 'round', mouth: 'teeth', brow: [-.25, 6], sweat: true, pupil: .7 },
  angry: { eyes: 'squint', mouth: 'frown', brow: [.4, -2], vein: true },
  grumpy: { eyes: 'half', mouth: 'flat', brow: [.25, -4] },
  disgusted: { eyes: 'squint', R: 'half', mouth: 'yuck', brow: [.25, 0], browR: [-.2, 8], green: .5 },
  sick: { eyes: 'half', mouth: 'wavy', brow: [-.2, 2], green: 1, sweat: true },
  hungry: { eyes: 'round', mouth: 'drool', brow: [-.1, 8], look: [0, -.6] },
  silly: { eyes: 'round', R: 'squint', mouth: 'tongue', brow: [-.1, 10], blush: .5 },
  determined: { eyes: 'squint', mouth: 'flat', brow: [.3, 2] },
  dizzy: { eyes: 'spiral', mouth: 'wavy', brow: [-.1, 8] },
  embarrassed: { eyes: 'happy', mouth: 'wavy', brow: [-.2, 6], blush: 1.2, sweat: true },
  dead: { eyes: 'x', mouth: 'tongue', brow: [0, 0] },
  shy: { eyes: 'round', mouth: 'tiny', brow: [-.15, 4], blush: 1, look: [-.6, .6] },
  mischief: { eyes: 'squint', mouth: 'grin', brow: [.3, 4], look: [.6, 0] },
  sneeze: { eyes: 'closed', mouth: 'o', brow: [-.2, 14] },
};
const FACE_NAMES = { neutral: 'Just me', happy: 'Happy', joy: 'Joyful', laugh: 'Laughing', excited: 'Excited', love: 'In love', starstruck: 'Starstruck', wink: 'Wink', proud: 'Proud', cool: 'Cool', smug: 'Smug', surprised: 'Surprised', shocked: 'Shocked', curious: 'Curious', thinking: 'Thinking', confused: 'Confused', sleepy: 'Sleepy', asleep: 'Asleep', sad: 'Sad', crying: 'Crying', worried: 'Worried', nervous: 'Nervous', angry: 'Angry', grumpy: 'Grumpy', disgusted: 'Grossed out', sick: 'Queasy', hungry: 'Hungry', silly: 'Silly', determined: 'Determined', dizzy: 'Dizzy', embarrassed: 'Embarrassed', dead: 'Dramatic', shy: 'Shy', mischief: 'Up to something', sneeze: 'About to sneeze' };

const fs = { name: 'neutral', blink: 1, lookX: 0, lookY: 0, dirty: true };
const INK = '#3b2414', W = 512, H = 448;

function drawFace() {
  const f = FACES[fs.name] || FACES.neutral, c = faceCtx;
  c.clearRect(0, 0, W, H);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const look = f.look ? [f.look[0] * .6 + fs.lookX * .4, f.look[1] * .6 + fs.lookY * .4] : [fs.lookX, fs.lookY];
  if (f.green) { const g = c.createRadialGradient(256, 240, 20, 256, 240, 230); g.addColorStop(0, `rgba(120,170,60,${.3 * f.green})`); g.addColorStop(1, 'rgba(120,170,60,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  if (f.blush) for (const x of [118, 394]) { const g = c.createRadialGradient(x, 278, 4, x, 278, 52); g.addColorStop(0, `rgba(236,100,100,${.55 * Math.min(1, f.blush)})`); g.addColorStop(1, 'rgba(236,100,100,0)'); c.fillStyle = g; c.fillRect(x - 60, 220, 120, 120); }
  if (f.eyes === 'shades') shades(c); else {
    eye(c, 168, 176, f.L || f.eyes, look, f.pupil || 1, -1);
    eye(c, 344, 176, f.R || f.eyes, look, f.pupil || 1, 1);
  }
  brow(c, 168, 176, f.brow, -1); brow(c, 344, 176, f.browR || f.brow, 1);
  mouth(c, 256, 318, f.mouth);
  if (f.sweat) { c.fillStyle = '#8fd0ff'; c.strokeStyle = '#3d7fb0'; c.lineWidth = 4; c.beginPath(); c.moveTo(432, 92); c.quadraticCurveTo(462, 140, 444, 156); c.quadraticCurveTo(418, 160, 420, 132); c.closePath(); c.fill(); c.stroke(); }
  if (f.vein) { c.strokeStyle = '#d0352b'; c.lineWidth = 9; c.beginPath(); for (const [a, b, d, e] of [[410, 60, 440, 78], [452, 60, 434, 84], [412, 104, 436, 86], [452, 102, 440, 84]]) { c.moveTo(a, b); c.quadraticCurveTo((a + d) / 2 + 6, (b + e) / 2, d, e); } c.stroke(); }
  faceTex.needsUpdate = true; fs.dirty = false;
}
function eye(c, x, y, kind, [lx, ly], pupil, side) {
  const open = fs.blink;
  c.strokeStyle = INK; c.lineWidth = 9;
  const line = (pts, w = 10) => { c.lineWidth = w; c.beginPath(); pts.forEach(([a, b], i) => i ? c.lineTo(x + a, y + b) : c.moveTo(x + a, y + b)); c.stroke(); };
  if (open < .2 && !['heart', 'star', 'x', 'spiral', 'happy', 'closed'].includes(kind)) return line([[-36, 4], [0, 10], [36, 4]]);
  switch (kind) {
    case 'happy': c.lineWidth = 12; c.beginPath(); c.arc(x, y + 22, 36, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); return;
    case 'closed': c.lineWidth = 11; c.beginPath(); c.arc(x, y - 14, 36, Math.PI * .15, Math.PI * .85); c.stroke(); return;
    case 'x': line([[-30, -30], [30, 30]], 12); line([[30, -30], [-30, 30]], 12); return;
    case 'spiral': { c.lineWidth = 7; c.beginPath(); for (let a = 0; a < 14; a += .2) { const r = 3 + a * 3; c.lineTo(x + Math.cos(a * side) * r, y + Math.sin(a * side) * r); } c.stroke(); return; }
    case 'heart': { c.fillStyle = '#e8404f'; c.beginPath(); c.moveTo(x, y + 34); c.bezierCurveTo(x - 64, y - 4, x - 30, y - 56, x, y - 22); c.bezierCurveTo(x + 30, y - 56, x + 64, y - 4, x, y + 34); c.fill(); c.lineWidth = 5; c.stroke(); return; }
    case 'star': { c.fillStyle = '#ffd23f'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 20 : 46, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); c.fill(); c.lineWidth = 5; c.stroke(); return; }
    case 'squint': line([[-38, -4], [0, -12], [38, -4]], 12); c.fillStyle = INK; c.beginPath(); c.ellipse(x + lx * 8, y + 2, 13, 9, 0, 0, Math.PI * 2); c.fill(); return;
  }
  const wide = kind === 'wide', half = kind === 'half';
  const rx = wide ? 50 : 42, ry = (wide ? 60 : 50) * open * (half ? .55 : 1), cy = y + (half ? 12 : 0);
  c.fillStyle = '#fffaf0'; c.beginPath(); c.ellipse(x, cy, rx, Math.max(2, ry), 0, 0, Math.PI * 2); c.fill();
  c.save(); c.clip();
  const pr = (wide ? 15 : 21) * pupil;
  c.fillStyle = '#2a1a0e'; c.beginPath(); c.arc(x + lx * (rx - pr - 6), cy + ly * Math.max(0, ry - pr - 4), pr, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(x + lx * (rx - pr - 6) - pr * .35, cy + ly * Math.max(0, ry - pr - 4) - pr * .4, pr * .32, 0, Math.PI * 2); c.fill();
  if (half) { c.fillStyle = '#b9824a'; c.fillRect(x - rx, cy - ry - 4, rx * 2, ry * .9); }
  c.restore();
  c.lineWidth = 8; c.beginPath(); c.ellipse(x, cy, rx, Math.max(2, ry), 0, 0, Math.PI * 2); c.stroke();
  if (half) { c.lineWidth = 9; c.beginPath(); c.moveTo(x - rx, cy - ry * .1); c.lineTo(x + rx, cy - ry * .1); c.stroke(); }
}
function brow(c, x, y, [tilt, lift], side) {
  c.strokeStyle = INK; c.lineWidth = 12;
  const yy = y - 74 - lift, inner = tilt * 60;
  // outer end then inner end (the inner end sits toward the middle of the face)
  const outerX = x + 38 * side, innerX = x - 38 * side;
  c.beginPath(); c.moveTo(outerX, yy - inner * .25); c.quadraticCurveTo(x, yy - 10 - inner * .1, innerX, yy + inner); c.stroke();
}
const MOUTHS = {
  smile: c => { c.beginPath(); c.arc(256, 280, 60, Math.PI * .2, Math.PI * .8); c.stroke(); },
  grin: c => { c.fillStyle = '#5a1f1a'; c.beginPath(); c.moveTo(186, 300); c.quadraticCurveTo(256, 400, 326, 300); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.fillRect(206, 302, 100, 16); },
  laugh: c => { c.fillStyle = '#5a1f1a'; c.beginPath(); c.moveTo(176, 292); c.quadraticCurveTo(256, 430, 336, 292); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#e8737a'; c.beginPath(); c.ellipse(256, 360, 38, 18, 0, 0, Math.PI * 2); c.fill(); },
  open: c => { c.fillStyle = '#5a1f1a'; c.beginPath(); c.ellipse(256, 322, 44, 40, 0, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = '#e8737a'; c.beginPath(); c.ellipse(256, 344, 26, 12, 0, 0, Math.PI * 2); c.fill(); },
  o: c => { c.fillStyle = '#5a1f1a'; c.beginPath(); c.ellipse(256, 322, 22, 26, 0, 0, Math.PI * 2); c.fill(); c.stroke(); },
  scream: c => { c.fillStyle = '#5a1f1a'; c.beginPath(); c.ellipse(256, 332, 40, 60, 0, 0, Math.PI * 2); c.fill(); c.stroke(); },
  tiny: c => { c.beginPath(); c.arc(256, 300, 18, Math.PI * .25, Math.PI * .75); c.stroke(); },
  flat: c => { c.beginPath(); c.moveTo(212, 322); c.lineTo(300, 322); c.stroke(); },
  frown: c => { c.beginPath(); c.arc(256, 372, 54, Math.PI * 1.22, Math.PI * 1.78); c.stroke(); },
  wail: c => { c.fillStyle = '#5a1f1a'; c.beginPath(); c.moveTo(196, 350); c.quadraticCurveTo(256, 270, 316, 350); c.closePath(); c.fill(); c.stroke(); },
  wavy: c => { c.beginPath(); c.moveTo(200, 324); for (let i = 1; i <= 8; i++) c.lineTo(200 + i * 14, 324 + (i % 2 ? -10 : 8)); c.stroke(); },
  teeth: c => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(196, 300, 120, 44, 12); c.fill(); c.stroke(); c.lineWidth = 5; c.beginPath(); c.moveTo(196, 322); c.lineTo(316, 322); for (let i = 1; i < 5; i++) { c.moveTo(196 + i * 24, 300); c.lineTo(196 + i * 24, 344); } c.stroke(); },
  smirk: c => { c.beginPath(); c.moveTo(210, 318); c.quadraticCurveTo(270, 336, 306, 296); c.stroke(); },
  tongue: c => { c.beginPath(); c.arc(256, 284, 56, Math.PI * .2, Math.PI * .8); c.stroke(); c.fillStyle = '#e8737a'; c.beginPath(); c.roundRect(240, 326, 40, 44, 18); c.fill(); c.lineWidth = 6; c.stroke(); },
  yuck: c => { c.beginPath(); c.moveTo(206, 330); c.quadraticCurveTo(232, 306, 256, 326); c.quadraticCurveTo(282, 346, 306, 316); c.stroke(); c.fillStyle = '#8bc34a'; c.beginPath(); c.roundRect(262, 330, 26, 30, 12); c.fill(); },
  drool: c => { c.fillStyle = '#5a1f1a'; c.beginPath(); c.ellipse(256, 318, 46, 26, 0, 0, Math.PI); c.fill(); c.stroke(); c.fillStyle = '#9fd8ff'; c.beginPath(); c.ellipse(286, 360, 9, 18, 0, 0, Math.PI * 2); c.fill(); },
};
function mouth(c, x, y, kind) { c.strokeStyle = INK; c.lineWidth = 11; (MOUTHS[kind] || MOUTHS.smile)(c); }
function shades(c) {
  c.fillStyle = '#16120f'; c.strokeStyle = INK; c.lineWidth = 8;
  for (const x of [168, 344]) { c.beginPath(); c.roundRect(x - 62, 140, 124, 72, [10, 10, 34, 34]); c.fill(); }
  c.beginPath(); c.moveTo(230, 160); c.lineTo(282, 160); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.35)'; for (const x of [140, 316]) { c.beginPath(); c.moveTo(x, 152); c.lineTo(x + 22, 152); c.lineTo(x + 6, 196); c.lineTo(x - 14, 196); c.fill(); }
}
export function setFace(name) { if (FACES[name] && fs.name !== name) { fs.name = name; fs.dirty = true; } }

// ---------------------------------------------------------------- the body
// A crumpled kraft-paper grocery bag, built in code to match the reference photos: paper that's been
// folded and squashed (random fold lines make a height map; it bumps the surface and shades the creases),
// a zig-zag cut top, twisted paper-rope handles, origami arms and legs, and real groceries on top.
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
let CRUMPLE = null;
function crumple(N = 320) {
  if (CRUMPLE) return CRUMPLE;
  const h = new Float32Array(N * N);
  // fold lines: each one steps the paper up on one side (a crease), big ones first, then smaller wrinkles
  for (let f = 0; f < 90; f++) {
    const big = f < 18, a = rnd(0, Math.PI), nx = Math.cos(a), ny = Math.sin(a), px = rnd(0, N), py = rnd(0, N);
    const amp = (big ? rnd(.6, 1.1) : rnd(.15, .45)) * (Math.random() < .5 ? -1 : 1), w = big ? rnd(10, 22) : rnd(3, 7);
    const len = big ? 1e9 : rnd(N * .15, N * .5); // small wrinkles only run so far
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x - px, dy = y - py, d = dx * nx + dy * ny, along = Math.abs(-dx * ny + dy * nx);
      if (along > len) continue;
      const fade = big ? 1 : 1 - along / len, k = Math.tanh(d / w);
      h[y * N + x] += amp * fade * (k - (big ? 0 : Math.abs(k) * .6));
    }
  }
  let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) / (hi - lo) * 2 - 1;
  // colour: kraft brown with fibres, darker down in the creases, lighter on the ridges
  const col = document.createElement('canvas'); col.width = col.height = N; const cx = col.getContext('2d'), img = cx.createImageData(N, N);
  const nrm = document.createElement('canvas'); nrm.width = nrm.height = N; const nx2 = nrm.getContext('2d'), nimg = nx2.createImageData(N, N);
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, gx = at(x + 1, y) - at(x - 1, y), gy = at(x, y + 1) - at(x, y - 1), crease = Math.min(1, Math.hypot(gx, gy) * 4);
    const fib = (Math.random() - .5) * 12, shade = h[i] * 14 - crease * 12;
    img.data.set([201 + shade + fib, 158 + shade * .9 + fib, 106 + shade * .7 + fib * .8, 255], i * 4);
    const s = 7, l = Math.hypot(gx * s, gy * s, 1);
    nimg.data.set([(-gx * s / l * .5 + .5) * 255, (gy * s / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], i * 4);
  }
  // a few darker flecks, the way real kraft paper has them
  for (let k = 0; k < 90; k++) { const x = rnd(0, N) | 0, y = rnd(0, N) | 0, i = (y * N + x) * 4; img.data[i] -= 40; img.data[i + 1] -= 35; img.data[i + 2] -= 25; }
  cx.putImageData(img, 0, 0); nx2.putImageData(nimg, 0, 0);
  const map = new T.CanvasTexture(col); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  const normalMap = new T.CanvasTexture(nrm);
  CRUMPLE = { N, h, map, normalMap, sample: (u, v) => h[Math.min(N - 1, Math.max(0, (1 - v) * N | 0)) * N + Math.min(N - 1, Math.max(0, u * N | 0))] };
  return CRUMPLE;
}
const paper = (tint = 1) => { const c = crumple(); return new T.MeshStandardMaterial({ map: c.map, normalMap: c.normalMap, normalScale: new T.Vector2(1.4, 1.4), roughness: .95, color: new T.Color(tint, tint, tint), side: T.DoubleSide }); };
const flat = (color, rough = .8) => new T.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
// rough up the corners of a shape so it looks folded by hand rather than machined
function jitter(g, amt) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + rnd(-amt, amt), p.getY(i) + rnd(-amt, amt), p.getZ(i) + rnd(-amt, amt)); g.computeVertexNormals(); return g; }

function buildBag() {
  const c = crumple(), bag = new T.Group();
  // the paper box: front and back are the wide panels, the sides are the narrower gussets
  const W = 1, Hh = 1.2, D = .62, g = new T.BoxGeometry(W, Hh, D, 26, 32, 16);
  const p = g.attributes.position, uv = g.attributes.uv, nrm = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = [nrm.getX(i), nrm.getY(i), nrm.getZ(i)], top = y > Hh / 2 - .001;
    // crumple: push each panel in and out along its own facing, more in the middle than at the corners
    const edge = Math.min(1, Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(z), Hh / 2 - Math.abs(y)) * 14 + .35);
    const d = c.sample(uv.getX(i), uv.getY(i)) * .028 * edge;
    x += n[0] * d; y += n[1] * d; z += n[2] * d;
    // the gussets fold inward at the middle of each side, like a real grocery bag
    if (Math.abs(n[0]) > .5) x -= Math.sign(x) * (1 - Math.abs(z) / (D / 2)) * .05;
    // the cut top: a saw-tooth edge all the way round
    if (top) { const t = (Math.abs(n[0]) > .5 ? z : x) * 34; y += (Math.abs(((t % 2) + 2) % 2 - 1) - .5) * .035; }
    // a little sag and lean so it doesn't stand perfectly straight
    x += Math.sin(y * 2.4) * .012; z += Math.cos(y * 1.7) * .008;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const open = new T.MeshBasicMaterial({ visible: false });
  body = new T.Mesh(g, [paper(.86), paper(.86), open, paper(.8), paper(1), paper(.97)]);
  body.castShadow = true; bag.add(body);
  // the inside you can see down into
  const inside = new T.Mesh(new T.PlaneGeometry(W * .96, D * .92), new T.MeshStandardMaterial({ color: 0x4a3018, roughness: 1 }));
  inside.rotation.x = -Math.PI / 2; inside.position.y = .42; bag.add(inside);
  addGroceries(bag);
  // twisted paper-rope handles, one on the front panel and one on the back, standing up
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 16; const rx = cv.getContext('2d');
  rx.fillStyle = '#c49a64'; rx.fillRect(0, 0, 64, 16); rx.strokeStyle = 'rgba(90,60,30,.55)'; rx.lineWidth = 3;
  for (let i = -16; i < 80; i += 8) { rx.beginPath(); rx.moveTo(i, 0); rx.lineTo(i + 10, 16); rx.stroke(); }
  const ropeTex = new T.CanvasTexture(cv); ropeTex.wrapS = ropeTex.wrapT = T.RepeatWrapping; ropeTex.repeat.set(14, 1); ropeTex.colorSpace = T.SRGBColorSpace;
  for (const z of [.2, -.2]) {
    const curve = new T.CatmullRomCurve3([[-.2, .52, z], [-.22, .78, z * 1.05], [-.12, .98, z * 1.08], [.05, 1.02, z * 1.08], [.18, .86, z * 1.05], [.21, .52, z]].map(a => new T.Vector3(a[0], a[1], a[2])));
    bag.add(new T.Mesh(new T.TubeGeometry(curve, 48, .02, 8), new T.MeshStandardMaterial({ map: ropeTex, roughness: .9 })));
  }
  // origami arms: shoulder, upper arm, elbow, forearm and a crumpled paper fist; built for the right side, mirrored for the left
  const mkArm = s => {
    const sh = new T.Group(); sh.position.set(.5 * s, .08, .04); sh.scale.x = s;
    const up = new T.Mesh(jitter(new T.BoxGeometry(.085, .24, .09, 2, 3, 2), .008), paper(.95)); up.position.set(.03, -.11, 0); up.rotation.z = .25; sh.add(up);
    const el = new T.Group(); el.position.set(.06, -.22, 0); el.rotation.x = -1.15; el.rotation.z = -.35; sh.add(el);
    const fo = new T.Mesh(jitter(new T.BoxGeometry(.08, .2, .085, 2, 3, 2), .008), paper(.92)); fo.position.y = -.1; el.add(fo);
    const fist = new T.Mesh(jitter(new T.IcosahedronGeometry(.07, 1), .016), paper(.9)); fist.position.set(0, -.22, 0); fist.scale.set(1, 1.1, .9); el.add(fist);
    const thumb = new T.Mesh(jitter(new T.BoxGeometry(.03, .07, .03), .005), paper(.9)); thumb.position.set(-.05, -.19, .04); thumb.rotation.z = .6; el.add(thumb);
    for (const m of [up, fo, fist, thumb]) m.castShadow = true;
    bag.add(sh); return sh;
  };
  armL = mkArm(-1); armR = mkArm(1);
  // origami legs with folded-paper shoes
  const mkLeg = s => {
    const hip = new T.Group(); hip.position.set(.2 * s, -.58, .02);
    const thigh = new T.Mesh(jitter(new T.BoxGeometry(.08, .13, .08, 2, 2, 2), .007), paper(.9)); thigh.position.y = -.06; thigh.rotation.z = .08 * s; hip.add(thigh);
    const shin = new T.Mesh(jitter(new T.BoxGeometry(.075, .12, .075, 2, 2, 2), .007), paper(.9)); shin.position.set(-.01 * s, -.17, .01); shin.rotation.z = -.1 * s; hip.add(shin);
    const shoe = new T.Mesh(jitter(new T.BoxGeometry(.15, .07, .23, 3, 2, 3), .01), paper(.88)); shoe.position.set(0, -.25, .05); hip.add(shoe);
    for (const m of [thigh, shin, shoe]) m.castShadow = true;
    bag.add(hip); return hip;
  };
  footL = mkLeg(-1); footR = mkLeg(1);
  return bag;
}

// real groceries poking out of the top, like the photo: a baguette, leafy greens, a carrot, broccoli and a red onion
function addGroceries(bag) {
  const G = new T.Group(); G.position.y = .45; bag.add(G);
  // baguette: a long loaf with scored cuts and a golden crust
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const bx = cv.getContext('2d');
  const gr = bx.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#f0c27a'); gr.addColorStop(.5, '#d9954a'); gr.addColorStop(1, '#b06a28');
  bx.fillStyle = gr; bx.fillRect(0, 0, 128, 64); bx.strokeStyle = '#fbe6bd'; bx.lineWidth = 9;
  for (let i = 0; i < 4; i++) { bx.beginPath(); bx.moveTo(14 + i * 28, 20); bx.lineTo(34 + i * 28, 44); bx.stroke(); }
  for (let i = 0; i < 300; i++) { bx.fillStyle = `rgba(255,240,210,${Math.random() * .25})`; bx.fillRect(Math.random() * 128, Math.random() * 64, 1.5, 1.5); }
  const bread = new T.CanvasTexture(cv); bread.colorSpace = T.SRGBColorSpace;
  const loaf = new T.Mesh(new T.CapsuleGeometry(.085, .5, 6, 14), new T.MeshStandardMaterial({ map: bread, roughness: .85 }));
  loaf.position.set(-.27, .22, .02); loaf.rotation.z = .55; loaf.rotation.x = -.1; G.add(loaf);
  // leafy greens: crinkled leaves fanning up
  const leafMat = new T.MeshStandardMaterial({ color: 0x4f9a3a, roughness: .7, side: T.DoubleSide, flatShading: true });
  for (let i = 0; i < 7; i++) {
    const lg = new T.PlaneGeometry(.16, .26, 4, 6), lp = lg.attributes.position;
    for (let k = 0; k < lp.count; k++) { const x = lp.getX(k), y = lp.getY(k); lp.setZ(k, Math.sin(x * 40 + y * 20) * .012 + x * x * 1.5); }
    lg.computeVertexNormals();
    const leaf = new T.Mesh(lg, leafMat); leaf.position.set(-.08 + i * .03, .14 + rnd(0, .05), rnd(-.12, .1)); leaf.rotation.set(rnd(-.4, .4), rnd(0, Math.PI), rnd(-.5, .5)); G.add(leaf);
  }
  // carrot: orange root with a green top
  const carrot = new T.Mesh(new T.ConeGeometry(.045, .3, 10), flat(0xe8742a, .6)); carrot.position.set(0, .2, -.06); carrot.rotation.z = Math.PI + .15; G.add(carrot);
  for (let i = 0; i < 4; i++) { const st = new T.Mesh(new T.CylinderGeometry(.006, .006, .16), flat(0x3f8f2f)); st.position.set(.02 + i * .01, .42, -.06); st.rotation.z = -.3 + i * .2; G.add(st); }
  // broccoli: a pale stalk under a bumpy dark-green head
  const stalk = new T.Mesh(new T.CylinderGeometry(.035, .05, .16, 8), flat(0x8ab86a)); stalk.position.set(.17, .12, .02); G.add(stalk);
  const floret = flat(0x2f6b25, .9);
  for (let i = 0; i < 9; i++) { const b = new T.Mesh(jitter(new T.IcosahedronGeometry(.055, 1), .008), floret); const a = i / 9 * Math.PI * 2; b.position.set(.17 + Math.cos(a) * (i ? .06 : 0), .25 + (i ? 0 : .03), .02 + Math.sin(a) * (i ? .06 : 0)); G.add(b); }
  // red onion: glossy purple bulb with a little tip
  const onion = new T.Mesh(new T.SphereGeometry(.085, 16, 12), new T.MeshStandardMaterial({ color: 0x7a2448, roughness: .35 })); onion.scale.set(1, .92, 1); onion.position.set(.33, .14, .05); G.add(onion);
  const tip = new T.Mesh(new T.ConeGeometry(.02, .06, 6), flat(0x9a5a6a)); tip.position.set(.33, .24, .05); G.add(tip);
  G.traverse(o => { if (o.isMesh) o.castShadow = true; });
}

// ---------------------------------------------------------------- the photo puppet
// Tote's look: the real photo of the paper-bag character, cut into a body, two arms and two legs
// (vendor/helper/puppet: WebP pieces + puppet.json with where each piece sits and where it pivots).
// The pieces hang off their shoulder and hip, so the arms still wave and the legs still step.
let puppet = false;
async function buildPuppet() {
  try {
    const base = 'vendor/helper/puppet/', m = await (await fetch(base + 'puppet.json')).json(), f = m.figure;
    const k = 1.75 / (f.y1 - f.y0), cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
    const at = (px, py) => [(px - cx) * k, -(py - cy) * k];
    const load = new T.TextureLoader(), tex = {};
    await Promise.all(Object.entries(m.parts).map(async ([n, p]) => { const tx = await load.loadAsync(base + p.file); tx.colorSpace = T.SRGBColorSpace; tex[n] = tx; }));
    const bag = new T.Group();
    const piece = (n, z) => {
      const p = m.parts[n], mesh = new T.Mesh(new T.PlaneGeometry(p.w * k, p.h * k), new T.MeshBasicMaterial({ map: tex[n], transparent: true, alphaTest: .04, side: T.DoubleSide }));
      const [mx, my] = at(p.x + p.w / 2, p.y + p.h / 2);
      if (n === 'body') { mesh.position.set(mx, my, z); bag.add(mesh); return mesh; }
      const [px, py] = at(p.pivot[0], p.pivot[1]), g = new T.Group(); g.position.set(px, py, z);
      mesh.position.set(mx - px, my - py, 0); g.add(mesh); bag.add(g); return g;
    };
    footL = piece('legL', -.02); footR = piece('legR', -.02); body = piece('body', 0); armL = piece('armL', .02); armR = piece('armR', .02);
    const fc = m.face, [fx, fy] = at(fc.x, fc.y);
    addFace(bag, .03, fy, fc.w * k); face.position.x = fx;
    shadowY = -.875 - .01; puppet = true;
    return bag;
  } catch (e) { console.warn('Tote: no photo puppet', e); return null; }
}

function addFace(parent, z = .345, y = .03, w = .9) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; faceCtx = c.getContext('2d');
  faceTex = new T.CanvasTexture(c); faceTex.colorSpace = T.SRGBColorSpace; faceTex.anisotropy = 4;
  face = new T.Mesh(new T.PlaneGeometry(w, w * H / W), new T.MeshBasicMaterial({ map: faceTex, transparent: true, depthWrite: false }));
  face.position.set(0, y, z); parent.add(face); drawFace();
}

// emoji as little 3D cards (groceries in the bag, hearts, tears, Zzz, confetti…)
const emojiCache = new Map();
function emojiSprite(ch, size = .3) {
  let tex = emojiCache.get(ch);
  if (!tex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    x.font = '100px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 64, 70);
    tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; emojiCache.set(ch, tex);
  }
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.scale.set(size, size, 1); return s;
}
const parts = [];
// fx(emoji, n, how): float up, fall like tears, burst out, or rain down
function fx(ch, n = 1, how = 'float') {
  for (let i = 0; i < n; i++) {
    const s = emojiSprite(Array.isArray(ch) ? ch[i % ch.length] : ch, how === 'burst' ? .18 : .22);
    const p = { s, t: 0, life: how === 'tear' ? 1 : 1.6 + Math.random() * .6, how };
    if (how === 'tear') { s.position.set(i % 2 ? .17 : -.17, .1, .45); p.v = [0, -.6, .2]; }
    else if (how === 'burst') { s.position.set(0, .7, 0); const a = Math.random() * Math.PI * 2; p.v = [Math.cos(a) * 1.4, 1.8 + Math.random() * 1.4, Math.sin(a) * .6]; }
    else if (how === 'pop') { s.position.set(0, .7, 0); p.v = [(Math.random() - .5) * .8, 2.6, .3]; s.scale.setScalar(.34); }
    else if (how === 'drop') { s.position.set(0, 2.2, .1); p.v = [0, -2.4, 0]; s.scale.setScalar(.34); p.life = .9; }
    else { s.position.set(.35 + (Math.random() - .5) * .4, .7, .1); p.v = [(Math.random() - .5) * .3, .55, 0]; }
    scene.add(s); parts.push(p);
  }
}
function stepFx(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += dt;
    if (p.how === 'burst' || p.how === 'pop') p.v[1] -= 4.5 * dt;
    p.s.position.x += p.v[0] * dt; p.s.position.y += p.v[1] * dt; p.s.position.z += p.v[2] * dt;
    if (p.how === 'float') p.s.position.x += Math.sin(p.t * 5) * .004;
    p.s.material.opacity = Math.min(1, (p.life - p.t) * 2.5);
    if (p.t >= p.life) { scene.remove(p.s); p.s.material.dispose(); parts.splice(i, 1); }
  }
}

// ---------------------------------------------------------------- moves
// Each move: how long it runs and a pose at time t (0..dur); poses add on top of the idle breathing.
// Pose keys: x y rx ry rz sx sy aL aR fL fR (arms/feet swing in radians) look:[x,y]
const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2, bump = (t, a, b) => t < a || t > b ? 0 : Math.sin((t - a) / (b - a) * Math.PI), S = Math.sin;
export const MOVES = {
  wave: { dur: 1.8, face: 'happy', pose: t => ({ aR: -2.3 + S(t * 14) * .45, rz: -.08 * bump(t, 0, 1.8) }) },
  bigwave: { dur: 2, face: 'excited', pose: t => ({ aR: -2.4 + S(t * 14) * .5, aL: 2.4 - S(t * 14 + 1) * .5, y: Math.abs(S(t * 7)) * .08 }) },
  hop: { dur: .7, pose: t => { const k = bump(t, .1, .6); return { y: k * .35, sy: t < .12 ? 1 - bump(t, 0, .24) * .2 : 1 + k * .08, sx: t < .12 ? 1 + bump(t, 0, .24) * .12 : 1, aL: k * .9, aR: -k * .9 }; } },
  jump: { dur: 1.1, face: 'excited', pose: t => { const k = bump(t, .2, .9); return { y: k * .9, ry: ease(Math.min(1, Math.max(0, (t - .2) / .7))) * Math.PI * 2, sy: t < .2 ? 1 - bump(t, 0, .4) * .25 : 1, aL: k * 2.2, aR: -k * 2.2 }; } },
  spin: { dur: 1.2, face: 'joy', pose: t => ({ ry: ease(t / 1.2) * Math.PI * 2, aL: S(t * Math.PI / 1.2) * 1.4, aR: -S(t * Math.PI / 1.2) * 1.4 }) },
  flip: { dur: 1.3, face: 'excited', pose: t => { const k = Math.min(1, Math.max(0, (t - .25) / .8)); return { y: bump(t, .25, 1.05) * 1.1, rx: -ease(k) * Math.PI * 2, sy: t < .25 ? 1 - bump(t, 0, .5) * .25 : 1 }; } },
  nod: { dur: 1, face: 'happy', pose: t => ({ rx: S(t * 12) * .14 * bump(t, 0, 1) }) },
  shake: { dur: 1.1, face: 'worried', pose: t => ({ ry: S(t * 16) * .35 * bump(t, 0, 1.1) }) },
  dance: { dur: 3.2, face: 'joy', pose: t => ({ x: S(t * 4.4) * .18, rz: S(t * 8.8) * .14, y: Math.abs(S(t * 8.8)) * .1, aL: -1.6 + S(t * 8.8) * .9, aR: 1.6 - S(t * 8.8 + 1.5) * .9, fL: Math.max(0, S(t * 8.8)) * .5, fR: Math.max(0, -S(t * 8.8)) * .5 }) },
  wiggle: { dur: 1.2, face: 'silly', pose: t => ({ rz: S(t * 22) * .12 * bump(t, 0, 1.2), sx: 1 + S(t * 22) * .04 }) },
  shiver: { dur: 1.4, face: 'nervous', pose: t => ({ x: S(t * 70) * .015, sy: .95, aL: .5, aR: -.5 }) },
  sneeze: { dur: 1.8, pose: t => t < 1.1 ? { rx: -.25 * ease(t / 1.1), sy: 1 + t * .08, face: 'sneeze' } : { rx: .4 * bump(t, 1.1, 1.6), y: bump(t, 1.1, 1.5) * .1, face: 'surprised' }, at: { 1.15: () => fx('💨', 3, 'burst') } },
  yawn: { dur: 2.2, face: 'sleepy', pose: t => ({ sy: 1 + bump(t, .2, 1.8) * .1, aL: bump(t, .2, 1.8) * 2.4, aR: -bump(t, .2, 1.8) * 2.4, rx: -bump(t, .2, 1.8) * .12 }), at: { .5: () => setFace('asleep'), 1.6: () => setFace('sleepy') } },
  peek: { dur: 2.4, face: 'shy', pose: t => ({ y: -bump(t, 0, 2.4) * .9, sy: 1 - bump(t, .2, 2.2) * .15 }) },
  tumble: { dur: 2.4, face: 'dizzy', pose: t => t < 1 ? { rz: -ease(t) * 1.5, x: -t * .1, aL: 1, aR: 1 } : t < 1.6 ? { rz: -1.5, x: -.1, y: -.05 } : { rz: -1.5 * (1 - ease((t - 1.6) / .8)), x: -.1 * (1 - (t - 1.6) / .8), y: bump(t, 1.6, 2.4) * .2 }, at: { 1: () => fx('💫', 3, 'float') } },
  celebrate: { dur: 2.2, face: 'joy', pose: t => ({ y: Math.abs(S(t * 6)) * .45 * bump(t, 0, 2.2), aL: 2.6, aR: -2.6, rz: S(t * 12) * .08 }), at: { .1: () => fx(['🎉', '✨', '🎊', '⭐'], 10, 'burst'), 1.1: () => fx(['🎉', '✨'], 6, 'burst') } },
  point: { dur: 2.2, face: 'curious', pose: t => ({ aR: -1.4 * bump(t, 0, 2.2) * 1.4, rz: -.12 * bump(t, 0, 2.2), ry: .3 * bump(t, 0, 2.2) }) },
  sniff: { dur: 2, face: 'disgusted', pose: t => ({ rx: .18 * bump(t, 0, .9) + S(t * 30) * .02 * bump(t, 0, .9), y: -.05 * bump(t, 0, .9), ry: -.25 * bump(t, 1, 2), aR: bump(t, 1, 2) * -1.2 }), at: { 1: () => fx('💨', 2, 'float') } },
  facepalm: { dur: 2, face: 'embarrassed', pose: t => ({ aR: -2.5 * bump(t, 0, 2) * 1.2, rx: .18 * bump(t, 0, 2) }) },
  shrug: { dur: 1.6, face: 'confused', pose: t => ({ aL: 1.6 * bump(t, 0, 1.6), aR: -1.6 * bump(t, 0, 1.6), sy: 1 - .06 * bump(t, 0, 1.6), rz: .06 * bump(t, 0, 1.6) }) },
  think: { dur: 3, face: 'thinking', pose: t => ({ aR: -2 * bump(t, 0, 3) * 1.1, rz: .05 * S(t * 2), ry: -.2 * bump(t, 0, 3) }), at: { .4: () => fx('❓', 1, 'float'), 1.6: () => fx('💭', 1, 'float') } },
  pop: { dur: 1.4, face: 'surprised', pose: t => ({ sy: 1 + bump(t, 0, .35) * .2, y: bump(t, 0, .4) * .15, aL: bump(t, 0, .6) * 1.5, aR: -bump(t, 0, .6) * 1.5 }) },
  pack: { dur: 1.4, face: 'happy', pose: t => ({ sy: t > .8 ? 1 - bump(t, .8, 1.2) * .16 : 1, sx: t > .8 ? 1 + bump(t, .8, 1.2) * .1 : 1, aL: bump(t, .5, 1.1) * 1.8, aR: -bump(t, .5, 1.1) * 1.8 }) },
  stretch: { dur: 2.4, face: 'sleepy', pose: t => ({ sy: 1 + bump(t, .2, 2) * .16, sx: 1 - bump(t, .2, 2) * .06, aL: bump(t, .2, 2) * 2.9, aR: -bump(t, .2, 2) * 2.9 }) },
  march: { dur: 3, face: 'determined', pose: t => ({ fL: Math.max(0, S(t * 9)) * .6, fR: Math.max(0, -S(t * 9)) * .6, aL: S(t * 9) * .6, aR: S(t * 9) * .6, y: Math.abs(S(t * 9)) * .05, ry: S(t * 1.2) * .4 }) },
  drumroll: { dur: 2.2, face: 'excited', pose: t => ({ aL: .7 + S(t * 40) * .35, aR: -.7 - S(t * 40 + 1) * .35, x: S(t * 50) * .01 }), at: { 2: () => fx(['🥁', '✨'], 4, 'burst') } },
  bow: { dur: 2, face: 'proud', pose: t => ({ rx: .6 * bump(t, 0, 2), aL: .9 * bump(t, 0, 2), aR: -.9 * bump(t, 0, 2) }) },
  love: { dur: 2.4, face: 'love', pose: t => ({ y: Math.abs(S(t * 5)) * .08, rz: S(t * 3) * .07, aL: 1.2, aR: -1.2 }), at: { .1: () => fx('💖', 5, 'float') } },
  cry: { dur: 2.6, face: 'crying', pose: t => ({ y: -Math.abs(S(t * 10)) * .03, aL: .4, aR: -.4, rx: .1 }), at: { .2: () => fx('💧', 2, 'tear'), .9: () => fx('💧', 2, 'tear'), 1.6: () => fx('💧', 2, 'tear') } },
  fume: { dur: 2.2, face: 'angry', pose: t => ({ x: S(t * 40) * .02, sy: 1 + S(t * 6) * .03, aL: -.7, aR: .7 }), at: { .3: () => fx('💢', 1, 'float'), 1: () => fx('💨', 3, 'float') } },
  dizzy: { dur: 2.4, face: 'dizzy', pose: t => ({ rz: S(t * 5) * .22, x: S(t * 2.5) * .08 }), at: { .2: () => fx('💫', 3, 'float') } },
  sleep: { dur: 6, face: 'asleep', loop: true, pose: t => ({ sy: 1 + S(t * 1.6) * .035, rz: .12, rx: .1, aL: .2, aR: -.2 }), at: { .5: () => fx('💤', 1, 'float'), 2.5: () => fx('💤', 1, 'float'), 4.5: () => fx('💤', 1, 'float') } },
  gobble: { dur: 1.6, face: 'hungry', pose: t => ({ sy: 1 + S(t * 18) * .06 * bump(t, 0, 1.6), rx: -.1 }), at: { .2: () => fx(['🍪', '🍎'], 2, 'drop') } },
  cool: { dur: 2.2, face: 'cool', pose: t => ({ rz: -.1 * bump(t, 0, 2.2), aR: -.8 * bump(t, 0, 2.2), aL: .3, x: .05 * bump(t, 0, 2.2) }), at: { .3: () => fx('😎', 1, 'float') } },
};
const MOVE_NAMES = { wave: 'Wave', bigwave: 'Big wave', hop: 'Hop', jump: 'Jump & spin', spin: 'Spin', flip: 'Backflip', nod: 'Nod', shake: 'Shake no', dance: 'Dance', wiggle: 'Wiggle', shiver: 'Shiver', sneeze: 'Sneeze', yawn: 'Yawn', peek: 'Hide & peek', tumble: 'Fall over', celebrate: 'Celebrate', point: 'Point', sniff: 'Sniff', facepalm: 'Facepalm', shrug: 'Shrug', think: 'Think', pop: 'Pop', pack: 'Pack it in', stretch: 'Stretch', march: 'March', drumroll: 'Drumroll', bow: 'Bow', love: 'Love', cry: 'Cry', fume: 'Fume', dizzy: 'Dizzy', sleep: 'Nap', gobble: 'Snack', cool: 'Be cool' };

let act = null, actT = 0, fired = new Set(), restFace = 'neutral';
export function play(name, { face } = {}) {
  const m = MOVES[name]; if (!m || !alive) return;
  if (act?.name === 'sleep' && name !== 'sleep') setFace('surprised');
  act = { name, ...m }; actT = 0; fired = new Set();
  setFace(face || m.face || fs.name);
}

// ---------------------------------------------------------------- talking
let hideT;
export function say(text, { face, move, buttons = [], ms = 5200 } = {}) {
  if (!alive || quiet()) return;
  if (move) play(move, { face }); else if (face) setFace(face);
  bubble.innerHTML = `<p>${esc(text)}</p>${buttons.length ? `<div class="tote-btns">${buttons.map((b, i) => `<button data-tb="${i}">${esc(b.label)}</button>`).join('')}</div>` : ''}`;
  bubble.hidden = false; bubble.classList.remove('out'); void bubble.offsetWidth; bubble.classList.add('in');
  bubble.querySelectorAll('[data-tb]').forEach(el => el.onclick = e => { e.stopPropagation(); buttons[Number(el.dataset.tb)].run?.(); hush(); });
  clearTimeout(hideT); hideT = setTimeout(hush, buttons.length ? ms * 1.8 : ms);
  lastTalk = Date.now();
}
function hush() { clearTimeout(hideT); bubble.classList.remove('in'); bubble.classList.add('out'); setTimeout(() => { if (bubble.classList.contains('out')) bubble.hidden = true; }, 260); }
const quiet = () => Number(state.settings.toteQuietUntil || 0) > Date.now();

const TIPS = [
  ['Type what happened in the box up top, like “used the last of the milk”, and I’ll update the shelves.', 'point'],
  ['Things kept in two places? Link them in the Sweat Shop so the list counts both.', 'think'],
  ['The Restock run tells you what to bring up from the laundry pantry.', 'march'],
  ['Tap a door in the kitchen picture to look inside that cabinet.', 'wave'],
  ['Got a receipt? Snap it and I’ll stock everything on it.', 'pack'],
  ['Clyde has his own page now. Tell me how much he eats and I’ll watch his food.', 'love'],
  ['Long-press me to see all my faces and tricks.', 'wiggle'],
  ['Dates are easier with the label walk: one package at a time.', 'nod'],
  ['Things past their date get their own sweep card on the home screen.', 'sniff'],
  ['I learn how fast you use things, and warn you a week before they run out.', 'think'],
];
let lastTalk = 0, lastTip = -1;
function tip() { let i; do i = Math.floor(Math.random() * TIPS.length); while (i === lastTip && TIPS.length > 1); lastTip = i; say(TIPS[i][0], { move: TIPS[i][1] }); }

// what happens in the house → how Tote takes it
function onChange(why) {
  if (!alive || quiet()) return;
  wakeUp(false);
  const h = state.history?.at(-1), fresh = h && Date.now() - (h.ts || 0) < 4000;
  if (why === 'item-qty' && fresh && h.type === 'used' && h.last) {
    const name = h.name;
    return say(`Aw, the ${name} is all gone. Want it on the shopping list?`, { move: 'cry', buttons: [{ label: '🛒 Add it', run: () => import('../store.js').then(m => { m.addToList({ name, foodId: h.foodId }); play('pack'); }) }, { label: 'No thanks' }] });
  }
  if (why === 'item-qty' && fresh && h.type === 'tossed') return say(`Phew. Out it goes.`, { move: 'sniff' });
  if (why === 'item-qty' && fresh && h.type === 'used') return play(Math.random() < .5 ? 'nod' : 'hop');
  if (why === 'item-remove' && fresh && h.type === 'tossed') return say('Into the trash. Good call.', { move: 'sniff' });
  if (why === 'list-add') { const e = state.shopping.filter(x => !x.done).at(-1); if (e) { fx(e.emoji && /\p{Extended_Pictographic}/u.test(e.emoji) ? e.emoji : '🛒', 1, 'drop'); return say(`${e.name} is on the list.`, { move: 'pack' }); } }
  if (why === 'list-check') return play(Math.random() < .7 ? 'hop' : 'nod', { face: 'happy' });
  if (['list-stock', 'receipt', 'item-restock'].includes(why)) return say('Groceries! My favorite. Everything’s put away.', { move: 'celebrate' });
  if (why === 'item-add') return say('Got it. Welcome to the house!', { move: 'pack' });
  if (why === 'cooked') return say('Smells amazing in here.', { move: 'love' });
  if (why === 'pet') return say('Clyde says thanks. 🐾', { move: 'wave' });
  if (why === 'event-save') return play('think');
}

// ---------------------------------------------------------------- the loop
let last = 0, blinkAt = 2, idleSince = Date.now(), asleep = false, glance = 0, glanceT = 0;
function wakeUp(talk = true) {
  idleSince = Date.now();
  if (asleep) { asleep = false; act = null; play('stretch'); if (talk) setTimeout(() => say('Huh? Oh! I’m up, I’m up.', { face: 'embarrassed' }), 300); }
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  if (document.hidden || !wrap.isConnected || wrap.hidden) return;
  const dt = Math.min(.05, (now - last) / 1000 || .016);
  if (!act && dt < .03 && now - last < 30) return; // ~30 fps while it's just breathing
  last = now;
  const t = now / 1000;
  // blinking and glancing around
  blinkAt -= dt; if (blinkAt < 0) { fs.blink = 0; fs.dirty = true; if (blinkAt < -.12) { fs.blink = 1; blinkAt = 2 + Math.random() * 4; } }
  glanceT -= dt; if (glanceT < 0) { glance = [(Math.random() - .5) * 1.4, (Math.random() - .5) * .8]; glanceT = 1.5 + Math.random() * 3; }
  const lx = fs.lookX + (glance[0] - fs.lookX) * Math.min(1, dt * 6), ly = fs.lookY + (glance[1] - fs.lookY) * Math.min(1, dt * 6);
  if (Math.abs(lx - fs.lookX) + Math.abs(ly - fs.lookY) > .01) { fs.lookX = lx; fs.lookY = ly; fs.dirty = true; }
  // nobody's tapped in a while: yawn, then nap
  if (!asleep && !act && Date.now() - idleSince > 90e3) { play('yawn'); setTimeout(() => { if (!act || act.name === 'yawn') { asleep = true; play('sleep'); } }, 2300); idleSince = Date.now() + 1e9; }
  // the pose: idle breathing + whatever move is playing
  let P = { x: 0, y: 0, rx: 0, ry: Math.sin(t * .5) * .08, rz: 0, sx: 1, sy: 1 + Math.sin(t * 2.4) * .015, aL: .25 + Math.sin(t * 2.4) * .05, aR: -.25 - Math.sin(t * 2.4) * .05, fL: 0, fR: 0 };
  if (act) {
    actT += dt;
    for (const [k, fn] of Object.entries(act.at || {})) if (actT >= Number(k) && !fired.has(k)) { fired.add(k); fn(); }
    const q = act.pose(Math.min(actT, act.dur));
    if (q.face) setFace(q.face);
    for (const k of ['x', 'y', 'rx', 'ry', 'rz']) if (q[k] != null) P[k] += q[k];
    for (const k of ['sx', 'sy']) if (q[k] != null) P[k] *= q[k];
    for (const k of ['aL', 'aR', 'fL', 'fR']) if (q[k] != null) P[k] = q[k] + (k[0] === 'a' ? (k === 'aL' ? .1 : -.1) : 0);
    if (actT >= act.dur) { if (act.loop) { actT = 0; fired = new Set(); } else { act = null; setFace(restFace); } }
  }
  rig.position.set(P.x, P.y, 0); rig.rotation.set(P.rx, P.ry, P.rz); rig.scale.set(P.sx, P.sy, P.sx);
  if (puppet) {
    // the photo's arms rest bent across the front, so they swing less far than the drawn ones did
    armL.rotation.z = -(P.aL - .25) * .65; armR.rotation.z = -(P.aR + .25) * .65; footL.rotation.z = P.fL * .5; footR.rotation.z = -P.fR * .5;
  } else if (armL) { armL.rotation.z = -P.aL; armR.rotation.z = -P.aR; footL.rotation.x = -P.fL; footR.rotation.x = -P.fR; footL.position.y = -.58 + P.fL * .1; footR.position.y = -.58 + P.fR * .1; }
  shadow.scale.setScalar(1 - Math.min(.6, P.y * .5)); shadow.material.opacity = .28 - Math.min(.2, P.y * .15);
  stepFx(dt);
  if (fs.dirty) drawFace();
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- setup
async function maybeModel() {
  // a real model (AI-generated from a picture, saved as a GLB in vendor/helper and named in model.json) replaces the drawn bag;
  // model.json can also turn it to face forward ("turn": degrees) and say where on the front the face goes ("faceY": 0..1 up the bag)
  try {
    const r = await fetch('vendor/helper/model.json').catch(() => null); if (!r?.ok) return;
    const cfg = await r.json(), file = cfg.file; if (!file || !/^[\w.-]+\.glb$/.test(file)) return;
    const { GLTFLoader } = await import('../../' + V + 'GLTFLoader.js');
    const g = await new GLTFLoader().loadAsync('vendor/helper/' + file);
    const m = g.scene; m.rotation.y = (Number(cfg.turn) || 0) * Math.PI / 180;
    const holder = new T.Group(); holder.add(m);
    let box = new T.Box3().setFromObject(holder); const size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
    const k = 1.45 / size.y; holder.scale.setScalar(k); holder.position.set(-mid.x * k, -mid.y * k - .02, -mid.z * k);
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; if (o.material) { o.material.roughness = Math.max(.75, o.material.roughness ?? 1); o.material.metalness = 0; } } });
    const bag = rig.children[0];
    for (const o of bag.children.slice()) if (o !== face) bag.remove(o);
    bag.add(holder); glb = holder; armL = armR = footL = footR = null;
    // put the face where the front of the paper actually is: shoot a ray at the bag from in front
    holder.updateMatrixWorld(true); rig.updateMatrixWorld(true);
    const fy = -.725 + 1.45 * (Number(cfg.faceY) || .45), ray = new T.Raycaster(new T.Vector3(0, fy, 5), new T.Vector3(0, 0, -1));
    const hit = ray.intersectObject(holder, true)[0];
    box = new T.Box3().setFromObject(holder);
    face.position.set(0, fy, (hit ? hit.point.z : box.max.z) + .015);
    const w = (box.max.x - box.min.x) * (Number(cfg.faceW) || .5); face.scale.setScalar(w / .9);
    shadow.scale.setScalar(1); shadow.position.y = box.min.y + .01;
  } catch (e) { console.warn('Tote: no model body', e); }
}

export async function startHelper() {
  if (state.settings.tote === false || document.querySelector('.tote')) return;
  wrap = document.createElement('div'); wrap.className = 'tote';
  wrap.innerHTML = '<div class="tote-bubble" hidden></div><canvas aria-label="Tote, your shopping bag helper" role="button" tabindex="0"></canvas>';
  document.body.append(wrap);
  bubble = $('.tote-bubble', wrap); cvs = $('canvas', wrap);
  try {
    T = await import('../../' + V + 'three.module.min.js');
    renderer = new T.WebGLRenderer({ canvas: cvs, alpha: true, antialias: true });
  } catch (e) { console.warn('Tote: no 3D here', e); wrap.remove(); return; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(cvs.clientWidth || 120, cvs.clientHeight || 140, false);
  renderer.shadowMap.enabled = true; renderer.outputColorSpace = T.SRGBColorSpace;
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(30, (cvs.clientWidth || 120) / (cvs.clientHeight || 140), .1, 50); camera.position.set(0, .25, 5.6); camera.lookAt(0, 0, 0);
  scene.add(new T.HemisphereLight(0xfff6e6, 0x7a5636, 2.3));
  const sun = new T.DirectionalLight(0xffffff, 2.1); sun.position.set(2, 4, 3); scene.add(sun);
  shadow = new T.Mesh(new T.CircleGeometry(.62, 32), new T.MeshBasicMaterial({ color: 0x2a1708, transparent: true, opacity: .28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -.86; shadow.scale.set(1, 1, 1); scene.add(shadow);
  rig = new T.Group(); let bag = await buildPuppet(); if (!bag) { bag = buildBag(); addFace(bag); } rig.add(bag); scene.add(rig);
  shadow.position.y = shadowY;
  // keep the drawing sharp if the corner it sits in changes size
  new ResizeObserver(() => { const w = cvs.clientWidth, h = cvs.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }).observe(cvs);
  alive = true;
  await maybeModel();
  requestAnimationFrame(frame);

  // tap: a trick and a tip · hold: the menu · double tap: spin
  let downAt = 0, holdT, taps = 0, tapT;
  cvs.addEventListener('pointerdown', () => { downAt = Date.now(); holdT = setTimeout(() => { haptic(20); menu(); downAt = 0; }, 600); });
  cvs.addEventListener('pointerup', () => {
    clearTimeout(holdT); if (!downAt) return; haptic();
    if (asleep) return wakeUp();
    idleSince = Date.now(); taps++; clearTimeout(tapT);
    tapT = setTimeout(() => { if (taps > 1) play(Math.random() < .5 ? 'spin' : 'flip'); else if (bubble.hidden) tip(); else hush(); taps = 0; }, 260);
  });
  cvs.addEventListener('pointerleave', () => clearTimeout(holdT));
  cvs.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tip(); } });
  bubble.addEventListener('click', hush);
  addEventListener('pointerdown', e => { if (!wrap.contains(e.target)) idleSince = Date.now(); }, { passive: true });
  subscribe(onChange);
  addEventListener('hashchange', () => { if (Date.now() - lastTalk > 45e3 && Math.random() < .25) setTimeout(tip, 900); });
  // a hello, once a day
  const day = new Date().toDateString();
  if (state.settings.toteHello !== day) {
    const h = new Date().getHours();
    setTimeout(() => say(h < 5 ? 'Up late? Me too. Snack run?' : h < 12 ? 'Good morning! I’m Tote. Tap me for tips, hold me for tricks.' : h < 17 ? 'Hey there! Tap me for tips, hold me for tricks.' : 'Evening! Need anything for dinner?', { move: h < 5 ? 'yawn' : 'bigwave' }), 1500);
    update(s => { s.settings.toteHello = day; }, 'prefs');
  } else setTimeout(() => play('wave'), 1200);
}

export function stopHelper() { alive = false; cancelAnimationFrame(raf); renderer?.dispose(); wrap?.remove(); wrap = null; }

function menu() {
  openSheet({
    title: '🛍️ Tote',
    html: `<p class="small muted" style="margin-top:0">Tap a face or a trick to see it.</p>
      <div class="group-h">Faces · ${Object.keys(FACES).length}<span class="line"></span></div>
      <div class="row wrap" style="gap:6px">${Object.keys(FACES).map(k => `<button class="chip" data-face="${k}">${esc(FACE_NAMES[k] || k)}</button>`).join('')}</div>
      <div class="group-h">Tricks · ${Object.keys(MOVES).length}<span class="line"></span></div>
      <div class="row wrap" style="gap:6px">${Object.keys(MOVES).map(k => `<button class="chip" data-move="${k}">${esc(MOVE_NAMES[k] || k)}</button>`).join('')}</div>
      <div class="row" style="gap:8px;margin-top:14px"><button class="btn btn-ghost grow" data-quiet>🤫 Quiet for an hour</button><button class="btn btn-ghost grow" data-hide>👋 Put Tote away</button></div>
      <p class="small muted">Turn Tote back on in Settings.</p>`,
    onMount: (b, close) => {
      wrap.classList.add('tote-show'); // sit above the sheet while you pick
      b.querySelectorAll('[data-face]').forEach(x => x.onclick = () => { restFace = 'neutral'; setFace(x.dataset.face); act = null; asleep = false; clearTimeout(faceBack); faceBack = setTimeout(() => setFace('neutral'), 4000); });
      b.querySelectorAll('[data-move]').forEach(x => x.onclick = () => { asleep = x.dataset.move === 'sleep'; play(x.dataset.move); });
      $('[data-quiet]', b).onclick = () => { update(s => { s.settings.toteQuietUntil = Date.now() + 3600e3; }, 'prefs'); hush(); play('peek'); close(); };
      $('[data-hide]', b).onclick = () => { update(s => { s.settings.tote = false; }, 'prefs'); close(); play('bow'); setTimeout(stopHelper, 1600); };
    },
    onClose: () => wrap?.classList.remove('tote-show'),
  });
}
let faceBack;
