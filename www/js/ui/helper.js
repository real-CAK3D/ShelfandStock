// Tote: a paper shopping bag who lives in the corner and helps, like the old desktop paperclip.
// A real 3D character (three.js): a kraft bag with rope-handle arms and little feet, a face drawn live
// (so it can make any expression), and a library of moves. It reacts to what happens in the house,
// gives tips, falls asleep when you leave it alone, and wakes up when you tap it.
// If vendor/helper/model.json names a GLB in that folder (a Tripo-made model), that body is used instead of the drawn one;
// the face, the moves and the effects stay the same.

import { state, subscribe, update } from '../store.js';
import { openSheet, esc, haptic, $ } from './dom.js';
import { actions } from '../router.js';
import { talkSheet } from './talk.js';
import { speak, voicePrefs } from '../services/voice.js';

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

// The face is a rig of numbers (lids, brows, pupils, jaw, lip curve…) that glide toward each expression's
// targets every frame, so expressions morph into one another instead of swapping. On top of that: blinks
// with a real lid curve, tiny eye flicks, lip-sync while he talks, and each expression's own living motion.
const INK = '#3b2414', W = 512, H = 448;
const fs = { name: 'neutral', lookX: 0, lookY: 0, dirty: true };
// what each eye shape / mouth shape means in numbers
const EYE = {
  round: {}, wide: { wide: 1 }, happy: { happy: 1 }, closed: { closed: 1 }, squint: { squint: 1 }, half: { open: .55, droop: 1 },
  heart: { heart: 1 }, star: { star: 1 }, spiral: { spiral: 1 }, x: { x: 1 }, shades: { shades: 1 },
};
const MOUTH = {
  smile: { s: .7, w: .9 }, grin: { s: 1, o: .42, teeth: .85, w: 1.05 }, laugh: { s: 1, o: .9, teeth: .5, tongue: .55, w: 1.1 },
  open: { s: .3, o: .72, r: .25, tongue: .45, w: .72 }, o: { o: .5, r: 1, w: .45 }, scream: { o: 1, r: .65, w: .7, tongue: .3 },
  tiny: { s: .55, w: .38 }, flat: { s: 0, w: .7 }, frown: { s: -.9, w: .82 }, wail: { s: -.85, o: .72, w: .9, tongue: .3 },
  wavy: { s: -.1, wave: 1, w: .8 }, teeth: { s: -.15, o: .42, teeth: 1, w: .95 }, smirk: { s: .55, k: .85, w: .75 },
  tongue: { s: .8, o: .12, out: 1, w: .85 }, yuck: { s: -.45, k: -.5, wave: .45, yuck: 1, w: .8 }, drool: { s: .45, o: .32, drool: 1, w: .75 },
};
const EYE0 = { open: 1, wide: 0, happy: 0, closed: 0, squint: 0, droop: 0, heart: 0, star: 0, spiral: 0, x: 0 };
const M0 = { s: 0, o: 0, r: 0, k: 0, w: .8, teeth: 0, tongue: 0, out: 0, wave: 0, yuck: 0, drool: 0 };
function targets(name) {
  const f = FACES[name] || FACES.neutral, eye = k => ({ ...EYE0, ...(EYE[k] || {}) });
  const L = eye(f.L || f.eyes), R = eye(f.R || f.eyes), sh = (f.eyes === 'shades') ? 1 : 0;
  const bl = f.brow || [0, 0], br = f.browR || bl;
  return { L, R, shades: sh, pupil: f.pupil || 1, bTL: bl[0], bLL: bl[1], bTR: br[0], bLR: br[1], M: { ...M0, ...(MOUTH[f.mouth] || {}) },
    blush: f.blush || 0, green: f.green || 0, sweat: f.sweat ? 1 : 0, vein: f.vein ? 1 : 0, lookX: f.look?.[0] ?? null, lookY: f.look?.[1] ?? null };
}
// the face as it is right now (eases toward targets)
const cur = targets('neutral');
let tgt = targets('neutral');
let faceKick = 0, talkUntil = 0, talkSeed = 0, blinkT = 2.5, blinkPh = -1, dbl = false, sacc = [0, 0], saccT = .6, faceT = 0;
function approach(o, t, k) { let moved = 0; for (const key in t) { if (typeof t[key] === 'object' && t[key]) { moved += approach(o[key], t[key], k); continue; } if (typeof t[key] !== 'number') continue; const d = t[key] - o[key]; if (Math.abs(d) > 1e-4) { o[key] += d * k; moved += Math.abs(d); } } return moved; }

export function setFace(name) {
  if (!FACES[name] || fs.name === name) return;
  fs.name = name; tgt = targets(name); fs.dirty = true;
  faceKick = 1;                                  // a little bounce as the expression lands
  if (Math.random() < .45 && blinkPh < 0) blinkPh = 0; // and often a blink with it
}
// he talks while his bubble is up: the mouth moves for about as long as it takes to say the words
export function talkFor(text) { talkUntil = performance.now() + Math.min(4200, 350 + String(text).length * 42); talkSeed = Math.random() * 10; }

// one step of the face: blink, flick, talk, the expression's own motion, then draw if anything changed
function faceStep(dt, t) {
  faceT += dt;
  const k = 1 - Math.exp(-dt * 13), kb = 1 - Math.exp(-dt * 9);
  let moved = approach(cur.L, tgt.L, k) + approach(cur.R, tgt.R, k) + approach(cur.M, tgt.M, k);
  for (const key of ['shades', 'pupil', 'blush', 'green', 'sweat', 'vein']) { const d = tgt[key] - cur[key]; if (Math.abs(d) > 1e-4) { cur[key] += d * k; moved += Math.abs(d); } }
  for (const key of ['bTL', 'bLL', 'bTR', 'bLR']) { const d = tgt[key] - cur[key]; if (Math.abs(d) > 1e-4) { cur[key] += d * kb; moved += Math.abs(d) * .05; } }
  // blinks: close fast, hold a beat, open a little slower; sometimes twice
  blinkT -= dt;
  if (blinkPh < 0 && blinkT < 0) { blinkPh = 0; dbl = Math.random() < .15; }
  let lid = 1;
  if (blinkPh >= 0) {
    blinkPh += dt; const c = .075, h = .045, o = .14;
    lid = blinkPh < c ? 1 - blinkPh / c : blinkPh < c + h ? 0 : blinkPh < c + h + o ? (blinkPh - c - h) / o : 1;
    lid = lid * lid * (3 - 2 * lid);
    if (blinkPh > c + h + o) { if (dbl) { dbl = false; blinkPh = 0; } else { blinkPh = -1; blinkT = 2.2 + Math.random() * 3.8; } }
    moved += 1;
  }
  // tiny eye flicks, so he never stares like a doll
  saccT -= dt; if (saccT < 0) { sacc = [(Math.random() - .5) * .14, (Math.random() - .5) * .1]; saccT = .35 + Math.random() * 1.1; moved += .1; }
  // the expression's own motion
  const live = LIVE[fs.name]; const L = { ...cur.L }, R = { ...cur.R }, M = { ...cur.M };
  let x = { blush: cur.blush, vein: cur.vein, sweatY: 0, glint: -1, spin: 0, beat: 1, drip: 0, tremble: 0, bAdd: 0 };
  if (live) { live(faceT, L, R, M, x); moved += 1; }
  // talking: the jaw opens and closes in syllables, the lips round and spread a little
  if (performance.now() < talkUntil && fs.name !== 'asleep') {
    const a = t * 13 + talkSeed, syl = Math.abs(Math.sin(a) * Math.sin(a * .37 + 1.3)) * .9 + .1;
    M.o = Math.max(M.o, .1 + .38 * syl); M.r = Math.max(M.r, .25 * (Math.sin(a * .5) * .5 + .5)); M.w *= 1 - .12 * Math.sin(a * .7);
    x.bAdd = Math.max(0, Math.sin(a * .29)) * 4; moved += 1;
  }
  if (faceKick > 0) { faceKick = Math.max(0, faceKick - dt * 3.2); moved += 1; }
  if (face) { const s = Math.abs(face.scale.y) || 1, base = face.userData.sy ?? (face.userData.sy = s); face.scale.y = base * (1 - Math.sin(faceKick * Math.PI) * .07); }
  if (moved > .002 || fs.dirty) draw(L, R, M, x, lid, t);
}

// living motion per expression (eyes/mouth/extras nudged each frame)
const LIVE = {
  laugh: (t, L, R, M) => { M.o *= .8 + .2 * Math.abs(Math.sin(t * 11)); L.happy = R.happy = 1; },
  joy: (t, L, R, M) => { M.o *= .85 + .15 * Math.sin(t * 7); },
  crying: (t, L, R, M, x) => { M.wave = .35 + .25 * Math.sin(t * 9); x.tremble = 1; },
  sad: (t, L, R, M, x) => { M.wave = .12 + .1 * Math.sin(t * 5); },
  angry: (t, L, R, M, x) => { x.vein = .75 + .25 * Math.sin(t * 9); x.bAdd = -Math.abs(Math.sin(t * 13)) * 2.5; },
  grumpy: (t, L, R, M) => { M.k = .25 * Math.sin(t * 1.3); },
  nervous: (t, L, R, M, x) => { M.o = .32 + .12 * Math.abs(Math.sin(t * 24)); x.sweatY = (t * 22) % 60; },
  sick: (t, L, R, M, x) => { M.wave = .7 + .3 * Math.sin(t * 3); x.sweatY = (t * 12) % 60; },
  sleepy: (t, L, R) => { const d = .42 + .16 * Math.sin(t * 1.4); L.open = R.open = d; },
  asleep: (t, L, R, M) => { M.o = .25 + .15 * Math.sin(t * 1.6); M.r = 1; },
  love: (t, L, R, M, x) => { x.beat = 1 + .14 * Math.max(0, Math.sin(t * 8)) * Math.max(0, Math.sin(t * 4)); },
  starstruck: (t, L, R, M, x) => { x.spin = t * 1.6; x.beat = 1 + .06 * Math.sin(t * 10); },
  dizzy: (t, L, R, M, x) => { x.spin = t * 4; M.wave = .7; },
  silly: (t, L, R, M) => { M.out = .85 + .15 * Math.sin(t * 9); M.k = .25 * Math.sin(t * 6); },
  dead: (t, L, R, M) => { M.out = 1; },
  hungry: (t, L, R, M, x) => { x.drip = (t * .7) % 1; },
  cool: (t, L, R, M, x) => { x.glint = (t * .45) % 1.6; },
  embarrassed: (t, L, R, M, x) => { x.blush = 1 + .25 * Math.sin(t * 6); x.sweatY = (t * 15) % 60; },
  shy: (t, L, R, M, x) => { x.blush = .9 + .2 * Math.sin(t * 3); },
  thinking: (t, L, R, M) => { M.k = .4 * Math.sin(t * 1.7); },
  curious: (t, L, R) => { L.wide = .6 + .4 * Math.max(0, Math.sin(t * 2)); },
  excited: (t, L, R, M) => { M.o = .6 + .15 * Math.sin(t * 10); },
  surprised: (t, L, R, M, x) => { x.beat = 1 + .05 * Math.sin(t * 14) * Math.exp(-t * 2); },
  shocked: (t, L, R, M, x) => { x.tremble = .6; },
  mischief: (t, L, R, M) => { M.k = .35 + .2 * Math.sin(t * 2.2); },
  determined: (t, L, R, M, x) => { x.bAdd = -1.5 - Math.sin(t * 2) * 1.5; },
};

// ---------------------------------------------------------------- drawing
function draw(L, R, M, x, lid, t) {
  const c = faceCtx; c.clearRect(0, 0, W, H); c.lineCap = 'round'; c.lineJoin = 'round'; fs.dirty = false;
  const lookX = (tgt.lookX ?? 0) * .6 + fs.lookX * (tgt.lookX == null ? 1 : .4) + sacc[0], lookY = (tgt.lookY ?? 0) * .6 + fs.lookY * (tgt.lookY == null ? 1 : .4) + sacc[1];
  const tr = x.tremble ? (Math.random() - .5) * 3 * x.tremble : 0;
  if (cur.green > .01) { const g = c.createRadialGradient(256, 240, 20, 256, 240, 230); g.addColorStop(0, `rgba(120,170,60,${.3 * cur.green})`); g.addColorStop(1, 'rgba(120,170,60,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  if (x.blush > .01) for (const bx of [118, 394]) { const g = c.createRadialGradient(bx, 278, 4, bx, 278, 54); g.addColorStop(0, `rgba(236,100,100,${.55 * Math.min(1.2, x.blush)})`); g.addColorStop(1, 'rgba(236,100,100,0)'); c.fillStyle = g; c.fillRect(bx - 62, 216, 124, 124); }
  const sh = cur.shades;
  c.save(); c.globalAlpha = 1 - sh;
  drawEye(c, 168 + tr, 176, L, lid, lookX, lookY, -1, x, t);
  drawEye(c, 344 + tr, 176, R, lid, lookX, lookY, 1, x, t);
  c.restore();
  if (sh > .01) drawShades(c, sh, x.glint);
  drawBrow(c, 168, 176, cur.bTL, cur.bLL + x.bAdd, -1); drawBrow(c, 344, 176, cur.bTR, cur.bLR + x.bAdd, 1);
  drawMouth(c, M, t, tr);
  if (cur.sweat > .01) { const y = 92 + x.sweatY; c.globalAlpha = cur.sweat * (1 - x.sweatY / 70); c.fillStyle = '#8fd0ff'; c.strokeStyle = '#3d7fb0'; c.lineWidth = 4; c.beginPath(); c.moveTo(432, y); c.quadraticCurveTo(462, y + 48, 444, y + 64); c.quadraticCurveTo(418, y + 68, 420, y + 40); c.closePath(); c.fill(); c.stroke(); c.globalAlpha = 1; }
  if (x.vein > .01) { c.globalAlpha = Math.min(1, x.vein); c.strokeStyle = '#d0352b'; c.lineWidth = 9; c.beginPath(); for (const [a, b, d, e] of [[410, 60, 440, 78], [452, 60, 434, 84], [412, 104, 436, 86], [452, 102, 440, 84]]) { c.moveTo(a, b); c.quadraticCurveTo((a + d) / 2 + 6, (b + e) / 2, d, e); } c.stroke(); c.globalAlpha = 1; }
  faceTex.needsUpdate = true;
}
function drawEye(c, x, y, e, lid, lx, ly, side, fx, t) {
  c.strokeStyle = INK;
  // special eyes fade in over the normal one
  const special = Math.max(e.heart, e.star, e.spiral, e.x), arcs = Math.max(e.happy, e.closed), base = (1 - special) * (1 - arcs);
  if (base > .01) {
    const wide = e.wide, open = Math.max(0, e.open * lid), sq = e.squint;
    const rx = 42 + wide * 8, ry = Math.max(1.5, (50 + wide * 10) * open * (1 - .5 * sq) * (1 - .3 * e.droop)), cy = y + e.droop * 10 + sq * 4;
    c.save(); c.globalAlpha *= base;
    c.fillStyle = '#fffaf0'; c.beginPath(); c.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2); c.fill();
    c.save(); c.clip();
    const pr = (wide ? 21 - 6 * wide : 21) * cur.pupil * (fx.beat || 1), px = x + lx * (rx - pr - 6), py = cy + ly * Math.max(0, ry - pr - 4);
    c.fillStyle = '#2a1a0e'; c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.arc(px - pr * .35, py - pr * .4, pr * .32, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(px + pr * .3, py + pr * .3, pr * .13, 0, Math.PI * 2); c.fill();
    c.restore();
    c.lineWidth = 8; c.beginPath(); c.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2); c.stroke();
    if (e.droop > .05 || sq > .05) { c.lineWidth = 9; c.beginPath(); c.moveTo(x - rx, cy - ry * .15); c.quadraticCurveTo(x, cy - ry * (.15 + .25 * sq), x + rx, cy - ry * .15); c.stroke(); }
    c.restore();
  }
  if (arcs > .01) {
    c.save(); c.globalAlpha *= arcs * (1 - special); c.lineWidth = 12;
    if (e.happy >= e.closed) { c.beginPath(); c.arc(x, y + 22, 36, Math.PI * 1.12, Math.PI * 1.88); c.stroke(); }
    else { c.beginPath(); c.arc(x, y - 14, 36, Math.PI * .15, Math.PI * .85); c.stroke(); }
    c.restore();
  }
  if (special > .01) {
    c.save(); c.globalAlpha *= special; c.translate(x, y);
    if (e.heart > .5) { const s = fx.beat || 1; c.scale(s, s); c.fillStyle = '#e8404f'; c.beginPath(); c.moveTo(0, 34); c.bezierCurveTo(-64, -4, -30, -56, 0, -22); c.bezierCurveTo(30, -56, 64, -4, 0, 34); c.fill(); c.lineWidth = 5; c.stroke(); c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.ellipse(-20, -14, 9, 5, -.6, 0, Math.PI * 2); c.fill(); }
    else if (e.star > .5) { c.rotate(fx.spin * side); const s = fx.beat || 1; c.scale(s, s); c.fillStyle = '#ffd23f'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 20 : 46, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); c.lineWidth = 5; c.stroke(); }
    else if (e.spiral > .5) { c.rotate(fx.spin * side); c.lineWidth = 7; c.beginPath(); for (let a = 0; a < 14; a += .2) { const r = 3 + a * 3; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke(); }
    else { c.lineWidth = 12; c.beginPath(); c.moveTo(-30, -30); c.lineTo(30, 30); c.moveTo(30, -30); c.lineTo(-30, 30); c.stroke(); }
    c.restore();
  }
}
function drawBrow(c, x, y, tilt, lift, side) {
  c.strokeStyle = INK; c.lineWidth = 12;
  const yy = y - 74 - lift, inner = tilt * 60, outerX = x + 38 * side, innerX = x - 38 * side;
  c.beginPath(); c.moveTo(outerX, yy - inner * .25); c.quadraticCurveTo(x, yy - 10 - inner * .1, innerX, yy + inner); c.stroke();
}
// the mouth from numbers: smile curve s, jaw open o, roundness r, smirk k, width w, teeth, tongue, tongue out, wobble
function drawMouth(c, M, t, tr) {
  const cx = 256 + tr, cy = 318, Wd = (64 * M.w) * (1 - M.r) + 24 * M.r, N = 24;
  const base = u => cy + M.s * 20 * (1 - u * u) - M.s * 6 - M.k * 14 * u + M.wave * 7 * Math.sin(u * 9 + t * 6);
  const upper = u => base(u) - M.o * (10 * (1 - u * u) * (1 - M.r) + 26 * M.r * Math.sqrt(Math.max(0, 1 - u * u)));
  const lower = u => base(u) + M.o * (62 * Math.pow(Math.max(0, 1 - u * u), .7) * (1 - M.r * .35) + 24 * M.r * Math.sqrt(Math.max(0, 1 - u * u)));
  c.strokeStyle = INK; c.lineWidth = 11;
  if (M.o < .04) {
    c.beginPath(); for (let i = 0; i <= N; i++) { const u = -1 + 2 * i / N; i ? c.lineTo(cx + u * Wd, base(u)) : c.moveTo(cx + u * Wd, base(u)); } c.stroke();
  } else {
    const path = () => { c.beginPath(); for (let i = 0; i <= N; i++) { const u = -1 + 2 * i / N; i ? c.lineTo(cx + u * Wd, upper(u)) : c.moveTo(cx + u * Wd, upper(u)); } for (let i = N; i >= 0; i--) { const u = -1 + 2 * i / N; c.lineTo(cx + u * Wd, lower(u)); } c.closePath(); };
    path(); c.fillStyle = '#5a1f1a'; c.fill();
    c.save(); path(); c.clip();
    if (M.teeth > .02) { c.fillStyle = `rgba(255,255,255,${Math.min(1, M.teeth)})`; c.fillRect(cx - Wd, upper(0) - 4, Wd * 2, 10 + 12 * M.teeth); }
    if (M.tongue > .02) { c.fillStyle = '#e8737a'; c.beginPath(); c.ellipse(cx, lower(0) - 6, Wd * .55, 6 + 16 * M.tongue * M.o, 0, 0, Math.PI * 2); c.fill(); }
    c.restore();
    path(); c.stroke();
  }
  if (M.out > .02) { const y = base(0) + 2; c.fillStyle = '#e8737a'; c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.roundRect(cx - 20, y, 40, 10 + 36 * M.out, [4, 4, 18, 18]); c.fill(); c.stroke(); c.lineWidth = 3; c.beginPath(); c.moveTo(cx, y + 6); c.lineTo(cx, y + 6 + 22 * M.out); c.stroke(); }
  if (M.yuck > .02) { c.fillStyle = `rgba(139,195,74,${M.yuck})`; c.beginPath(); c.roundRect(cx + Wd * .2, base(.3) + 8, 26, 30, 12); c.fill(); }
  if (M.drool > .02) { const len = 14 + 26 * ((t * .7) % 1); c.fillStyle = `rgba(159,216,255,${M.drool})`; c.beginPath(); c.ellipse(cx + Wd * .55, base(.55) + 10 + len / 2, 8, len / 2, 0, 0, Math.PI * 2); c.fill(); }
}
function drawShades(c, a, glint) {
  c.save(); c.globalAlpha = a; c.fillStyle = '#16120f'; c.strokeStyle = INK; c.lineWidth = 8;
  for (const sx of [168, 344]) { c.beginPath(); c.roundRect(sx - 62, 140, 124, 72, [10, 10, 34, 34]); c.fill(); }
  c.beginPath(); c.moveTo(230, 160); c.lineTo(282, 160); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.3)'; for (const sx of [140, 316]) { c.beginPath(); c.moveTo(sx, 152); c.lineTo(sx + 22, 152); c.lineTo(sx + 6, 196); c.lineTo(sx - 14, 196); c.fill(); }
  if (glint >= 0 && glint <= 1) { const gx = 100 + glint * 320; c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.moveTo(gx, 142); c.lineTo(gx + 16, 142); c.lineTo(gx - 10, 210); c.lineTo(gx - 26, 210); c.fill(); }
  c.restore();
}
function drawFace() { draw({ ...cur.L }, { ...cur.R }, { ...cur.M }, { blush: cur.blush, vein: cur.vein, sweatY: 0, glint: -1, spin: 0, beat: 1, drip: 0, tremble: 0, bAdd: 0 }, 1, 0); }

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
      const p = m.parts[n], mesh = new T.Mesh(new T.PlaneGeometry(p.w * k, p.h * k), new T.MeshBasicMaterial({ map: tex[n], transparent: true, alphaTest: .04, side: T.DoubleSide, depthWrite: n === 'body' }));
      // always legs, bag, arms: an arm drawn before the bag left a light outline around itself
      mesh.renderOrder = n === 'body' ? 1 : n[0] === 'a' ? 2 : 0;
      const [mx, my] = at(p.x + p.w / 2, p.y + p.h / 2);
      if (n === 'body') { mesh.position.set(mx, my, z); bag.add(mesh); return mesh; }
      const [px, py] = at(p.pivot[0], p.pivot[1]), g = new T.Group(); g.position.set(px, py, z);
      mesh.position.set(mx - px, my - py, 0); g.add(mesh); bag.add(g); return g;
    };
    footL = piece('legL', -.02); footR = piece('legR', -.02); body = piece('body', 0); armL = piece('armL', .02); armR = piece('armR', .02);
    const fc = m.face, [fx, fy] = at(fc.x, fc.y);
    addFace(bag, .03, fy, fc.w * k); face.renderOrder = 3; face.position.x = fx;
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
  pointL: { dur: 2.2, face: 'curious', pose: t => ({ aL: 1.4 * bump(t, 0, 2.2) * 1.4, rz: .12 * bump(t, 0, 2.2), ry: -.3 * bump(t, 0, 2.2) }) },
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
const MOVE_NAMES = { wave: 'Wave', bigwave: 'Big wave', hop: 'Hop', jump: 'Jump & spin', spin: 'Spin', flip: 'Backflip', nod: 'Nod', shake: 'Shake no', dance: 'Dance', wiggle: 'Wiggle', shiver: 'Shiver', sneeze: 'Sneeze', yawn: 'Yawn', peek: 'Hide & peek', tumble: 'Fall over', celebrate: 'Celebrate', point: 'Point', pointL: 'Point left', sniff: 'Sniff', facepalm: 'Facepalm', shrug: 'Shrug', think: 'Think', pop: 'Pop', pack: 'Pack it in', stretch: 'Stretch', march: 'March', drumroll: 'Drumroll', bow: 'Bow', love: 'Love', cry: 'Cry', fume: 'Fume', dizzy: 'Dizzy', sleep: 'Nap', gobble: 'Snack', cool: 'Be cool' };

let act = null, actT = 0, fired = new Set(), restFace = 'neutral';
export function play(name, { face } = {}) {
  const m = MOVES[name]; if (!m || !alive) return;
  if (act?.name === 'sleep' && name !== 'sleep') setFace('surprised');
  act = { name, ...m }; actT = 0; fired = new Set();
  setFace(face || m.face || fs.name);
}

// ---------------------------------------------------------------- talking
// Tote's speech bubble sits beside him and moves to whichever side has room, away from whatever he's showing you.
let hideT, pinned = false, avoid = null;
export function say(text, { title, face, move, buttons = [], ms = 5200, keep = false, urgent = false, near = null, tour = false } = {}) {
  if (!alive || (guiding && !tour)) return; // during a walkthrough only the walkthrough talks: anything else would take its Next button away
  if ((quiet() || hidden) && !urgent && !keep) return;
  if (hidden) popOut();
  if (move) play(move, { face }); else if (face) setFace(face);
  avoid = near;
  bubble.innerHTML = `${title ? `<b class="tote-title">${esc(title)}</b>` : ''}<p>${esc(text)}</p>${buttons.length ? `<div class="tote-btns">${buttons.map((b, i) => `<button type="button" data-tb="${i}" class="${b.primary ? 'pri' : ''}">${esc(b.label)}</button>`).join('')}</div>` : ''}`;
  bubble.hidden = false; bubble.classList.remove('out'); void bubble.offsetWidth; bubble.classList.add('in');
  bubble.querySelectorAll('[data-tb]').forEach(el => el.onclick = e => { e.stopPropagation(); haptic(); const b = buttons[Number(el.dataset.tb)]; if (!b.stay) hush(); b.run?.(); });
  pinned = keep; clearTimeout(hideT); if (!keep) hideT = setTimeout(hush, buttons.length ? Math.max(ms * 2, 11000) : ms);
  lastTalk = Date.now(); placeBubble(); talkFor(text); if (voicePrefs().when === 'all' && !muted) speak(title ? `${title}. ${text}` : text);
}
function hush() {
  clearTimeout(hideT); pinned = false;
  bubble.classList.remove('in'); bubble.classList.add('out');
  setTimeout(() => { if (!bubble.classList.contains('out')) return; bubble.hidden = true; if (poppedOut && !guiding) duckBack(); }, 260);
}
const quiet = () => Number(state.settings.toteQuietUntil || 0) > Date.now();
const pick = a => a[Math.floor(Math.random() * a.length)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- where he stands
const SZ = { w: 112, h: 132 };
let peek, custom = false;
const navTop = () => document.querySelector('.tabbar')?.getBoundingClientRect().top || innerHeight;
function savedPos() { try { const p = JSON.parse(localStorage.getItem('tote.pos') || 'null'); return p && isFinite(p.x) && isFinite(p.y) ? p : null; } catch { return null; } }
function home() { const p = savedPos(); return p ? { x: clamp(p.x, 2, innerWidth - SZ.w - 2), y: clamp(p.y, 50, navTop() - SZ.h - 4) } : { x: 4, y: navTop() - SZ.h - 6 }; }
// which way he faces: -1 = mirrored (facing right), 1 = as photographed (facing left)
let facing = 1;
function setFacing(dir) {
  if (dir === facing || !rig?.children[0]) return; facing = dir;
  const bag = rig.children[0]; bag.scale.x = Math.abs(bag.scale.x) * dir;
  if (face) face.scale.x = Math.abs(face.scale.x) * dir; // keep the face itself un-mirrored so it reads right and looks at you
}
function moveTo(x, y, { instant = false } = {}) {
  x = clamp(x, 2, innerWidth - SZ.w - 2); y = clamp(y, 44, innerHeight - SZ.h - 2);
  wrap.classList.toggle('tote-moving', !instant);
  Object.assign(wrap.style, { left: x + 'px', top: y + 'px', bottom: 'auto' });
  if (peek) peek.classList.toggle('right', x + SZ.w / 2 > innerWidth / 2);
  setFacing(x + SZ.w / 2 < innerWidth / 2 ? -1 : 1);
  if (!bubble.hidden) setTimeout(placeBubble, instant ? 0 : 720);
}
export function goHome() { moveTo(home().x, home().y); }
// the bubble goes above or below him (whichever has room and doesn't cover the thing he's pointing at), kept on screen
function placeBubble() {
  if (bubble.hidden) return;
  const w = wrap.getBoundingClientRect(), bw = bubble.offsetWidth, bh = bubble.offsetHeight;
  const right = w.left + SZ.w / 2 > innerWidth / 2;
  let left = right ? SZ.w - 40 - bw : 40; left = clamp(left, 6 - w.left, innerWidth - 6 - w.left - bw);
  const above = { top: w.top - bh + 14, bottom: w.top + 14 }, below = { top: w.bottom - 10, bottom: w.bottom - 10 + bh };
  const fits = r => r.top > 8 && r.bottom < innerHeight - 8;
  const hits = r => avoid && r.bottom > avoid.top && r.top < avoid.bottom && w.left + left < avoid.right && w.left + left + bw > avoid.left;
  let useAbove = fits(above) && !hits(above) ? true : fits(below) && !hits(below) ? false : fits(above);
  Object.assign(bubble.style, { left: left + 'px', right: 'auto', top: useAbove ? 'auto' : (SZ.h - 10) + 'px', bottom: useAbove ? (SZ.h - 14) + 'px' : 'auto' });
  bubble.classList.toggle('from-right', right); bubble.classList.toggle('below', !useAbove);
}

// ---------------------------------------------------------------- hiding and calling him back
let hidden = false, poppedOut = false;
function setHidden(v, { save = true } = {}) {
  hidden = v; wrap.classList.toggle('tote-hidden', v); peek.hidden = !v;
  if (save) { try { localStorage.setItem('tote.hidden', v ? '1' : ''); } catch { } }
}
const wantsHidden = () => { try { return localStorage.getItem('tote.hidden') === '1'; } catch { return false; } };
export function hideTote() { hush(); play('peek'); setTimeout(() => { setHidden(true); goHome(); }, 700); }
export function callTote() { poppedOut = false; setHidden(false); wakeUp(false); play('pop'); setTimeout(() => quickMenu(pick(['You called? 👋', 'I’m here! What do you need?', 'Ta-da! How can I help?'])), 350); }
// something needs you while he's tucked away: he pops up, says it, and ducks back down after
function popOut() { poppedOut = true; setHidden(false, { save: false }); play('pop'); }
function duckBack() { setTimeout(() => { if (bubble.hidden && !guiding && poppedOut && wantsHidden()) { poppedOut = false; play('peek'); setTimeout(() => setHidden(true, { save: false }), 600); } }, 1800); }

// ---------------------------------------------------------------- what he says when you tap him
const TIPS = [
  ['Tell me what happened, like “used the last of the milk” or “need eggs”, and I’ll do it.', 'point'],
  ['Not having coffee this week? Tell me, and I won’t say to buy any.', 'nod'],
  ['Ask me what you can make with chicken, or with whatever’s here.', 'gobble'],
  ['Things kept in two places? Link them in the Sweat Shop so the list counts both.', 'think'],
  ['The Restock run tells you what to bring up from the laundry pantry.', 'march'],
  ['Tap a door in the kitchen picture to look inside that cabinet.', 'wave'],
  ['Got a receipt? Snap it and I’ll stock everything on it.', 'pack'],
  ['Clyde has his own page. Tell me how much he eats and I’ll watch his food.', 'love'],
  ['Drag me anywhere you like. Drop me at the bottom and I’ll hide.', 'wiggle'],
  ['Dates are easier with the label walk: one package at a time.', 'nod'],
  ['Things past their date get their own sweep card on the home screen.', 'sniff'],
  ['I learn how fast you use things, and warn you a week before they run out.', 'think'],
  ['Tap me and pick Talk to me. Hold me down for my faces and tricks.', 'bow'],
];
let lastTalk = 0, lastTip = -1, muted = false;
function tip() { let i; do i = Math.floor(Math.random() * TIPS.length); while (i === lastTip && TIPS.length > 1); lastTip = i; say(TIPS[i][0], { move: TIPS[i][1], keep: false, urgent: true }); }
function quickMenu(greet) {
  say(greet || pick(['Hi! What can I do for you?', 'Need a hand?', 'What did we use up?']), { move: 'wave', urgent: true, ms: 9000, buttons: [
    { label: '💬 Talk to me', primary: true, run: () => talkSheet() },
    { label: '🧭 Show me around', run: () => screenTour() },
    { label: '❓ What’s this?', run: () => document.querySelector('[data-act=help]')?.click() },
    { label: '👩‍🍳 Cook', run: () => talkSheet('let’s cook') },
    { label: '⚙️ More', run: () => menu() },
    { label: '💡 Tip', run: tip },
    { label: '🙈 Hide', run: hideTote },
  ] });
}

// what happens in the house → how Tote takes it. Little things only show when he's out; important ones pop him out.
function onChange(why) {
  if (!alive || quiet() || guiding || muted) return;
  wakeUp(false);
  const h = state.history?.at(-1), fresh = h && Date.now() - (h.ts || 0) < 4000;
  if (why === 'item-qty' && fresh && h.type === 'used' && h.last) {
    const name = h.name;
    return say(`Aw, the ${name} is all gone. Want it on the shopping list?`, { move: 'cry', urgent: true, buttons: [{ label: '🛒 Add it', primary: true, run: () => import('../store.js').then(m => { m.addToList({ name, foodId: h.foodId }); play('pack'); }) }, { label: 'No thanks' }] });
  }
  if (why === 'item-qty' && fresh && h.type === 'tossed') return say('Phew. Out it goes.', { move: 'sniff' });
  if (why === 'item-qty' && fresh && h.type === 'used') return hidden ? null : play(Math.random() < .5 ? 'nod' : 'hop');
  if (why === 'item-remove' && fresh && h.type === 'tossed') return say('Into the trash. Good call.', { move: 'sniff' });
  if (why === 'list-add') { const e = state.shopping.filter(x => !x.done).at(-1); if (e && !hidden) { fx(e.emoji && /\p{Extended_Pictographic}/u.test(e.emoji) ? e.emoji : '🛒', 1, 'drop'); return say(`${e.name} is on the list.`, { move: 'pack' }); } }
  if (why === 'list-check') return hidden ? null : play(Math.random() < .7 ? 'hop' : 'nod', { face: 'happy' });
  if (['list-stock', 'receipt', 'item-restock'].includes(why)) return say('Groceries! My favorite. Everything’s put away.', { move: 'celebrate', urgent: why !== 'item-restock' });
  if (why === 'item-add') return say('Got it. Welcome to the house!', { move: 'pack' });
  if (why === 'cooked') return say('Smells amazing in here.', { move: 'love' });
  if (why === 'pet') return say('Clyde says thanks. 🐾', { move: 'wave' });
  if (why === 'event-save') return hidden ? null : play('think');
}

// ---------------------------------------------------------------- showing you things
// He hops over next to the thing, points at it, and explains. A spotlight dims everything else during a walkthrough.
let guiding = false, endGuide = null;
function spotNear(r) {
  if (!r) return { x: innerWidth / 2 - SZ.w / 2, y: innerHeight * .42 };
  const cx = clamp(r.left + r.width / 2 - SZ.w / 2 + (r.left + r.width / 2 > innerWidth / 2 ? -40 : 40), 2, innerWidth - SZ.w - 2);
  const bottomRoom = navTop() - r.bottom, topRoom = r.top - 50;
  if (r.height > innerHeight * .55) return { x: r.left + r.width / 2 > innerWidth / 2 ? 4 : innerWidth - SZ.w - 4, y: navTop() - SZ.h - 6 }; // a huge target: stand in a corner
  if (bottomRoom > SZ.h + 10) return { x: cx, y: r.bottom + 6 };
  if (topRoom > SZ.h + 10) return { x: cx, y: r.top - SZ.h - 6 };
  return { x: r.left > SZ.w + 10 ? r.left - SZ.w - 6 : Math.min(innerWidth - SZ.w - 2, r.right + 6), y: clamp(r.top + r.height / 2 - SZ.h / 2, 50, navTop() - SZ.h - 4) };
}
function pointAt(r) {
  if (!r) return play('bigwave');
  const w = wrap.getBoundingClientRect(), dx = (r.left + r.width / 2) - (w.left + SZ.w / 2), dy = (r.top + r.height / 2) - (w.top + SZ.h / 2);
  glance = [clamp(dx / 200, -1, 1), clamp(dy / 200, -1, 1)]; glanceT = 1.3; // a look at it, then back at you while he explains
  play((dx > 0) !== (facing < 0) ? 'point' : 'pointL', { face: 'curious' });
}
const visibleRect = el => { if (!el?.isConnected) return null; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 ? r : null; };
async function showEl(el) {
  if (!el) return null;
  let r = visibleRect(el); if (!r) return null;
  if (r.top < 60 || r.bottom > navTop() - 10) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); await sleep(420); r = visibleRect(el); }
  return r;
}
export async function explain(el, title, body) {
  if (!alive || guiding) return;
  setHidden(false, { save: false }); poppedOut = wantsHidden();
  const r = await showEl(el), s = spotNear(r);
  hush(); moveTo(s.x, s.y); play('hop'); await sleep(700); pointAt(r);
  say(body, { title, keep: true, urgent: true, near: r, buttons: [{ label: 'Got it 👍', primary: true, run: () => { if (!document.body.classList.contains('help-mode')) goHome(); } }] });
}
export async function guide(steps, { onEnd } = {}) {
  if (!alive || guiding || !steps.length) return false;
  guiding = true; setHidden(false, { save: false }); wakeUp(false);
  const blocker = Object.assign(document.createElement('div'), { className: 'tour-blocker' });
  const hole = Object.assign(document.createElement('div'), { className: 'tour-hole' });
  document.body.append(blocker, hole); wrap.classList.add('tote-guide'); document.body.classList.add('tour-on');
  let i = 0, busy = false, over = false, fails = 0;
  // if a step ever loses its bubble, put it back, so the screen can't stay locked with nothing to tap
  let gone = 0; const watch = setInterval(() => { if (busy || document.hidden) { gone = 0; return; } const ok = !bubble.hidden && bubble.classList.contains('in') && bubble.querySelector('[data-tb]'); gone = ok ? 0 : gone + 1; if (gone >= 2) { gone = 0; show(); } }, 900);
  const end = done => {
    if (over) return; over = true; clearInterval(watch); endGuide = null;
    blocker.remove(); hole.remove(); wrap.classList.remove('tote-guide'); guiding = false; hush(); goHome(); document.body.classList.remove('tour-on');
    if (done) { play('celebrate'); } else play('bow');
    if (wantsHidden()) { poppedOut = true; duckBack(); }
    onEnd?.(done);
  };
  endGuide = () => end(false);
  const show = async () => {
    if (busy || over) return; busy = true;
    try { await step(); } catch (e) { console.warn('tour', e); if (++fails > 2) end(false); } finally { busy = false; }
  };
  const step = async () => {
    const s = steps[i];
    if (s.view && actions.current?.() !== s.view) { actions.go(s.view); await sleep(420); }
    const el = s.el?.isConnected ? s.el : s.sel ? document.querySelector(s.sel) : null;
    const r = await showEl(el);
    if (r) { const pad = 8; Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px', opacity: 1, borderRadius: getComputedStyle(el).borderRadius === '50%' ? '50%' : '18px' }); }
    else Object.assign(hole.style, { left: '50%', top: '45%', width: '0px', height: '0px' });
    hush(); const sp = spotNear(r); moveTo(sp.x, sp.y); play(i === 0 ? 'bigwave' : 'hop'); await sleep(720);
    if (over) return;
    if (r) pointAt(r); else play(i === steps.length - 1 ? 'celebrate' : 'wave');
    const last = i === steps.length - 1;
    say(s.body, { title: `${s.title}  ·  ${i + 1}/${steps.length}`, keep: true, urgent: true, near: r, tour: true, buttons: [
      ...(i > 0 ? [{ label: '◀ Back', stay: true, run: () => { i--; show(); } }] : []),
      { label: last ? 'Done 🎉' : 'Next ▶', primary: true, stay: !last, run: () => { if (last) end(true); else { i++; show(); } } },
      ...(!last ? [{ label: 'Skip', run: () => end(false) }] : []),
    ] });
  };
  show();
  return true;
}
// a walkthrough of whatever screen you're on, built from the help notes for the things that are actually showing
export async function screenTour() {
  const { HELP, VIEW_HELP } = await import('./help.js');
  const v = actions.current?.() || 'kitchen', seen = new Set(), found = [];
  for (const [sel, title, body] of HELP) {
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el) || el.closest('.tote, .tote-peek, .sheet, .help-banner')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || r.right < 0 || r.left > innerWidth || r.top + scrollY > innerHeight * 2.2) continue;
      if (el.closest('.tabbar') && !el.classList.contains('on') && !el.matches(`[data-v=${v}]`)) continue;
      const text = sel === '[data-act=help]' ? 'Tap ? and then tap anything on screen. I’ll hop over and tell you what it is.' : body;
      seen.add(el); found.push({ el, title, body: text, y: r.top + scrollY }); break;
    }
  }
  found.sort((a, b) => a.y - b.y);
  const [vt, vb] = VIEW_HELP[v] || VIEW_HELP.kitchen;
  return guide([{ title: vt, body: vb }, ...found.slice(0, 8).map(f => ({ el: f.el, title: f.title, body: f.body }))]);
}
// answers: the help notes, the tour stops and the tips, ranked by how many of your words they share
async function ask(q) {
  const [{ HELP }, { STEPS }] = await Promise.all([import('./help.js'), import('./tour.js')]);
  const words = String(q).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !['the', 'and', 'how', 'what', 'where', 'does', 'can', 'for', 'you', 'this', 'that', 'with', 'are', 'tote'].includes(w));
  if (!words.length) return [];
  const all = [...HELP.map(([sel, title, body]) => ({ sel, title, body })), ...STEPS.filter(s => s.sel).map(s => ({ ...s })), ...TIPS.map(([body]) => ({ title: '💡 Tip', body }))];
  const score = e => { const t = e.title.toLowerCase(), b = e.body.toLowerCase(); return words.reduce((n, w) => n + (t.includes(w) ? 3 : 0) + (b.includes(w) ? 1 : 0), 0); };
  const seenT = new Set(), key = e => e.title.toLowerCase().replace(/[^a-z ]+/g, '').trim();
  return all.map(e => ({ e, s: score(e) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.e).filter(e => !seenT.has(key(e)) && seenT.add(key(e))).slice(0, 6);
}
async function answer(e) {
  let el = e.sel ? [...document.querySelectorAll(e.sel)].find(visibleRect) : null;
  if (!el && e.view) { actions.go(e.view); await sleep(450); el = e.sel ? [...document.querySelectorAll(e.sel)].find(visibleRect) : null; }
  if (el) return explain(el, e.title, e.body);
  say(e.body, { title: e.title, keep: true, urgent: true, move: 'think', buttons: [{ label: 'Got it 👍', primary: true }] });
}

// ---------------------------------------------------------------- the loop
let last = 0, blinkAt = 2, idleSince = Date.now(), asleep = false, glance = [0, 0], glanceT = 0;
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
  glanceT -= dt;
  if (glanceT < 0) {
    const away = glance[0] === 0 && glance[1] === 0 && Math.random() < .22;
    glance = away ? [(Math.random() - .5) * .9, (Math.random() - .5) * .5] : [0, 0];
    glanceT = away ? .7 + Math.random() * .6 : 3 + Math.random() * 4;
  }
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
  if (facing < 0) { P.x = -P.x; P.ry = -P.ry; P.rz = -P.rz; }
  rig.position.set(P.x, P.y, 0); rig.rotation.set(P.rx, P.ry, P.rz); rig.scale.set(P.sx, P.sy, P.sx);
  if (puppet) {
    // the photo's arms rest bent across the front, so they swing less far than the drawn ones did
    armL.rotation.z = -(P.aL - .25) * .65; armR.rotation.z = -(P.aR + .25) * .65; footL.rotation.z = P.fL * .5; footR.rotation.z = -P.fR * .5;
  } else if (armL) { armL.rotation.z = -P.aL; armR.rotation.z = -P.aR; footL.rotation.x = -P.fL; footR.rotation.x = -P.fR; footL.position.y = -.58 + P.fL * .1; footR.position.y = -.58 + P.fR * .1; }
  shadow.scale.setScalar(1 - Math.min(.6, P.y * .5)); shadow.material.opacity = .28 - Math.min(.2, P.y * .15);
  stepFx(dt);
  faceStep(dt, t);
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

// firstRun: the welcome is over and the walkthrough is about to start, so he keeps his hellos for another day
export async function startHelper({ firstRun = false } = {}) {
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
  await maybeModel();
  requestAnimationFrame(frame);

  // the little bag that peeks up from the bottom when he's hiding; tap it to call him back
  peek = document.createElement('button');
  peek.className = 'tote-peek'; peek.type = 'button'; peek.hidden = true; peek.setAttribute('aria-label', 'Call Tote');
  peek.innerHTML = '<span class="tote-peek-bag"></span><span class="tote-peek-hi">Tote</span>';
  document.body.append(peek);
  peek.onclick = () => { haptic(); callTote(); };
  moveTo(home().x, home().y, { instant: true });
  if (wantsHidden()) setHidden(true, { save: false });
  alive = true; // only now: everything he needs to talk and move exists

  addEventListener('resize', () => { if (!guiding) goHome(); });

  // touch: tap = what do you need · double tap = a trick · hold = ask me / the menu · drag = move him (drop at the bottom to hide)
  let downAt = 0, holdT, taps = 0, tapT, drag = null, pokes = [];
  cvs.addEventListener('pointerdown', e => {
    downAt = Date.now(); const w = wrap.getBoundingClientRect();
    drag = { x0: e.clientX, y0: e.clientY, ox: w.left, oy: w.top, moved: false, id: e.pointerId };
    try { cvs.setPointerCapture(e.pointerId); } catch { }
    holdT = setTimeout(() => { if (drag?.moved) return; haptic(20); menu(); downAt = 0; }, 600);
  });
  cvs.addEventListener('pointermove', e => {
    if (!drag || guiding) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) > 10) { drag.moved = true; clearTimeout(holdT); hush(); setFace('excited'); wakeUp(false); }
    if (drag.moved) { moveTo(drag.ox + dx, drag.oy + dy, { instant: true }); wrap.classList.toggle('tote-dropzone', e.clientY > innerHeight - 70); }
  });
  cvs.addEventListener('pointerup', e => {
    clearTimeout(holdT);
    if (drag?.moved) {
      wrap.classList.remove('tote-dropzone'); drag = null; downAt = 0;
      if (e.clientY > innerHeight - 70) { try { localStorage.removeItem('tote.pos'); } catch { } return hideTote(); }
      const w = wrap.getBoundingClientRect(); try { localStorage.setItem('tote.pos', JSON.stringify({ x: w.left, y: w.top })); } catch { }
      play('hop', { face: 'happy' }); return;
    }
    drag = null; if (!downAt) return; haptic();
    if (asleep) return wakeUp();
    idleSince = Date.now(); taps++; clearTimeout(tapT);
    // too many pokes and he gets a bit much about it
    pokes = [...pokes.filter(t => Date.now() - t < 4000), Date.now()];
    if (pokes.length === 6) { pokes = []; taps = 0; return say(pick(['Hey! That tickles! 😆', 'Okay, okay, I’m awake!', 'Easy on the paper, I crinkle!']), { move: pick(['wiggle', 'fume', 'dizzy']), urgent: true }); }
    tapT = setTimeout(() => { if (guiding) return; if (taps > 1) play(pick(['spin', 'flip', 'jump', 'dance'])); else if (bubble.hidden || !bubble.classList.contains('in')) quickMenu(); else if (!pinned) hush(); taps = 0; }, 260);
  });
  cvs.addEventListener('pointercancel', () => { clearTimeout(holdT); drag = null; wrap.classList.remove('tote-dropzone'); });
  cvs.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); quickMenu(); } });
  bubble.addEventListener('click', e => { if (!e.target.closest('button') && !pinned) hush(); });
  // his eyes follow your finger
  const follow = e => { if (!alive || hidden) return; const w = wrap.getBoundingClientRect(); glance = [clamp((e.clientX - w.left - SZ.w / 2) / 260, -.8, .8), clamp((e.clientY - w.top - SZ.h / 2) / 300, -.6, .6)]; glanceT = .9; };
  addEventListener('pointerdown', e => { if (!wrap.contains(e.target)) { idleSince = Date.now(); follow(e); } }, { passive: true });
  subscribe(onChange);
  window.__tote = { alive: () => alive, endGuide: () => { if (!endGuide) return false; endGuide(); return true; }, guide, explain, goHome, say, call: callTote, hide: hideTote, screenTour, turn: setFacing,
    // while you talk to him he stands in the conversation and reacts to it
    hush, mute: v => { muted = v; }, react: (m, f, text) => { wakeUp(false); if (MOVES[m]) play(m, f ? { face: f } : {}); if (text) talkFor(text); },
    front: p => { if (hidden) setHidden(false, { save: false }); wrap.classList.add('tote-show'); moveTo(p.x, p.y); },
    back: () => { if (!wrap) return; wrap.classList.remove('tote-show'); goHome(); if (wantsHidden() && !guiding) setHidden(true, { save: false }); }, askHelp: ask, answerHelp: answer };

  // first time on a screen: offer to show you around it
  addEventListener('hashchange', () => setTimeout(() => {
    if (!alive || guiding || document.body.classList.contains('help-mode') || !state.settings.tourDone) return;
    const v = actions.current?.(); if (!v || guiding || !state.settings.tourDone) return;
    const seenV = state.settings.toteSeen || [];
    if (!seenV.includes(v)) {
      update(s => { s.settings.toteSeen = [...(s.settings.toteSeen || []), v]; }, 'prefs');
      import('./help.js').then(({ VIEW_HELP }) => say(`First time in ${(VIEW_HELP[v] || ['here'])[0].replace(/^\S+\s/, '')}? Want me to show you around?`, { move: 'bigwave', urgent: true, buttons: [{ label: '🧭 Show me', primary: true, run: () => screenTour() }, { label: 'Not now' }] }));
    } else if (Date.now() - lastTalk > 60e3 && Math.random() < .2 && !hidden) tip();
  }, 1200));

  // a hello, once a day, then anything that needs you today
  const day = new Date().toDateString();
  if (firstRun) update(s => { s.settings.toteHello = day; s.settings.toteSeen = [...new Set([...(s.settings.toteSeen || []), 'kitchen'])]; }, 'prefs');
  else if (!state.settings.tourDone) {
    // the walkthrough was left part way (closed, refreshed): offer it again
    update(s => { s.settings.toteHello = day; }, 'prefs');
    setTimeout(() => say('Hi, I’m Tote! We never finished looking around. Want me to show you the app?', { move: 'bigwave', face: 'joy', urgent: true, keep: true, buttons: [{ label: '🧭 Show me', primary: true, run: () => actions.tour() }, { label: 'No thanks', run: () => update(s => { s.settings.tourDone = true; }, 'prefs') }] }), 1200);
  } else if (state.settings.toteHello !== day) {
    const h = new Date().getHours();
    setTimeout(() => say(h < 5 ? 'Up late? Me too. Snack run?' : h < 12 ? 'Good morning! I’m Tote, your guide. Tap me any time.' : h < 17 ? 'Hey there! Tap me if you need a hand.' : 'Evening! Need anything for dinner?', { move: h < 5 ? 'yawn' : 'bigwave', urgent: true }), 1500);
    update(s => { s.settings.toteHello = day; }, 'prefs');
    setTimeout(async () => {
      const st = await import('../store.js');
      const today = state.items.filter(i => Number(i.qty) > 0 && st.itemStatus(i).key === 'today');
      const pet = st.petAlerts?.() || [];
      if (today.length) say(`${today.length === 1 ? today[0].name + ' goes' : today.length + ' things go'} bad today. Want to see?`, { move: 'worried', urgent: true, buttons: [{ label: '👀 Show me', primary: true, run: () => actions.go('stock', { status: 'expiring' }) }, { label: 'Later' }] });
      else if (await (async () => {
        // what's planned: tomorrow's meat to thaw, tonight's dinner
        const M = await import('../services/mealplan.js'), thaw = M.thawFor(), tonightMeal = M.mealsBetween(st.today(), st.today(), 'Dinner')[0];
        if (thaw.length) { say(`Tomorrow is ${thaw[0].e.title}. Take the ${thaw.map(x => x.it.name).slice(0, 2).join(' and ')} out of the freezer?`, { move: 'point', urgent: true, buttons: [{ label: '📍 Show me', primary: true, run: () => actions.revealItem(thaw[0].it.id) }, { label: 'OK' }] }); return true; }
        if (tonightMeal && new Date().getHours() >= 14) { say(`Tonight is ${tonightMeal.title}. Ready to cook?`, { move: 'celebrate', urgent: true, buttons: [{ label: '👩‍🍳 Let’s cook', primary: true, run: () => talkSheet('let’s cook') }, { label: 'Later' }] }); return true; }
      })()) { /* said */ }
      else if (pet.length) say(`Clyde: ${pet.map(a => a.text).join(' · ')}`, { move: 'love', urgent: true, buttons: [{ label: '🐕 His page', primary: true, run: () => import('./pets.js').then(m => m.petSheet()) }, { label: 'Later' }] });
    }, 9000);
  } else if (!hidden) setTimeout(() => play('wave'), 1200);
}

export function stopHelper() { alive = false; cancelAnimationFrame(raf); renderer?.dispose(); wrap?.remove(); peek?.remove(); wrap = peek = null; delete window.__tote; }

function menu(focusAsk = false) {
  openSheet({
    title: '🛍️ Tote',
    html: `<button class="btn btn-brass btn-block" data-talk style="margin-bottom:10px">💬 Talk to me</button>
      <label class="field" style="margin-top:0"><span>How do I…</span><input class="input" data-ask placeholder="e.g. how do I scan a receipt?" enterkeyhint="search" autocomplete="off"></label>
      <div data-answers></div>
      <div class="btn-grid" style="margin:10px 0 6px">
        <button class="btn btn-ghost grow" data-screen>🧭 Tour this screen</button>
        <button class="btn btn-ghost grow" data-fulltour>🗺️ Full app tour</button>
        <button class="btn btn-ghost grow" data-voice>🗣️ My voice</button>
        <button class="btn btn-ghost grow" data-brain>🧠 AI helper</button>
        <button class="btn btn-ghost grow" data-hidetote>🙈 Hide Tote</button>
        <button class="btn btn-ghost grow" data-quiet>🤫 Quiet for an hour</button>
      </div>
      <details style="margin-top:8px"><summary class="small" style="font-weight:700;cursor:pointer">😀 My ${Object.keys(FACES).length} faces and ${Object.keys(MOVES).length} tricks</summary>
        <div class="group-h">Faces<span class="line"></span></div>
        <div class="row wrap" style="gap:6px">${Object.keys(FACES).map(k => `<button class="chip" data-face="${k}">${esc(FACE_NAMES[k] || k)}</button>`).join('')}</div>
        <div class="group-h">Tricks<span class="line"></span></div>
        <div class="row wrap" style="gap:6px">${Object.keys(MOVES).filter(k => k !== 'pointL').map(k => `<button class="chip" data-move="${k}">${esc(MOVE_NAMES[k] || k)}</button>`).join('')}</div>
      </details>
      <button class="btn btn-ghost btn-block" data-off style="margin-top:12px;color:var(--tomato)">👋 Turn Tote off</button>`,
    onMount: (b, close) => {
      hush();
      // previewing a face or trick brings him up front, at the top where he doesn't cover the menu
      const front = () => { if (wrap.classList.contains('tote-show')) return; if (hidden) setHidden(false, { save: false }); wrap.classList.add('tote-show'); moveTo(innerWidth - SZ.w - 56, 46); };
      const inp = $('[data-ask]', b), out = $('[data-answers]', b);
      let t;
      const run = async () => {
        const res = await ask(inp.value);
        out.innerHTML = !inp.value.trim() ? '' : res.length ? res.map((e, i) => `<button class="irow" data-ans="${i}" style="width:100%;text-align:left;padding:10px"><span class="t"><b>${esc(e.title)}</b><small style="white-space:normal">${esc(e.body.slice(0, 120))}${e.body.length > 120 ? '…' : ''}</small></span></button>`).join('') : '<p class="small muted">Hmm, I don’t know that one yet. Try other words, or tap “Tour this screen”.</p>';
        out.querySelectorAll('[data-ans]').forEach(x => x.onclick = () => { close(); setTimeout(() => answer(res[Number(x.dataset.ans)]), 320); });
        if (res.length) play('think');
      };
      inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 250); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
      if (focusAsk) setTimeout(() => inp.focus(), 350);
      $('[data-voice]', b).onclick = () => import('./totevoice.js').then(m => m.voiceSheet());
      $('[data-brain]', b).onclick = () => import('./totevoice.js').then(m => m.brainSheet());
      $('[data-talk]', b).onclick = () => { close(); setTimeout(() => talkSheet(), 320); };
      $('[data-screen]', b).onclick = () => { close(); setTimeout(screenTour, 350); };
      $('[data-fulltour]', b).onclick = () => { close(); setTimeout(() => actions.tour?.(), 350); };
      $('[data-hidetote]', b).onclick = () => { close(); hideTote(); };
      b.querySelectorAll('[data-face]').forEach(x => x.onclick = () => { front(); restFace = 'neutral'; setFace(x.dataset.face); act = null; asleep = false; clearTimeout(faceBack); faceBack = setTimeout(() => setFace('neutral'), 4000); });
      b.querySelectorAll('[data-move]').forEach(x => x.onclick = () => { front(); asleep = x.dataset.move === 'sleep'; play(x.dataset.move); });
      $('[data-quiet]', b).onclick = () => { update(s => { s.settings.toteQuietUntil = Date.now() + 3600e3; }, 'prefs'); hush(); close(); hideTote(); };
      $('[data-off]', b).onclick = () => { update(s => { s.settings.tote = false; }, 'prefs'); close(); play('bow'); setTimeout(stopHelper, 1600); };
    },
    onClose: () => { if (!wrap) return; if (wrap.classList.contains('tote-show')) { wrap.classList.remove('tote-show'); goHome(); } if (wantsHidden() && !guiding && bubble.hidden) setHidden(true, { save: false }); },
  });
}
let faceBack;
