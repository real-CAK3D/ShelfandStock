// App shell: routing, tab bar, global search, back handling and wiring between modules.

import { state, subscribe, update, addToList, addItem, allRecipes, sectionById, itemStatus, catOf } from './store.js';
import { searchFoods } from './data/foods.js';
import { $, $$, esc, icon, openSheet, closeSheet, sheetOpen, haptic, toast, flyTo, imgOrEmoji } from './ui/dom.js';
import { showItem, addFlow, crumb } from './ui/itemSheet.js';
import { visibleItem, findBoxes, boxTitle, boxWhere, boxSheet, boxById } from './ui/boxes.js';
import { register, actions } from './router.js';
import { welcome, tour } from './ui/tour.js';
import { toggleHelp, helpOn, exitHelp } from './ui/help.js';
import { startSync } from './services/sync.js';
import { me, seedMembers, signOut, setPin, avatar, AVATARS, resetPin } from './services/people.js';
import { loginScreen } from './ui/login.js';
import { startSeasons } from './ui/seasons.js';
import { startEmoji } from './ui/emoji.js';
import { startNotify, notifyHouse } from './services/notify.js';
import { startShoppingWatch } from './services/shopping.js';
import { startUndoLog, justChanged } from './store.js';
import { startUndo, doUndo } from './ui/undo.js';
import { offerUndo } from './ui/dom.js';
import { refreshRecalls, onRecalls } from './services/recalls.js';
import { startLive, onLive, setDoing, announce, reconnectLive } from './services/live.js';
import { startStoreWatch, onHere } from './services/stores.js';
import { liveStripHTML, liveSheet, line } from './ui/house.js';
import { photoFromFile } from './services/vision.js';
import { startFold } from './ui/fold.js';
import { startEyes } from './ui/eyes.js';
import * as kitchen from './views/kitchen.js';
import * as stock from './views/stock.js';
import * as recipes from './views/recipes.js';
import * as plan from './views/plan.js';
import * as list from './views/list.js';
import * as settings from './views/settings.js';

const VIEWS = { kitchen, stock, recipes, plan, list, settings };
const TABS = [['kitchen', 'Kitchen'], ['stock', 'Stock'], ['recipes', 'Recipes'], ['plan', 'Plan'], ['list', 'List']];
const SUBTITLE = { kitchen: () => new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }), stock: () => `${state.items.length} items on hand`, recipes: () => `${allRecipes().length} recipes`, plan: () => 'Meals, gatherings & holidays', list: () => `${state.shopping.length} to buy`, settings: () => 'Make it yours' };

let current = 'kitchen';
const app = $('#app');

app.innerHTML = `
  <header class="topbar wood-dark">
    <div class="brand"><img class="brand-mark" src="icons/icon.svg" alt=""><div style="min-width:0"><h1>Shelf &amp; Stock</h1><div class="sub" data-sub></div></div></div>
    <button class="icon-btn" data-act="help" aria-label="Help" style="font:700 19px Fraunces,Georgia,serif">?</button>
    <button class="me-btn" data-act="me" aria-label="Your profile"></button>
    <button class="icon-btn" data-act="search" aria-label="Search">${icon('search')}</button>
    <button class="icon-btn" data-act="settings" aria-label="Settings">${icon('gear')}</button>
  </header>
  <main id="view"></main>
  <nav class="tabbar wood-dark" aria-label="Sections"><div class="tab-glow"></div>${TABS.map(([v, l]) => `<button class="tab" data-v="${v}" aria-label="${l}">${icon(v)}<span>${l}</span></button>`).join('')}</nav>
  <button class="fab" aria-label="Add groceries">${icon('plus')}</button>`;

const view = $('#view');

function placeGlow() {
  const t = $(`.tab[data-v=${current}]`), g = $('.tab-glow');
  if (!t) { g.style.opacity = 0; return; }
  g.style.opacity = 1; g.style.width = t.offsetWidth + 'px'; g.style.transform = `translateX(${t.offsetLeft - 8}px)`;
  g.style.left = '8px';
}

function badges() {
  const n = state.shopping.filter(s => !s.done).length;
  const t = $('.tab[data-v=list]');
  let d = t.querySelector('.dot');
  if (n) { if (!d) { d = document.createElement('span'); d.className = 'dot'; t.appendChild(d); } d.textContent = n; } else d?.remove();
  const exp = state.items.filter(i => itemStatus(i).key === 'expired').length;
  const s = $('.tab[data-v=stock]');
  let e = s.querySelector('.dot');
  if (exp) { if (!e) { e = document.createElement('span'); e.className = 'dot'; s.appendChild(e); } e.textContent = exp; } else e?.remove();
}

function go(name, params = {}, { animate = true } = {}) {
  if (!VIEWS[name]) name = 'kitchen';
  const same = name === current;
  current = name;
  setDoing(VIEW_DOING[name]);
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.v === name));
  placeGlow();
  $('[data-sub]').textContent = SUBTITLE[name]();
  VIEWS[name].render(view, params);
  if (!same) view.scrollTop = 0;
  if (animate && !same) { view.classList.remove('view-enter'); void view.offsetWidth; view.classList.add('view-enter'); }
  $('.fab').style.display = name === 'settings' ? 'none' : '';
  badges();
}

// Re-render the current view on any state change, keeping scroll and focus where they were.
subscribe(why => {
  if (why === 'replace') return go(current, {}, { animate: false });
  const y = view.scrollTop;
  const focused = document.activeElement && view.contains(document.activeElement) && document.activeElement.matches('input[type=text],input:not([type]),textarea') ? document.activeElement : null;
  if (focused) {
    // don't yank the text box out from under someone typing; redraw once they leave it
    badges();
    if (!focused._pending) { focused._pending = true; focused.addEventListener('blur', () => { focused._pending = false; const y2 = view.scrollTop; VIEWS[current].render(view, {}); view.scrollTop = y2; }, { once: true }); }
    return;
  }
  VIEWS[current].render(view, {});
  view.scrollTop = y;
  $('[data-sub]').textContent = SUBTITLE[current]();
  badges();
});

document.addEventListener('click', e => {
  const tab = e.target.closest('.tab');
  if (tab) { haptic(); closeOverlays(); return go(tab.dataset.v); }
  if (e.target.closest('.fab')) { haptic(); $('.fab').classList.add('spin'); setTimeout(() => $('.fab').classList.remove('spin'), 400); return addFlow(); }
  const act = e.target.closest('[data-act]');
  if (act?.dataset.act === 'settings') { haptic(); return go('settings'); }
  if (act?.dataset.act === 'search') { haptic(); return globalSearch(); }
  if (act?.dataset.act === 'help') return toggleHelp(() => current);
  if (act?.dataset.act === 'me') { haptic(); return profileSheet(); }
  if (e.target.closest('[data-live-open]')) { haptic(); return liveSheet(); }
});

function closeOverlays() { document.querySelector('.inside')?._close?.(); }

// ---------- global search ----------
function globalSearch() {
  openSheet({
    title: 'Find anything',
    html: `<div class="search" style="margin:0 0 10px">${icon('search')}<input class="input" placeholder="Where's the cinnamon?" data-gq></div><div data-gres></div>`,
    onMount: (b, close) => {
      const q = $('[data-gq]', b), out = $('[data-gres]', b);
      setTimeout(() => q.focus(), 250);
      const draw = () => {
        const v = q.value.trim().toLowerCase();
        if (!v) { out.innerHTML = `<p class="muted small">Search your shelves, recipes and the food catalog.</p>`; return; }
        // brand, kind, size, store and barcode count too: "snuggle", "blue sparkle", "walmart"
        const items = state.items.filter(i => visibleItem(i) && `${i.name} ${i.brand} ${i.kind || ''} ${i.size || ''} ${i.store || ''} ${(i.batches || []).map(b => b.store || '').join(' ')} ${i.barcode || ''} ${(i.tags || []).join(' ')}`.toLowerCase().includes(v)).slice(0, 12);
        const boxes = findBoxes(v).slice(0, 8);
        const rs = allRecipes().filter(r => r.title.toLowerCase().includes(v) || (r.tags || []).includes(v)).slice(0, 6);
        const have = new Set(items.map(i => i.foodId));
        const foods = searchFoods(v, 5).filter(f => !have.has(f.id));
        out.innerHTML = `
          ${boxes.length ? `<div class="group-h">Boxes<span class="line"></span></div>${boxes.map(bx => `<button class="irow" style="width:100%;text-align:left" data-gbox="${bx.id}"><span class="em">📦</span><span class="t"><b>${esc(boxTitle(bx))}</b><small>📍 ${esc(boxWhere(bx))}</small></span>${icon('next')}</button>`).join('')}` : ''}
          ${items.length ? `<div class="group-h">In the house<span class="line"></span></div>${items.map(i => { const st = itemStatus(i); return `<button class="irow" style="width:100%;text-align:left;--tint:${catOf(i.cat).color}" data-reveal="${i.id}"><span class="em">${imgOrEmoji(i, '')}</span><span class="t"><b>${esc(i.name)}</b><small>📍 ${esc(crumb(i))}</small></span>${st.label ? `<span class="pill ${st.key}">${st.label}</span>` : ''}</button>`; }).join('')}` : boxes.length ? '' : `<div class="where-banner">🤔 <span>No “${esc(q.value)}” in the house.</span></div>`}
          ${foods.length ? `<div class="group-h">Not in stock<span class="line"></span></div>${foods.map(f => `<div class="irow"><span class="em">${f.emoji}</span><span class="t"><b>${esc(f.name)}</b><small>${esc(catOf(f.cat).name)}</small></span><button class="btn btn-ghost btn-sm" data-tolist="${f.id}">${icon('cart')}</button><button class="btn btn-ghost btn-sm" data-addf="${esc(f.name)}">${icon('plus')}</button></div>`).join('')}` : ''}
          ${rs.length ? `<div class="group-h">Recipes<span class="line"></span></div>${rs.map(r => `<button class="irow" style="width:100%;text-align:left" data-rec="${r.id}"><span class="em">${r.emoji}</span><span class="t"><b>${esc(r.title)}</b><small>${esc(r.type)}</small></span>${icon('next')}</button>`).join('')}` : ''}`;
      };
      q.oninput = draw; draw();
      out.onclick = e => {
        const gb = e.target.closest('[data-gbox]'); if (gb) { close(); return revealBox(gb.dataset.gbox); }
        const rv = e.target.closest('[data-reveal]'); if (rv) { close(); return revealItem(rv.dataset.reveal); }
        const tl = e.target.closest('[data-tolist]'); if (tl) { addToList({ foodId: tl.dataset.tolist, name: '' }); flyTo(tl, '.tab[data-v=list]', '🛒'); toast('Added to list', { icon: '🛒' }); return; }
        const af = e.target.closest('[data-addf]'); if (af) { close(); return addFlow({ query: af.dataset.addf }); }
        const rc = e.target.closest('[data-rec]'); if (rc) { close(); return recipes.openRecipe(rc.dataset.rec); }
      };
    },
  });
}

// A box: go to its room and wall, light it up, open it.
function revealBox(id) {
  const b = boxById(id), sec = b && sectionById(b.sectionId);
  if (!sec) return;
  closeSheetsAll(); closeOverlays();
  const r = kitchen.roomOfZone(sec.zone.id);
  if (r) kitchen.showRoom(r.place, r.wall);
  go('kitchen', {}, { animate: false });
  setTimeout(() => {
    const el = document.querySelector(`[data-box="${id}"]`) || document.querySelector(`[data-zone="${sec.zone.id}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.classList.add('highlight');
    setTimeout(() => { el?.classList.remove('highlight'); boxSheet(id); }, 1100);
  }, 320);
}

// Close everything, go home, swing the right door open and highlight the item.
function revealItem(id) {
  const it = state.items.find(i => i.id === id);
  const sec = it && sectionById(it.sectionId);
  if (!sec) return;
  closeSheetsAll();
  closeOverlays();
  const r = kitchen.roomOfZone(sec.zone.id);
  if (r) kitchen.showRoom(r.place, r.wall);
  go('kitchen', {}, { animate: false });
  setTimeout(() => {
    const slot = document.querySelector(`[data-zone="${sec.zone.id}"]`);
    if (slot) {
      slot.scrollIntoView({ block: 'center', behavior: 'smooth' });
      slot.classList.add('highlight');
      setTimeout(() => { slot.classList.remove('highlight'); slot.classList.add('opening'); }, 1100);
      setTimeout(() => { kitchen.openZone(sec.zone.id, { origin: slot, highlight: id, section: sec.id }); setTimeout(() => slot.classList.remove('opening'), 400); }, 1500);
    } else kitchen.openZone(sec.zone.id, { highlight: id, section: sec.id });
  }, 320);
}
function closeSheetsAll() { while (sheetOpen()) closeSheet(); }

register({
  go: (v, p) => go(v, p),
  current: () => current,
  openRecipe: id => recipes.openRecipe(id),
  openItem: id => showItem(id),
  openZone: (z, o) => kitchen.openZone(z, o),
  addItem: o => addFlow(o),
  openEvent: id => plan.openEvent(id),
  revealItem,
  tour: () => tour(),
  quickAdd: p => addItem(p),
  addToListFrom: (x, el) => { const ok = addToList({ ...x }); flyTo(el, '.tab[data-v=list]', x.emoji || '🛒'); haptic(); toast(ok ? `${x.name} → list` : 'Already on your list', { icon: '🛒' }); },
});
window.larder = actions;
window.larderOpen = v => { if (v === 'list') { closeSheetsAll(); go('list'); } }; // the widget was tapped

// Hardware back (Android wrapper calls this; returns true if something was closed).
window.larderBack = () => {
  if (document.querySelector('.welcome, .tour-tip')) return true;
  if (window.__tote?.endGuide?.()) return true;
  if (helpOn()) { exitHelp(); return true; }
  if (sheetOpen()) { closeSheet(); return true; }
  const ins = document.querySelector('.inside'); if (ins) { ins._close?.(); return true; }
  if (current === 'settings' && settings.back()) return true;
  if (current === 'kitchen' && kitchen.back()) { go('kitchen', {}, { animate: false }); return true; }
  if (current !== 'kitchen') { go('kitchen'); return true; }
  return false;
};
history.pushState(null, '', location.href);
window.addEventListener('popstate', () => { if (window.larderBack()) history.pushState(null, '', location.href); });

startUndoLog(); startUndo(); offerUndo(() => justChanged() ? () => doUndo() : null);
window.addEventListener('resize', placeGlow);
startFold(() => { placeGlow(); go(current, {}, { animate: false }); });
startEyes();
document.documentElement.dataset.wood = state.settings.wood;
subscribe(() => { document.documentElement.dataset.wood = state.settings.wood; });

// ---------- live activity ----------
const VIEW_DOING = { kitchen: 'looking around the kitchen', stock: 'checking what we have', recipes: 'browsing recipes', plan: 'planning meals', list: 'on the shopping list', settings: 'in settings' };
const WHY_DOING = { 'list-add': 'adding to the shopping list', 'list-check': 'shopping', 'list-stock': 'putting groceries away', 'item-add': 'putting groceries away', 'item-save': 'editing the kitchen', 'item-qty': 'using things up', 'item-restock': 'restocking', 'item-date': 'labeling dates', 'event-save': 'planning meals', trip: 'planning a store run', cooked: 'cooking' };
subscribe(why => { if (WHY_DOING[why]) setDoing(WHY_DOING[why]); });
onLive(() => $$('[data-live]').forEach(el => { el.innerHTML = liveStripHTML(); }));
// my actions → everyone else's screen; their actions → a toast here
window.addEventListener('shelfstock:mine', e => {
  const h = e.detail, txt = line(h).replace(/<[^>]+>/g, ''), nm = txt.split(' ')[0];
  announce(txt.slice(nm.length + 1), h.type === 'atstore' ? '🛒' : '');
  // background notifications for the other phones
  const kind = { requested: 'request', trip: 'trip', atstore: 'atstore' }[h.type] || (h.type === 'used' && h.last ? 'out' : null);
  if (!kind) return;
  const t = kind === 'trip' ? (state.trips || []).find(x => x.id === h.tripId) : null;
  notifyHouse(kind, t && t.cutoff ? `${txt.replace(' 🚗', '')} — get your list in before ${new Date(t.cutoff).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : txt, t ? { cutoff: t.cutoff, store: t.store, date: t.date, by: t.by } : {});
});
window.addEventListener('shelfstock:live-act', e => { const p = e.detail; toast(`${p.name} ${p.text}`, { icon: p.emoji || '🟢' }); });
onHere(store => { if (store) toast(`You're at ${store.name} — your list is ready`, { icon: '🛒', action: 'Open list', onAction: () => go('list') }); });

// ---------- who's signed in ----------
function paintMe() { import('./ui/eyes.js').then(e => e.apply()); const b = $('[data-act=me]'); if (b) b.innerHTML = avatar(me(), 38); }
subscribe(paintMe);

function profileSheet() {
  const m = me();
  if (!m) return loginScreen().then(paintMe);
  openSheet({
    hero: `<div class="sheet-hero" style="background:${m.color}">${avatar(m, 88)}<h2>${esc(m.name)}</h2><div class="crumb">Signed in on this phone</div></div>`,
    html: `
      <button class="btn btn-brass btn-block" data-switch>👥 Switch person</button>
      <div class="spacer"></div>
      <div class="group-h">Your picture<span class="line"></span></div>
      <div class="login-emojis" style="max-width:none;justify-content:flex-start">${AVATARS.map(a => `<button data-e="${a}" class="${a === m.emoji && !m.photo ? 'on' : ''}" style="background:var(--paper-2)">${a}</button>`).join('')}<label class="btn btn-ghost btn-sm" style="height:48px">📸 Photo<input type="file" accept="image/*" capture="user" data-photo hidden></label></div>
      <div class="group-h">PIN<span class="line"></span></div>
      <button class="btn btn-ghost btn-block" data-newpin>🔐 Change my PIN</button>
      <p class="small muted">Forgot someone's PIN? Settings › People can reset it to 0000.</p>`,
    onMount: (b, close) => {
      b.querySelector('[data-switch]').onclick = async () => { close(); signOut(); paintMe(); await loginScreen(); paintMe(); reconnectLive(); go(current); };
      b.querySelectorAll('[data-e]').forEach(x => x.onclick = () => { update(s => { const z = s.members.find(y => y.id === m.id); z.emoji = x.dataset.e; z.photo = ''; }, 'member'); haptic(); close(); profileSheet(); });
      b.querySelector('[data-photo]').onchange = async e => { const f = e.target.files[0]; if (!f) return; const { thumb } = await photoFromFile(f, 200); update(s => { s.members.find(y => y.id === m.id).photo = thumb; }, 'member'); close(); profileSheet(); };
      b.querySelector('[data-newpin]').onclick = async () => { close(); await resetPin(m.id); signOut(); toast('Enter 0000, then choose your new PIN', { icon: '🔐' }); await loginScreen(); paintMe(); };
    },
  });
}

// ---------- boot ----------
(async () => {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !location.hostname.match(/^(localhost|127\.)/)) {
    // when a new version takes over, reload once so the new code runs instead of the old copy already on screen
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { });
  }
  let firstRun = false;
  go('kitchen', {}, { animate: false });
  // food recall alerts: redraw the kitchen or list when fresh recalls arrive
  onRecalls(() => { if (current === 'kitchen' || current === 'list') { const y = view.scrollTop; VIEWS[current].render(view, {}); view.scrollTop = y; } });
  refreshRecalls();
  startSync();
  startEmoji();
  startSeasons();
  startStoreWatch();
  // offers from the Lewiston Savings Ledger (copied into the household's deals feed by nukebox); redraw the list when they change
  import('./services/deals.js').then(m => { m.onDeals(() => { if (current === 'list') { const y = view.scrollTop; VIEWS.list.render(view, {}); view.scrollTop = y; } }); m.loadDeals(); m.loadSales(); setInterval(() => { if (document.visibilityState === 'visible') { m.loadDeals(); m.loadSales(); } }, 30 * 6e4); }).catch(() => { });
  if (!(state.members || []).length) { const ms = await seedMembers(); update(s => { s.members = ms; }, 'member'); }
  paintMe();
  if (!state.settings.onboarded) {
    import('./ui/helper.js').catch(() => { }); // start fetching Tote while the welcome is up
    await welcome();
    if (!me()) await loginScreen();
    firstRun = true;
    go('kitchen');
  } else if (!me()) await loginScreen();
  paintMe();
  startLive();
  // Tote, the shopping bag helper (3D, loads its library only now)
  if (firstRun) {
    // first time here: Tote walks in, says hello and starts the walkthrough himself (the plain one if he can't load)
    const wait = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'tote-coming', innerHTML: '<img src="vendor/helper/poses/hi.webp" alt=""><b>Tote’s on the way…</b>' }));
    Promise.race([import('./ui/helper.js').then(m => m.startHelper({ firstRun: true })), new Promise(r => setTimeout(r, 12000))]).catch(() => { }).then(() => { wait.remove(); tour(); });
  } else setTimeout(() => import('./ui/helper.js').then(m => m.startHelper()).catch(() => { }), 800);
  startNotify();
  startShoppingWatch();
  // receipts and screenshots shared into the app (Share → Shelf & Stock from the Walmart or Hannaford app, Gallery, Messages…)
  window.larderShared = async () => {
    const raw = window.LarderNative?.takeShared?.(); if (!raw) return;
    let got; try { got = JSON.parse(raw); } catch { return; }
    const files = (got.images || []).map((b64, i) => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], `shared-${i}.jpg`, { type: 'image/jpeg' }));
    // a page shared from the browser: if it isn't a store's receipt, see if it's a recipe
    const link = !files.length && (String(got.text || '').match(/https:\/\/[^\s"'<>]+/) || [])[0];
    if (link && String(got.text).length < 600 && !/walmart|hannaford|target\.com|instacart|kroger|costco|amazon/i.test(link)) { go('recipes'); return recipes.fromWeb(link); }
    const { receiptFlow } = await import('./ui/receipt.js');
    go('list');
    receiptFlow(files.length ? { files } : { text: [got.subject, got.text].filter(Boolean).join('\n') });
  };
  window.larderShared();
  try { if (window.LarderNative?.openedAt?.() === 'list') go('list'); } catch { }
})();
