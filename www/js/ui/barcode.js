// Draws a coupon's or card's barcode as SVG, big and black on white, so the store's scanner can read it off the screen.
// UPC-A, EAN-13, EAN-8 and Code 128 are drawn here; QR and Data Matrix use the bundled ZXing writer.
// Anything else (paper coupons' GS1 DataBar, PDF417…) can't be redrawn: the photo of the coupon is shown instead.

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = L.map(p => [...p].reverse().map(b => b === '0' ? '1' : '0').join(''));
const R = L.map(p => [...p].map(b => b === '0' ? '1' : '0').join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const check = d => { let s = 0; [...d].reverse().forEach((c, i) => { s += Number(c) * (i % 2 ? 1 : 3); }); return String((10 - s % 10) % 10); };

function ean13(digits) {
  let d = digits.replace(/\D/g, ''); if (d.length === 12) d += check(d);
  if (d.length !== 13 || check(d.slice(0, 12)) !== d[12]) return null;
  const par = PARITY[+d[0]]; let bits = '101';
  for (let i = 1; i <= 6; i++) bits += (par[i - 1] === 'L' ? L : G)[+d[i]];
  bits += '01010'; for (let i = 7; i <= 12; i++) bits += R[+d[i]]; bits += '101';
  return { bits, text: d };
}
function ean8(digits) {
  let d = digits.replace(/\D/g, ''); if (d.length === 7) d += check(d);
  if (d.length !== 8 || check(d.slice(0, 7)) !== d[7]) return null;
  let bits = '101'; for (let i = 0; i < 4; i++) bits += L[+d[i]]; bits += '01010'; for (let i = 4; i < 8; i++) bits += R[+d[i]]; bits += '101';
  return { bits, text: d };
}
// UPC-A is EAN-13 with a leading 0
const upca = digits => { const d = digits.replace(/\D/g, ''); if (d.length !== 11 && d.length !== 12) return null; const r = ean13('0' + d); return r && { ...r, text: r.text.slice(1) }; };

// Code 128 (set B, or set C for long runs of digits)
const C128 = ['11011001100', '11001101100', '11001100110', '10010011000', '10010001100', '10001001100', '10011001000', '10011000100', '10001100100', '11001001000', '11001000100', '11000100100', '10110011100', '10011011100', '10011001110', '10111001100', '10011101100', '10011100110', '11001110010', '11001011100', '11001001110', '11011100100', '11001110100', '11101101110', '11101001100', '11100101100', '11100100110', '11101100100', '11100110100', '11100110010', '11011011000', '11011000110', '11000110110', '10100011000', '10001011000', '10001000110', '10110001000', '10001101000', '10001100010', '11010001000', '11000101000', '11000100010', '10110111000', '10110001110', '10001101110', '10111011000', '10111000110', '10001110110', '11101110110', '11010001110', '11000101110', '11011101000', '11011100010', '11011101110', '11101011000', '11101000110', '11100010110', '11101101000', '11101100010', '11100011010', '11101111010', '11001000010', '11110001010', '10100110000', '10100001100', '10010110000', '10010000110', '10000101100', '10000100110', '10110010000', '10110000100', '10011010000', '10011000010', '10000110100', '10000110010', '11000010010', '11001010000', '11110111010', '11000010100', '10001111010', '10100111100', '10010111100', '10010011110', '10111100100', '10011110100', '10011110010', '11110100100', '11110010100', '11110010010', '11011011110', '11011110110', '11110110110', '10101111000', '10100011110', '10001011110', '10111101000', '10111100010', '11110101000', '11110100010', '10111011110', '10111101110', '11101011110', '11110101110', '11010000100', '11010010000', '11010011100', '1100011101011'];
function code128(text) {
  const t = String(text); if (!t || [...t].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126)) return null;
  const codes = [];
  if (/^\d+$/.test(t) && t.length % 2 === 0 && t.length >= 4) { codes.push(105); for (let i = 0; i < t.length; i += 2) codes.push(+t.slice(i, i + 2)); }
  else { codes.push(104); for (const ch of t) codes.push(ch.charCodeAt(0) - 32); }
  codes.push(codes.reduce((s, c, i) => s + c * (i || 1), 0) % 103, 106);
  return { bits: codes.map(c => C128[c]).join(''), text: t };
}

function linear(r, h = 110) {
  const q = 10, w = r.bits.length + q * 2;
  let x = q, rects = '';
  for (let i = 0; i < r.bits.length;) { if (r.bits[i] === '1') { let n = 0; while (r.bits[i + n] === '1') n++; rects += `<rect x="${x + i}" y="0" width="${n}" height="${h}"/>`; i += n; } else i++; }
  return `<svg class="bc-svg" viewBox="0 0 ${w} ${h + 16}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h + 16}" fill="#fff"/><g fill="#000">${rects}</g><text x="${w / 2}" y="${h + 13}" text-anchor="middle" font-family="monospace" font-size="12" fill="#000">${r.text.replace(/[<>&]/g, '')}</text></svg>`;
}
async function matrix(value, kind) {
  if (!window.ZXing) await new Promise((res, rej) => { const s = Object.assign(document.createElement('script'), { src: 'vendor/zxing.min.js', onload: res, onerror: rej }); document.head.append(s); });
  const Z = window.ZXing, m = new Z.MultiFormatWriter().encode(value, kind === 'DATA_MATRIX' ? Z.BarcodeFormat.DATA_MATRIX : Z.BarcodeFormat.QR_CODE, 240, 240, new Map());
  const W = m.getWidth(), H = m.getHeight(); let rects = '';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.get(x, y)) rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  return `<svg class="bc-svg bc-sq" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="${W}" height="${H}" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
}
// what can be drawn for this code; '' when it can't be redrawn
export async function barcodeSVG(value, format = '') {
  const v = String(value || '').trim(), f = String(format || '').toUpperCase(); if (!v) return '';
  try {
    if (f === 'QR_CODE' || f === 'DATA_MATRIX') return await matrix(v, f);
    const digits = /^\d+$/.test(v);
    const r = f === 'UPC_A' ? upca(v) : f === 'EAN_13' ? ean13(v) : f === 'EAN_8' ? ean8(v) : f === 'CODE_128' ? code128(v)
      : !f || f === 'OTHER' || f === 'TYPED' ? (digits && v.length === 12 ? upca(v) : digits && v.length === 13 ? ean13(v) : digits && v.length === 8 ? ean8(v) : null) || code128(v) : null;
    return r ? linear(r) : '';
  } catch { return ''; }
}
export const canDraw = format => !format || ['UPC_A', 'EAN_13', 'EAN_8', 'CODE_128', 'QR_CODE', 'DATA_MATRIX', 'OTHER', 'TYPED'].includes(String(format).toUpperCase());
export const _test = { ean13, ean8, upca, code128 };
