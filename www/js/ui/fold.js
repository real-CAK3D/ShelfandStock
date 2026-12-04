// The opened inside screen of a folding phone. Only the Android app on a phone with a hinge says so, and only while it's
// open this wide; everywhere else this stays off and nothing on the page is different.
let on = false, foldable = null;
const hinge = () => { if (foldable === null) { try { foldable = !!window.LarderNative?.isFoldable?.(); } catch { foldable = false; } } return foldable; };
const look = () => hinge() && innerWidth >= 700;
export const foldOpen = () => on;
export const wide = html => on ? html : ''; // markup only the opened screen gets
export function startFold(changed) {
  if (!hinge()) return;
  const set = () => { const n = look(); if (n === on) return false; on = n; document.documentElement.classList.toggle('fold-open', on); return true; };
  set();
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (set()) changed?.(); }, 60); });
}
