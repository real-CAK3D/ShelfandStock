// Make a package photo flat: drag the four corners onto the edges of the box or label and it's squared up,
// as if it were scanned. A best guess at the corners is made from where the photo's edges are strongest.

import { openSheet, icon, haptic } from './dom.js';

const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const fileURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

// the 3×3 map from the flat rectangle (w×h) onto the four corners in the photo
function homography(w, h, q) {
  const src = [[0, 0], [w, 0], [w, h], [0, h]], A = [], B = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = src[i], [x, y] = q[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); B.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); B.push(y);
  }
  // Gaussian elimination
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
  }
  return B.map((b, i) => b / A[i][i]);
}

// the corners → a flat JPEG data URL, at most `max` px on its long side
export function warp(img, q, max = 1400) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let w = (d(q[0], q[1]) + d(q[3], q[2])) / 2, h = (d(q[0], q[3]) + d(q[1], q[2])) / 2;
  const s = Math.min(1, max / Math.max(w, h)); w = Math.max(8, Math.round(w * s)); h = Math.max(8, Math.round(h * s));
  const sc = document.createElement('canvas'); sc.width = img.naturalWidth || img.width; sc.height = img.naturalHeight || img.height;
  const sx = sc.getContext('2d', { willReadFrequently: true }); sx.drawImage(img, 0, 0);
  const sd = sx.getImageData(0, 0, sc.width, sc.height).data, SW = sc.width, SH = sc.height;
  const H = homography(w, h, q), out = document.createElement('canvas'); out.width = w; out.height = h;
  const ox = out.getContext('2d'), od = ox.createImageData(w, h), o = od.data;
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const z = H[6] * u + H[7] * v + 1, x = (H[0] * u + H[1] * v + H[2]) / z, y = (H[3] * u + H[4] * v + H[5]) / z;
    const x0 = Math.max(0, Math.min(SW - 2, Math.floor(x))), y0 = Math.max(0, Math.min(SH - 2, Math.floor(y))), fx = Math.min(1, Math.max(0, x - x0)), fy = Math.min(1, Math.max(0, y - y0));
    const i00 = (y0 * SW + x0) * 4, i10 = i00 + 4, i01 = i00 + SW * 4, i11 = i01 + 4, oi = (v * w + u) * 4;
    for (let c = 0; c < 3; c++) o[oi + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy;
    o[oi + 3] = 255;
  }
  ox.putImageData(od, 0, 0);
  return out.toDataURL('image/jpeg', .85);
}

// A first guess at the corners: among the photo's strong edges, the ones furthest toward each corner (so a
// tilted box gets tilted corners), ignoring the few strays at the very ends. A plain inset if that fails.
function guessCorners(img) {
  const W = 200, s = W / img.naturalWidth, Hh = Math.round(img.naturalHeight * s), k = 1 / s;
  const inset = [[W * .08, Hh * .08], [W * .92, Hh * .08], [W * .92, Hh * .92], [W * .08, Hh * .92]];
  const c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, W, Hh);
  const d = x.getImageData(0, 0, W, Hh).data, g = (i, j) => { const o = (j * W + i) * 4; return d[o] * .3 + d[o + 1] * .59 + d[o + 2] * .11; };
  const pts = [];
  for (let j = 2; j < Hh - 2; j++) for (let i = 2; i < W - 2; i++) if (Math.abs(g(i + 1, j) - g(i - 1, j)) + Math.abs(g(i, j + 1) - g(i, j - 1)) > 70) pts.push([i, j]);
  let q = inset;
  if (pts.length > 200) {
    const pick = (f, hi) => { const v = pts.map(f).sort((a, b) => a - b), cut = v[Math.floor((hi ? .997 : .003) * (v.length - 1))]; return pts.filter(p => hi ? f(p) >= cut : f(p) <= cut); };
    const mean = ps => [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length];
    const guess = [mean(pick(p => p[0] + p[1], false)), mean(pick(p => p[0] - p[1], true)), mean(pick(p => p[0] + p[1], true)), mean(pick(p => p[0] - p[1], false))];
    // shoelace area: a guess covering less than a sixth of the photo is probably a speck, not the package
    const area = Math.abs(guess.reduce((a, p, i) => { const n = guess[(i + 1) % 4]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;
    if (area > W * Hh / 6) q = guess;
  }
  return q.map(([a, b]) => [a * k, b * k]);
}

// Opens the corner editor. Resolves to a flat data URL, the photo unchanged ("Use as is"), or null if closed.
export async function flattenPhoto(fileOrUrl, { title = 'Square it up', hint = 'Drag the four dots onto the corners of the package or label.' } = {}) {
  const src = typeof fileOrUrl === 'string' ? fileOrUrl : await fileURL(fileOrUrl);
  const img = await loadImg(src);
  let q = guessCorners(img), done = false;
  return new Promise(resolve => {
    const finish = v => { if (done) return; done = true; resolve(v); };
    openSheet({
      title,
      html: `<p class="muted small" style="margin-top:0">${hint}</p>
        <div class="flat-stage" data-stage><img src="${src}" alt="" draggable="false"><svg data-svg></svg>${[0, 1, 2, 3].map(i => `<span class="flat-dot" data-dot="${i}"></span>`).join('')}</div>
        <div class="row" style="gap:8px;margin-top:12px"><button class="btn btn-ghost grow" data-asis>Use as is</button><button class="btn btn-brass grow" data-flat>${icon('check')} Flatten it</button></div>
        <div data-prev style="margin-top:10px"></div>`,
      onClose: () => finish(null),
      onMount: (b, close) => {
        const stage = b.querySelector('[data-stage]'), shown = stage.querySelector('img'), svg = b.querySelector('[data-svg]');
        const scale = () => shown.clientWidth / img.naturalWidth;
        const draw = () => {
          const k = scale();
          b.querySelectorAll('[data-dot]').forEach(el => { const [x, y] = q[el.dataset.dot]; el.style.left = x * k + 'px'; el.style.top = y * k + 'px'; });
          svg.setAttribute('viewBox', `0 0 ${shown.clientWidth} ${shown.clientHeight}`);
          svg.innerHTML = `<polygon points="${q.map(([x, y]) => `${x * k},${y * k}`).join(' ')}" />`;
        };
        if (shown.complete) requestAnimationFrame(draw); shown.onload = draw;
        new ResizeObserver(draw).observe(shown);
        b.querySelectorAll('[data-dot]').forEach(el => {
          el.onpointerdown = e => {
            e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('on');
            const i = Number(el.dataset.dot);
            el.onpointermove = ev => { const r = shown.getBoundingClientRect(), k = scale(); q[i] = [Math.max(0, Math.min(img.naturalWidth, (ev.clientX - r.left) / k)), Math.max(0, Math.min(img.naturalHeight, (ev.clientY - r.top) / k))]; draw(); };
            el.onpointerup = () => { el.onpointermove = null; el.classList.remove('on'); haptic(); };
          };
        });
        b.querySelector('[data-asis]').onclick = () => { finish(src); close(); };
        b.querySelector('[data-flat]').onclick = () => { haptic(15); finish(warp(img, q)); close(); };
      },
    });
  });
}
