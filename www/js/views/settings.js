// Settings: a menu of pages (look, cooking, storage by room, people, stores, notifications, sync, report, backup).

import { foldOpen } from '../ui/fold.js';
import { state, update, replaceState, resetAll, seedSample, uid, migrate, APP_VERSION } from '../store.js';
import { ZONE_KINDS, suggestSection, HOUSE_ROOMS } from '../data/layout.js';
import { FOOD_BY_ID, searchFoods } from '../data/foods.js';
import { esc, attr, icon, $, $$, toast, haptic, confirmBox, openSheet } from '../ui/dom.js';
import { actions } from '../router.js';
import { post as nuke, brainHere } from '../services/brain.js';
import { syncInfo, createHousehold, joinHousehold, leaveHousehold, pull, push } from '../services/sync.js';
import { me, memberById, avatar, addMember, resetPin } from '../services/people.js';
import { SEASONS } from '../ui/seasons.js';
import { roomList, showRoom } from './kitchen.js';
import { getPosition, findNearby, saveStore, removeStore, storeEmoji, miles, sharing, setSharing } from '../services/stores.js';
import { loader } from '../ui/loader.js';
import { reportSheet } from '../ui/report.js';
import { see, setSee, SIZES, SHAPES, ZOOMS, LENSES } from '../ui/eyes.js';
import { KINDS as NOTIFY_KINDS, notifyPrefs, setNotifyPref, askNotificationPermission } from '../services/notify.js';

const WOODS = [['walnut', '#3b2416', '#8a5a35'], ['oak', '#6b4a2b', '#b7884f'], ['cherry', '#5a2318', '#a4553a'], ['ash', '#4a4640', '#a89f90'], ['ebony', '#1d1612', '#4a3a2e']];
const cap = w => w[0].toUpperCase() + w.slice(1);

// Settings is a menu of pages; Your storage drills down room › place. Kept across re-renders.
let page = '', room = null, zone = null, host = null;
const PAGES = {
  look: '🎨 Look & feel', see: '👓 Easier to see', cooking: '🍽️ Cooking & staples', storage: '🗄️ Your storage', people: '👥 People',
  stores: '🛒 Our stores', notify: '🔔 Notifications', sync: '☁️ Household sync', report: '📊 Kitchen report', data: '💾 Backup & start over',
};

// Hardware/browser back: step out one level. Returns true if it handled it.
export function back() {
  if (!host || !host.querySelector('.settings-page')) return false;
  if (zone) zone = null; else if (room) room = null; else if (page && !foldOpen()) page = ''; else return false;
  render(host); host.scrollTop = 0; return true;
}

// storage rooms: the kitchen walls, then anything that isn't on a wall (pantry, holiday closet, places you added)
function rooms() {
  const walls = roomList().map(r => ({ ...r, zones: r.zones.filter(id => state.zones.some(z => z.id === id)) }));
  const placed = new Set(walls.flatMap(r => r.zones));
  return [...walls, { id: 'other', label: '📦 Other storage', zones: state.zones.filter(z => !placed.has(z.id)).map(z => z.id) }];
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const itemsIn = z => state.items.filter(i => z.sections.some(s => s.id === i.sectionId)).length;
const row = (key, val, title, sub, lead = '') => `<button class="setting set-row${foldOpen() && key === 'page' && val === page ? ' fo-on' : ''}" data-${key}="${attr(val)}">${lead}<div class="grow"><b>${title}</b><small>${sub}</small></div>${icon('next')}</button>`;

function home(s) {
  const si = syncInfo(), people = (state.members || []).map(m => m.name);
  const sum = {
    look: `${cap(s.wood)} wood · ${s.cabinets === 'wood' ? 'wood' : 'painted'} doors · ${s.season === 'off' ? 'no theme' : s.season && s.season !== 'auto' ? SEASONS[s.season]?.name || 'theme' : 'auto theme'}`,
    see: (() => { const v = see(); return [v.glassesBtn ? `Glasses ${v.glassesOn ? 'on' : 'off'} · ${Math.round(v.size * 100)}%` : 'Glasses off', v.magBtn ? `Magnifier ${SHAPES.find(x => x[0] === v.shape)?.[1].toLowerCase()}` : 'Magnifier off'].join(' · '); })(),
    cooking: `Serves ${s.household} · ${s.stapleIds.length} staples · warn ${s.expiryWarnDays} days early`,
    storage: `${state.zones.length} places · ${state.items.length} items`,
    people: people.length ? esc(people.join(', ')) : 'Nobody yet',
    stores: (state.stores || []).length ? esc(state.stores.map(x => x.name).join(', ')) : 'None saved yet',
    notify: `${Object.keys(NOTIFY_KINDS).filter(k => notifyPrefs()[k]).length} of ${Object.keys(NOTIFY_KINDS).length} on`,
    sync: si.code ? `On · ${esc(si.code)}` : 'Off · just this phone',
    report: `${state.history.filter(h => h.type === 'cooked').length} meals cooked · ${state.history.filter(h => h.type === 'tossed').length} tossed`,
    data: 'Export, import, walkthrough, start over',
  };
  return `<h2 style="font-size:26px;margin:4px 0 14px">Settings</h2>
    <div class="card pad" style="margin-bottom:14px;padding-top:4px;padding-bottom:4px">
      ${Object.entries(PAGES).map(([k, t]) => row('page', k, t, sum[k])).join('')}
    </div>
    ${window.LarderNative ? '' : `<div class="card pad" style="margin-bottom:14px">
      <h3 style="margin-bottom:6px">📱 Get the Android app</h3>
      <p class="small muted" style="margin:0 0 10px">Adds notifications, the home-screen widget, and better product search. Open the file once it downloads; Android may ask you to allow installs from your browser.</p>
      <a class="btn btn-brass btn-block" href="https://github.com/real-CAK3D/ShelfandStock/releases/latest/download/ShelfAndStock.apk">${icon('download')} Download the app</a>
    </div>`}
    <p class="small muted" style="text-align:center;line-height:1.6">Shelf &amp; Stock ${APP_VERSION} · Product labels &amp; nutrition from <b>Open Food Facts</b> (ODbL) · Online recipes from <b>TheMealDB</b> · Storage times adapted from <b>USDA FoodKeeper</b> guidance · Food recalls from <b>openFDA</b> · Shopper prices from <b>Open Prices</b>.</p>`;
}

function head(title, backTo) {
  return `<div class="set-head"><button class="icon-btn" data-set-back aria-label="Back to ${attr(backTo)}">${icon('back')}</button><div class="grow"><small>${esc(backTo)}</small><h2>${title}</h2></div></div>`;
}

function storagePage() {
  const rs = rooms();
  if (zone) {
    const z = state.zones.find(x => x.id === zone);
    if (!z) { zone = null; return storagePage(); }
    const r = rs.find(x => x.zones.includes(z.id));
    return `${head(`${ZONE_KINDS[z.kind]?.emoji || '🗄️'} ${esc(z.name)}`, r ? r.label.replace(/^\S+\s/, '') : 'Your storage')}
      <div class="card pad" style="margin-bottom:14px">
        <label class="field"><span>Name</span><input class="input" value="${attr(z.name)}" data-zname="${z.id}" style="font-weight:600"></label>
        <label class="field"><span>Type</span><select class="input" data-zkind="${z.id}">${Object.entries(ZONE_KINDS).map(([k, v]) => `<option value="${k}" ${z.kind === k ? 'selected' : ''}>${v.emoji} ${v.label}</option>`).join('')}</select></label>
        <p class="small muted" style="margin:0">${plural(itemsIn(z), 'item')} stored here</p>
      </div>
      <div class="card pad" style="margin-bottom:14px">
        <h3 style="margin-bottom:4px">Shelves &amp; sections</h3>
        <div class="zone-edit" style="background:none;padding:0">
          ${z.sections.map(sec => `<div class="sec"><input class="input" value="${attr(sec.name)}" data-sname="${z.id}|${sec.id}"><button class="btn btn-ghost btn-sm" data-sdel="${z.id}|${sec.id}" aria-label="Delete shelf">${icon('minus')}</button></div>`).join('')}
        </div>
        <button class="btn btn-ghost btn-sm" style="margin-top:10px" data-sadd="${z.id}">${icon('plus')} Shelf / section</button>
      </div>
      <button class="btn btn-ghost btn-block" style="color:var(--tomato)" data-zdel="${z.id}">${icon('trash')} Delete this place</button>`;
  }
  if (room) {
    const r = rs.find(x => x.id === room);
    if (!r) { room = null; return storagePage(); }
    return `${head(r.label, 'Your storage')}
      <div class="card pad" style="margin-bottom:14px;padding-top:4px;padding-bottom:4px">
        ${r.zones.map(id => state.zones.find(z => z.id === id)).filter(Boolean).map(z => row('zone', z.id, esc(z.name), `${z.sections.length} shel${z.sections.length === 1 ? 'f' : 'ves'} · ${plural(itemsIn(z), 'item')}`, `<span class="set-emo">${ZONE_KINDS[z.kind]?.emoji || '🗄️'}</span>`)).join('') || '<p class="muted small" style="padding:12px 4px">Nothing here yet.</p>'}
      </div>
      ${r.id === 'other' ? `<button class="btn btn-brass btn-block" data-addzone>${icon('plus')} Add a place</button>` : ''}`;
  }
  return `${head('🗄️ Your storage', 'Settings')}
    <p class="small muted" style="margin:0 4px 12px">Rename cabinets, shelves and boxes to match your real house. Pick a room's wall, then a place.</p>
    ${[...HOUSE_ROOMS, { id: undefined, emoji: '📦', label: 'Other storage' }].map(h => { const mine = rs.filter(r => r.room === h.id); return mine.length ? `<div class="group-h">${h.emoji} ${esc(h.label)}<span class="line"></span></div><div class="card pad" style="margin-bottom:12px;padding-top:4px;padding-bottom:4px">${mine.map(r => { const zs = r.zones.map(id => state.zones.find(z => z.id === id)).filter(Boolean); return row('room', r.id, esc(r.label.replace(/^S+ [^·]+· /, '')), `${plural(zs.length, 'place')} · ${plural(zs.reduce((a, z) => a + itemsIn(z), 0), 'item')}`); }).join('')}</div>` : ''; }).join('')}
    <button class="btn btn-ghost btn-block" data-addzone>${icon('plus')} Add a place</button>
    <p class="small muted" style="margin:6px 4px 0;text-align:center">A basement shelf, bar cart, chest freezer… New places go under Other storage.</p>`;
}

function body(s) {
  const wasted = state.history.filter(h => h.type === 'tossed' && !h.skip);
  const cooked = state.history.filter(h => h.type === 'cooked');
  switch (page) {
    case 'look': return `${head(PAGES.look, 'Settings')}
    <div class="card pad" style="margin-bottom:14px">
      <h3 style="margin-bottom:14px">Wood finish</h3>
      <div class="swatches" style="margin-bottom:22px">${WOODS.map(([n, a, b]) => `<button class="swatch ${s.wood === n ? 'on' : ''}" data-wood="${n}" style="background:var(--grain) 0 0/300px 150px, linear-gradient(135deg, ${a}, ${b});background-blend-mode:soft-light"><span>${cap(n)}</span></button>`).join('')}</div>
      <div class="setting"><div class="grow"><b>Icon style</b><small>3D icons look the same on every phone</small></div>
        <div class="seg" style="width:170px"><button data-iconstyle="fluent" class="${(s.icons || 'fluent') === 'fluent' ? 'on' : ''}" style="position:relative;z-index:1">3D 🍎</button><button data-iconstyle="native" class="${s.icons === 'native' ? 'on' : ''}" style="position:relative;z-index:1" data-noemo>Phone 🍎</button></div></div>
      <div class="setting"><div class="grow"><b>Cabinet doors</b><small>How cabinets look in the kitchen scene</small></div>
        <div class="seg" style="width:170px"><button data-cab="painted" class="${s.cabinets !== 'wood' ? 'on' : ''}" style="position:relative;z-index:1">Painted</button><button data-cab="wood" class="${s.cabinets === 'wood' ? 'on' : ''}" style="position:relative;z-index:1">Wood</button></div></div>
      <div class="setting"><div class="grow"><b>🛍️ Tote, the bag helper</b><small>A little 3D shopping bag in the corner with tips and reactions</small></div><label class="toggle"><input type="checkbox" data-tote ${s.tote !== false ? 'checked' : ''}><i></i></label></div>
      <div class="setting" style="border:0"><div class="grow"><b>Haptics</b><small>Little buzzes when you tap</small></div><label class="toggle"><input type="checkbox" data-hap ${s.haptics ? 'checked' : ''}><i></i></label></div>
    </div>
    <div class="card pad" style="margin-bottom:14px">
      <h3 style="margin-bottom:4px">🎉 Holiday themes</h3>
      <p class="small muted" style="margin:0 0 10px">A little seasonal pizazz: colors, drifting decorations and a garland on top. Auto follows the calendar.</p>
      <div class="row wrap" style="gap:6px">${[['auto', '✨ Auto'], ['off', 'Off'], ...Object.entries(SEASONS).map(([k, v]) => [k, `${v.emoji} ${v.name}`])].map(([k, l]) => `<button class="chip ${(s.season || 'auto') === k ? 'on' : ''}" data-season="${k}">${l}</button>`).join('')}</div>
    </div>`;

    case 'see': { const v = see(), who = me()?.name;
      const tog = (k, on, title, sub, last) => `<div class="setting"${last ? ' style="border:0"' : ''}><div class="grow"><b>${title}</b><small>${sub}</small></div><label class="toggle"><input type="checkbox" data-see-tog="${k}" ${on ? 'checked' : ''}><i></i></label></div>`;
      return `${head(PAGES.see, 'Settings')}
    <p class="small muted" style="margin:-4px 2px 12px">Just for ${who ? esc(who) : 'this phone'}: everyone else's app stays the way they like it.</p>
    <div class="card pad" style="margin-bottom:14px">
      <h3 style="margin-bottom:4px">👓 Reading glasses</h3>
      <p class="small muted" style="margin:0 0 6px">Puts a glasses button on the screen. Tap it and all the writing gets bigger, and so do the things inside the fridge and cabinets. Tap again to go back. Drag the button anywhere you like.</p>
      ${tog('glassesBtn', v.glassesBtn, 'Show the glasses button', 'A round 👓 you can move around')}
      ${v.glassesBtn ? tog('glassesOn', v.glassesOn, 'Glasses on now', 'Same as tapping the 👓 button') : ''}
      <div style="padding:10px 0 2px"><b style="font-weight:600">How big</b>
        <div class="row wrap" style="gap:6px;margin-top:8px">${SIZES.map(([f, l]) => `<button class="chip ${v.size === f ? 'on' : ''}" data-see-size="${f}">${l} · ${Math.round(f * 100)}%</button>`).join('')}</div>
        <div class="see-sample" data-rgskip><div style="font-size:${+(15 * v.size).toFixed(1)}px"><b>Milk</b> · 1 gal · use by Dec 12</div><div class="muted" style="font-size:${+(12.5 * v.size).toFixed(1)}px">This is how small writing will look with the glasses on.</div></div>
      </div>
    </div>
    <div class="card pad" style="margin-bottom:14px">
      <h3 style="margin-bottom:4px">🔍 Magnifying glass</h3>
      <p class="small muted" style="margin:0 0 6px">Puts a magnifier button on the screen. Tap it for a glass you drag around with your finger to blow up any spot. Tap inside the glass to press what you see. Tap 🔍 again to put it away.</p>
      ${tog('magBtn', v.magBtn, 'Show the magnifier button', 'A round 🔍 you can move around')}
      <div style="padding:10px 0 2px"><b style="font-weight:600">Shape</b>
        <div class="row wrap" style="gap:6px;margin-top:8px">${SHAPES.map(([k, l, e]) => `<button class="chip see-shape ${v.shape === k ? 'on' : ''}" data-see-shape="${k}">${e} ${l}</button>`).join('')}</div></div>
      <div style="padding:12px 0 2px"><b style="font-weight:600">How much bigger</b>
        <div class="row wrap" style="gap:6px;margin-top:8px">${ZOOMS.map(z => `<button class="chip ${v.zoom === z ? 'on' : ''}" data-see-zoom="${z}">${z}×</button>`).join('')}</div></div>
      <div style="padding:12px 0 2px"><b style="font-weight:600">Size of the glass</b>
        <div class="row wrap" style="gap:6px;margin-top:8px">${LENSES.map(([k, l]) => `<button class="chip ${v.lens === k ? 'on' : ''}" data-see-lens="${k}">${l}</button>`).join('')}</div></div>
    </div>`; }

    case 'cooking': return `${head(PAGES.cooking, 'Settings')}
    <div class="card pad" style="margin-bottom:14px">
      <div class="setting"><div class="grow"><b>Household size</b><small>Default servings when planning</small></div><div class="stepper" style="height:38px"><button data-hh="-1">−</button><input value="${s.household}" readonly style="width:40px"><button data-hh="1">+</button></div></div>
      <div class="setting" style="border:0"><div class="grow"><b>“Use soon” warning</b><small>Flag items this many days before their date</small></div><div class="stepper" style="height:38px"><button data-wd="-1">−</button><input value="${s.expiryWarnDays}" readonly style="width:40px"><button data-wd="1">+</button></div></div>
    </div>
    <div class="card pad" style="margin-bottom:14px">
      <h3>Always-on-hand staples</h3>
      <p class="small muted" style="margin:4px 0 10px">Recipes treat these as stocked even if you don't track them.</p>
      <div class="row wrap" style="gap:6px" data-staples>${s.stapleIds.map(id => `<button class="chip on" data-unstaple="${id}">${FOOD_BY_ID[id]?.emoji || ''} ${esc(FOOD_BY_ID[id]?.name || id)} ✕</button>`).join('')}</div>
      <input class="input" style="margin-top:10px" placeholder="Add a staple (e.g. sugar)…" data-staple list="staple-dl"><datalist id="staple-dl"></datalist>
    </div>`;

    case 'storage': return storagePage();

    case 'report': return `${head(PAGES.report, 'Settings')}
    <div class="card pad" style="margin-bottom:14px">
      <div class="row" style="justify-content:space-between"><h3>Totals</h3><button class="btn btn-ghost btn-sm" data-week>📊 This week</button></div>
      <div class="kv"><div><small>Items tracked</small><b>${state.items.length}</b></div><div><small>Meals cooked</small><b>${cooked.length}</b></div><div><small>Tossed (waste)</small><b>${wasted.length}</b></div><div><small>Recipes saved</small><b>${state.recipes.length}</b></div></div>
      ${wasted.length ? `<p class="small muted">Most tossed: ${esc(Object.entries(wasted.reduce((a, h) => (a[h.name] = (a[h.name] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => `${n} (${c})`).join(', '))}</p>` : ''}
    </div>`;

    case 'people': return `${head(PAGES.people, 'Settings')}
    <div class="card pad" style="margin-bottom:14px">
      <div class="row" style="justify-content:flex-end;margin-bottom:6px"><button class="btn btn-ghost btn-sm" data-person-add>${icon('plus')} Add someone</button></div>
      ${(state.members || []).map(m => `<div class="setting">${avatar(m, 40)}<div class="grow"><b>${esc(m.name)}${m.id === me()?.id ? ' <span class="pill ok">you</span>' : ''}</b><small>${m.mustReset ? 'Hasn’t set a PIN yet (0000)' : 'PIN set'}</small></div><button class="btn btn-ghost btn-sm" data-pin-reset="${m.id}">Reset PIN</button>${m.id !== me()?.id ? `<button class="btn btn-ghost btn-sm" data-person-del="${m.id}" aria-label="Remove ${attr(m.name)}">${icon('trash')}</button>` : ''}</div>`).join('')}
      <p class="small muted" style="margin:8px 0 0">Reset sets a PIN back to 0000; they choose a new one next time they sign in. Change your own icon by tapping your picture at the top.</p>
    </div>
    ${me() ? (() => { const pr = { onEdit: 'tell', onRemove: 'ask', ...(me().prefs || {}) }; return `<div class="card pad" style="margin-bottom:14px">
      <b>Your boxes and things</b><p class="small muted" style="margin:2px 0 8px">When someone else changes something that's yours and isn't locked. Locked things always need your OK.</p>
      <label class="field"><span>Moves or changes</span><select class="input" data-mypref="onEdit">${[['tell', 'Tell me'], ['ask', 'Ask me first'], ['quiet', 'Don’t bother me']].map(([v, l]) => `<option value="${v}" ${pr.onEdit === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Removing it</span><select class="input" data-mypref="onRemove">${[['ask', 'Ask me first'], ['tell', 'Tell me']].map(([v, l]) => `<option value="${v}" ${pr.onRemove === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>`; })() : ''}`;

    case 'notify': return `${head(PAGES.notify, 'Settings')}
    <div class="card pad" style="margin-bottom:14px" data-tour="notify">
      <p class="small muted" style="margin:0 0 6px">${window.LarderNative?.configureNotices ? 'Shows up on this phone even when the app is closed (checks about every 15 minutes). Needs Household sync.' : 'Notifications when the app is closed work in the Android app. Here, things show up live while the app is open.'}</p>
      ${Object.entries(NOTIFY_KINDS).map(([k, l]) => `<div class="setting" style="padding:10px 4px"><div class="grow"><b style="font-weight:600">${l}</b></div><label class="toggle"><input type="checkbox" data-nk="${k}" ${notifyPrefs()[k] ? 'checked' : ''}><i></i></label></div>`).join('')}
      <div class="setting" style="padding:10px 4px"><div class="grow"><b style="font-weight:600">🔔 Sound and buzz while I'm shopping</b><br><small class="muted">When someone adds to the list during your trip</small></div><label class="toggle"><input type="checkbox" data-nk="shopAlert" ${notifyPrefs().shopAlert ? 'checked' : ''}><i></i></label></div>
      <div class="setting" style="padding:10px 4px"><div class="grow"><b style="font-weight:600">📳 Vibration</b></div><select class="input" data-nv="vib" style="width:150px">${[['off', 'Off'], ['short', 'One short buzz'], ['normal', 'Two buzzes'], ['long', 'Long'], ['sos', 'Insistent']].map(([v, l]) => `<option value="${v}" ${notifyPrefs().vib === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="setting" style="padding:10px 4px;flex-wrap:wrap"><div class="grow" style="flex:1 1 200px"><b style="font-weight:600">🔁 Repeat until seen</b><br><small class="muted">Reminds you again until you open it, swipe it away or tap Got it. Android may run a few minutes late when the phone is asleep.</small></div><select class="input" data-nv="repMin" data-num="1" style="width:150px">${[[0, 'Don’t repeat'], [2, 'Every 2 min'], [5, 'Every 5 min'], [10, 'Every 10 min'], [15, 'Every 15 min'], [30, 'Every 30 min'], [60, 'Every hour']].map(([v, l]) => `<option value="${v}" ${Number(notifyPrefs().repMin) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="setting" style="padding:10px 4px"><div class="grow"><b style="font-weight:600">How many times</b></div><select class="input" data-nv="repTimes" data-num="1" style="width:150px">${[1, 2, 3, 5, 10].map(v => `<option value="${v}" ${Number(notifyPrefs().repTimes) === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      ${[['rep_note', 'Repeat messages'], ['rep_trip', 'Repeat store runs'], ['rep_ask', 'Repeat requests for my OK'], ['rep_request', 'Repeat new list items']].map(([k, l]) => `<div class="setting" style="padding:8px 4px 8px 18px"><div class="grow">${l}</div><label class="toggle"><input type="checkbox" data-nk="${k}" ${notifyPrefs()[k] ? 'checked' : ''}><i></i></label></div>`).join('')}
      ${window.LarderNative?.requestNotifications ? '<button class="btn btn-ghost btn-sm" data-nperm style="margin-top:8px">Allow notifications on this phone</button>' : ''}
    </div>`;

    case 'stores': return `${head(PAGES.stores, 'Settings')}
    <div class="card pad" style="margin-bottom:14px" data-tour="stores">
      <p class="small muted" style="margin:0 0 10px">Save the stores you use. When someone is at one, the house sees “Poppy is at Hannaford” and their list pops up.</p>
      ${(state.stores || []).map(st => `<div class="setting"><span style="font-size:24px">${st.emoji}</span><div class="grow"><b>${esc(st.name)}</b><small>${esc(st.address || '')}</small></div><button class="btn btn-ghost btn-sm" data-store-del="${st.id}" aria-label="Remove ${attr(st.name)}">${icon('trash')}</button></div>`).join('') || '<p class="muted small">No stores saved yet.</p>'}
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn btn-brass grow" data-store-find>📍 Find stores near me</button><button class="btn btn-ghost" data-store-here>I'm at one</button></div>
      <div data-store-results></div>
      <div class="setting" style="border:0;padding-bottom:0"><div class="grow"><b>Tell the house when I'm at a store</b><small>Checks while the app is open on this phone</small></div><label class="toggle"><input type="checkbox" data-locshare ${sharing() ? 'checked' : ''}><i></i></label></div>
    </div>`;

    case 'sync': return `${head(PAGES.sync, 'Settings')}
    <div class="card pad" style="margin-bottom:14px" data-tour="sync">
      ${(() => { const si = syncInfo(); return si.code ? `
        <p class="small muted" style="margin:0 0 10px">Everyone with this code shares one kitchen. Changes sync automatically.</p>
        <div class="row" style="gap:8px;margin-bottom:10px"><div class="input grow" style="display:flex;align-items:center;font:700 18px/1 ui-monospace,Menlo,monospace;letter-spacing:.08em">${esc(si.code)}</div><button class="btn btn-ghost" data-sync-share>${icon('share')}</button></div>
        <p class="small muted" style="margin:0 0 10px">${si.status === 'offline' ? '⚠️ Offline — will catch up when you’re back online.' : `✅ Synced ${si.last ? new Date(si.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''} · version ${si.version}`}</p>
        <div class="row" style="gap:8px"><button class="btn btn-wood wood-mid grow" data-sync-now>Sync now</button><button class="btn btn-ghost" data-sync-leave>Leave</button></div>` : `
        <p class="small muted" style="margin:0 0 10px">Share your kitchen with everyone in the house: start a household, then enter its code on the other phones.</p>
        <div class="row" style="gap:8px;margin-bottom:8px"><input class="input grow" data-sync-name placeholder="Household name" value="Our Kitchen"><button class="btn btn-brass" data-sync-create>Start</button></div>
        <div class="row" style="gap:8px"><input class="input grow" data-sync-code placeholder="XXXX-XXXX-XXXX-XXXX" style="text-transform:uppercase"><button class="btn btn-ghost" data-sync-join>Join</button></div>`; })()}
    </div>`;

    case 'data': return `${head(PAGES.data, 'Settings')}
    <div class="card pad" style="margin-bottom:14px">
      <h3 style="margin-bottom:10px">Backup</h3>
      <div class="row" style="gap:8px"><button class="btn btn-ghost grow" data-export>${icon('download')} Export</button><label class="btn btn-ghost grow">${icon('upload')} Import<input type="file" accept="application/json,.json" data-import hidden></label></div>
      <p class="small muted">Everything lives on this phone. Export a backup file to move to a new phone or share with your household.</p>
    </div>
    <div class="card pad" style="margin-bottom:14px"><h3 style="margin-bottom:6px">🖥️ Weekly backup on nukebox</h3><p class="small muted" style="margin:0 0 10px" data-nbk>Checking…</p><button class="btn btn-ghost btn-block" data-nbnow>Back up now</button></div>
    <div class="card pad" style="margin-bottom:14px">
      <h3 style="margin-bottom:6px">📦 Home Inventory</h3>
      <p class="small muted" style="margin:0 0 10px">Bring the basement shelves, boxes, photos and people over from the Home Inventory app. Running it again adds nothing twice.</p>
      <button class="btn btn-wood wood-mid btn-block" data-hi>Bring in Home Inventory</button>
    </div>
    <div class="card pad" style="margin-bottom:14px">
      <button class="btn btn-wood wood-mid btn-block" data-tour-again>🧭 Replay the walkthrough</button>
      <div class="spacer"></div>
      <div class="row" style="gap:8px"><button class="btn btn-ghost grow btn-sm" data-sample>Load sample kitchen</button><button class="btn btn-danger grow btn-sm" data-wipe>Start over</button></div>
      <p class="small muted" style="margin:8px 0 0">Start over empties the kitchen and brings back the welcome screen, where you can pick an empty kitchen. People and PINs stay.</p>
    </div>`;

    default: page = ''; return home(s);
  }
}

export function render(root, params = {}) {
  const s = state.settings;
  // coming from another tab starts at the menu, unless a page was asked for
  if (params.page !== undefined || !root.querySelector('.settings-page')) { page = params.page || ''; room = null; zone = null; }
  if (foldOpen() && !page) page = Object.keys(PAGES)[0];
  host = root;
  root.innerHTML = `<div class="pad settings-page">${foldOpen() ? `<div class="fo-side">${home(s)}</div><div class="fo-main${room || zone ? '' : ' fo-root'}">${body(s)}</div>` : page ? body(s) : home(s)}</div>`;

  root.onclick = async e => {
    const nav = e.target.closest('[data-page],[data-room],[data-zone],[data-set-back]');
    if (nav) {
      haptic();
      if (nav.dataset.setBack !== undefined) return back();
      if (nav.dataset.page) page = nav.dataset.page; else if (nav.dataset.room) room = nav.dataset.room; else zone = nav.dataset.zone;
      render(root); root.scrollTop = 0; root.firstElementChild.classList.add('set-enter'); return;
    }
    const w = e.target.closest('.swatch[data-wood]'); /* <html> also carries data-wood */ if (w) { update(s => { s.settings.wood = w.dataset.wood; }, 'wood'); document.documentElement.dataset.wood = w.dataset.wood; haptic(); return; }
    const sdel = e.target.closest('[data-store-del]'); if (sdel) { removeStore(sdel.dataset.storeDel); return; }
    if (e.target.closest('[data-store-find]')) {
      const box = $('[data-store-results]', root);
      box.innerHTML = loader('Finding where you are…', ['📍', '🛒', '🏪']);
      const status = t => { const x = box.querySelector('.loader-text'); if (x) x.textContent = t; };
      try {
        const pos = await getPosition();
        const found = await findNearby(pos, status);
        box.innerHTML = found.length ? `<div class="group-h">Near you<span class="line"></span></div>${found.slice(0, 25).map((f, i) => `<div class="setting"><span style="font-size:22px">${storeEmoji(f.name)}</span><div class="grow"><b>${esc(f.name)}</b><small>${miles(f.dist)} · ${esc(f.address)}</small></div><button class="btn btn-ghost btn-sm" data-store-add="${i}">${icon('plus')}</button></div>`).join('')}` : '<p class="muted small">No stores found nearby.</p>';
        box.querySelectorAll('[data-store-add]').forEach(b => b.onclick = ev => { ev.stopPropagation(); const f = found[Number(b.dataset.storeAdd)]; toast(saveStore(f) ? `${f.name} saved` : 'Already saved', { icon: '🛒' }); });
      } catch (err) { box.innerHTML = `<p class="muted small">⚠️ ${esc(err.message)}</p>`; }
      return;
    }
    if (e.target.closest('[data-store-here]')) {
      openSheet({ title: 'Save the store you’re at', html: `<label class="field"><span>Store name</span><input class="input" data-sname placeholder="e.g. Hannaford"></label><button class="btn btn-brass btn-block" data-sok>📍 Save with my location</button>`,
        onMount: (b, close) => { b.querySelector('[data-sok]').onclick = async () => { const name = b.querySelector('[data-sname]').value.trim(); if (!name) return; try { const pos = await getPosition(); saveStore({ name, lat: pos.lat, lon: pos.lon }); close(); toast(`${name} saved`, { icon: '🛒' }); } catch (err) { toast(err.message, { icon: '⚠️' }); } }; } });
      return;
    }
    const sz = e.target.closest('.chip[data-season]'); /* <html> also carries data-season */ if (sz) { haptic(); return update(st => { st.settings.season = sz.dataset.season; }); }
    if (e.target.closest('[data-person-add]')) {
      openSheet({ title: 'Add someone', html: `<label class="field"><span>Name</span><input class="input" data-pname maxlength="20"></label><p class="small muted" style="margin-top:-6px">Their first PIN is 0000; they pick their own when they first sign in.</p><button class="btn btn-brass btn-block" data-padd>Add</button>`,
        onMount: (b, close) => { setTimeout(() => b.querySelector('[data-pname]').focus(), 200); b.querySelector('[data-padd]').onclick = async () => { const name = b.querySelector('[data-pname]').value.trim(); if (!name) return; await addMember(name); close(); toast(`${name} added — first PIN is 0000`, { icon: '👋' }); }; } });
      return;
    }
    const pr = e.target.closest('[data-pin-reset]');
    if (pr) { const m = memberById(pr.dataset.pinReset); if (await confirmBox(`Reset ${m.name}'s PIN to 0000?`, { ok: 'Reset' })) { await resetPin(m.id); toast(`${m.name} can sign in with 0000 now`, { icon: '🔐' }); } return; }
    const pd = e.target.closest('[data-person-del]');
    if (pd) { const m = memberById(pd.dataset.personDel); if (await confirmBox(`Remove ${m.name}? Their past activity stays.`, { ok: 'Remove', danger: true })) update(st => { st.members = st.members.filter(x => x.id !== m.id); }, 'member'); return; }
    if (e.target.closest('[data-sync-create]')) {
      try { const code = await createHousehold($('[data-sync-name]', root).value); toast(`Household started · ${code}`, { icon: '☁️' }); } catch (err) { toast('Couldn’t reach the cloud — check your connection', { icon: '⚠️' }); }
      return render(root);
    }
    if (e.target.closest('[data-sync-join]')) {
      const code = $('[data-sync-code]', root).value.trim();
      if (!code) return toast('Enter the code from the other phone');
      if (!await confirmBox('Joining replaces the kitchen on this phone with the shared one.', { ok: 'Join' })) return;
      try { await joinHousehold(code); toast('Joined — your kitchens are linked', { icon: '☁️' }); } catch (err) { toast(err.message.includes('No household') ? 'No household with that code' : 'Couldn’t reach the cloud', { icon: '⚠️' }); }
      return render(root);
    }
    if (e.target.closest('[data-sync-now]')) { await pull(); await push(); toast('Synced', { icon: '☁️' }); return render(root); }
    if (e.target.closest('[data-sync-leave]')) { if (await confirmBox('Stop syncing this phone? Your kitchen stays on this phone.', { ok: 'Leave' })) { leaveHousehold(); render(root); } return; }
    if (e.target.closest('[data-sync-share]')) {
      const text = `Join our kitchen on Shelf & Stock!\n\nCode: ${syncInfo().code}\n\nAndroid app: https://github.com/real-CAK3D/ShelfandStock/releases/latest/download/ShelfAndStock.apk\nOr in a browser: https://shelfandstock.vercel.app/#join=${syncInfo().code}\n\nOn the welcome screen tap “Join my household”. Keep the code in the family: it opens our kitchen.`;
      if (window.LarderNative?.share) window.LarderNative.share(text); else { try { await navigator.clipboard.writeText(text); toast('Invite copied', { icon: '📋' }); } catch { } }
      return;
    }
    if (e.target.closest('[data-week]')) return reportSheet();
    if (e.target.closest('[data-nperm]')) return askNotificationPermission();
    const sv = e.target.closest('[data-see-size],[data-see-shape],[data-see-zoom],[data-see-lens]');
    if (sv) { haptic(); const d = sv.dataset; setSee(d.seeSize ? { size: +d.seeSize } : d.seeShape ? { shape: d.seeShape } : d.seeZoom ? { zoom: +d.seeZoom } : { lens: d.seeLens }); return render(root); }
    const ics = e.target.closest('[data-iconstyle]'); if (ics) { haptic(); return update(st => { st.settings.icons = ics.dataset.iconstyle; }); }
    const cab = e.target.closest('[data-cab]'); if (cab) { haptic(); return update(s => { s.settings.cabinets = cab.dataset.cab; }); }
    const hh = e.target.closest('[data-hh]'); if (hh) return update(s => { s.settings.household = Math.max(1, s.settings.household + Number(hh.dataset.hh)); });
    const wd = e.target.closest('[data-wd]'); if (wd) return update(s => { s.settings.expiryWarnDays = Math.max(0, s.settings.expiryWarnDays + Number(wd.dataset.wd)); });
    const us = e.target.closest('[data-unstaple]'); if (us) return update(s => { s.settings.stapleIds = s.settings.stapleIds.filter(x => x !== us.dataset.unstaple); });
    if (e.target.closest('[data-addzone]')) { const id = 'z-' + uid(); room = 'other'; zone = id; update(s => { s.zones.push({ id, name: 'New storage', kind: 'other', slot: 'custom', sections: [{ id: 's-' + uid(), name: 'Shelf 1' }] }); }); root.scrollTop = 0; toast('Added — give it a name', { icon: '🧰' }); return; }
    const zd = e.target.closest('[data-zdel]');
    if (zd) {
      const z = state.zones.find(x => x.id === zd.dataset.zdel), n = state.items.filter(i => z.sections.some(s => s.id === i.sectionId)).length;
      if (await confirmBox(`Delete “${z.name}”?${n ? ` Its ${n} items move to where they’d usually go.` : ''}`, { ok: 'Delete', danger: true })) { zone = null; update(s => { s.zones = s.zones.filter(x => x.id !== z.id); s.items.forEach(i => { if (z.sections.some(sec => sec.id === i.sectionId)) i.sectionId = suggestSection(FOOD_BY_ID[i.foodId], s.zones, i); }); }, 'zone'); }
      return;
    }
    const sa = e.target.closest('[data-sadd]'); if (sa) return update(s => { s.zones.find(z => z.id === sa.dataset.sadd).sections.push({ id: 's-' + uid(), name: 'New shelf' }); });
    const sd = e.target.closest('[data-sdel]');
    if (sd) {
      const [zid, sid] = sd.dataset.sdel.split('|'); const z = state.zones.find(x => x.id === zid);
      if (z.sections.length === 1) return toast('A place needs at least one shelf');
      update(s => { const zz = s.zones.find(x => x.id === zid); zz.sections = zz.sections.filter(x => x.id !== sid); s.items.forEach(i => { if (i.sectionId === sid) i.sectionId = zz.sections[0].id; }); });
      return;
    }
    if (e.target.closest('[data-nbnow]')) { const o = $('[data-nbk]', root); o.textContent = 'Backing up… the first one copies every photo and can take a minute.'; try { const r = await nuke('/b', { task: 'backup' }, 180000); o.textContent = backupText(r.backup); haptic(20); } catch (err) { o.textContent = `Couldn’t (${err.message}). Is nukebox on?`; } return; }
    if (e.target.closest('[data-export]')) return exportData();
    if (e.target.closest('[data-hi]')) return hiImportSheet();
    if (e.target.closest('[data-tour-again]')) return actions.tour(true);
    if (e.target.closest('[data-sample]')) { if (await confirmBox('Replace your kitchen with the sample kitchen?', { ok: 'Load sample' })) { seedSample(); toast('Sample kitchen loaded', { icon: '🏠' }); actions.go('kitchen'); } return; }
    if (e.target.closest('[data-wipe]')) return startOver();
  };
  root.onchange = e => {
    const t = e.target;
    if (t.dataset.mypref) { const id = me()?.id; update(s => { const m = s.members.find(x => x.id === id); if (m) m.prefs = { ...(m.prefs || {}), [t.dataset.mypref]: t.value }; }, 'prefs'); toast('Saved', { icon: '✅' }); }
    if (t.dataset.zname) update(s => { s.zones.find(z => z.id === t.dataset.zname).name = t.value.trim() || 'Storage'; }, 'zone');
    if (t.dataset.zkind) update(s => { s.zones.find(z => z.id === t.dataset.zkind).kind = t.value; }, 'zone');
    if (t.dataset.sname) { const [zid, sid] = t.dataset.sname.split('|'); update(s => { s.zones.find(z => z.id === zid).sections.find(x => x.id === sid).name = t.value.trim() || 'Shelf'; }, 'zone'); }
    if (t.dataset.seeTog) { const k = t.dataset.seeTog; setSee(k === 'glassesBtn' && !t.checked ? { glassesBtn: false, glassesOn: false } : k === 'glassesBtn' ? { glassesBtn: true, glassesOn: true } : { [k]: t.checked }); render(root); }
    if (t.dataset.hap !== undefined) update(s => { s.settings.haptics = t.checked; });
    if (t.dataset.tote !== undefined) { update(s => { s.settings.tote = t.checked; s.settings.toteQuietUntil = 0; }, 'prefs'); import('../ui/helper.js').then(m => t.checked ? m.startHelper() : m.stopHelper()); }
    if (t.dataset.nk) setNotifyPref(t.dataset.nk, t.checked);
    if (t.dataset.nv) { setNotifyPref(t.dataset.nv, t.dataset.num ? Number(t.value) : t.value); if (t.dataset.nv === 'vib') { try { navigator.vibrate?.({ off: 0, short: 120, normal: [200, 100, 200], long: [500, 150, 500], sos: [120, 80, 120, 80, 120, 80, 400] }[t.value] || 0); } catch { } } }
    if (t.dataset.locshare !== undefined) { setSharing(t.checked); toast(t.checked ? 'The house will see when you’re at a saved store' : 'Store sharing off', { icon: '📍' }); }
    if (t.dataset.staple !== undefined) { const f = searchFoods(t.value, 1)[0]; if (f) update(s => { if (!s.settings.stapleIds.includes(f.id)) s.settings.stapleIds.push(f.id); }); t.value = ''; }
    if (t.dataset.import !== undefined && t.files[0]) importData(t.files[0]);
  };
  const nb = $('[data-nbk]', root); if (nb) { if (!brainHere()) nb.textContent = 'nukebox isn’t answering right now. It backs up by itself once a week when it’s on.'; else nuke('/b', { task: 'backup-status' }, 15000).then(r => { if (nb.isConnected) nb.textContent = backupText(r.backup); }).catch(() => { if (nb.isConnected) nb.textContent = 'It backs up by itself once a week.'; }); }
  const st = $('[data-staple]', root);
  if (st) st.oninput = () => { $('#staple-dl', root).innerHTML = searchFoods(st.value, 6).map(f => `<option value="${attr(f.name)}">`).join(''); };
}

const backupText = b => b?.last ? `Last backup ${new Date(b.last).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}. ${b.files} week${b.files === 1 ? '' : 's'} kept, ${b.photos} photos.` : 'Nothing backed up yet.';
function exportData() {
  const name = `shelfandstock-backup-${new Date().toISOString().slice(0, 10)}.json`;
  if (window.LarderNative?.saveFile) { if (!window.LarderNative.saveFile(name, JSON.stringify(state, null, 1))) toast('Couldn’t save the backup', { icon: '⚠️' }); return; }
  const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `shelfandstock-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup saved', { icon: '💾' });
}

// Start over. When this phone shares a household, ask whether to clear it for everyone or just break off this phone.
function startOver() {
  const synced = !!syncInfo().code;
  openSheet({
    title: 'Start over?',
    html: `<p style="margin:0 0 14px;color:var(--ink-2)">Every item, list, plan, recipe, store and price is erased, and the welcome screen comes back so you can pick <b>Start with an empty kitchen</b>. People and PINs stay. This can’t be undone; Export a backup first if you might want it.</p>
      ${synced ? `<button class="btn btn-danger btn-block" data-over="house">Start over for the whole house</button>
        <p class="small muted" style="margin:6px 2px 12px">Everyone’s phone gets the empty kitchen on its next sync.</p>
        <button class="btn btn-ghost btn-block" data-over="phone">Just this phone (leave the household)</button>
        <p class="small muted" style="margin:6px 2px 0">The shared kitchen stays as it is for everyone else.</p>`
      : `<button class="btn btn-danger btn-block" data-over="phone">Start over</button>`}`,
    onMount: (b, close) => b.querySelectorAll('[data-over]').forEach(btn => btn.onclick = async () => {
      b.querySelectorAll('button').forEach(x => x.disabled = true);
      if (btn.dataset.over === 'phone') leaveHousehold();
      resetAll();
      if (btn.dataset.over === 'house') { await push(); if (syncInfo().status === 'offline') { toast('Couldn’t reach the cloud; it’ll clear when you’re back online', { icon: '⚠️' }); await new Promise(r => setTimeout(r, 1500)); } }
      close(); location.reload();
    }),
  });
}

async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.items) || !Array.isArray(data.zones)) throw new Error('Not a Shelf & Stock backup');
    if (!await confirmBox(`Restore ${data.items.length} items from this backup? Your current kitchen will be replaced.`, { ok: 'Restore' })) return;
    replaceState(migrate(data)); toast('Backup restored', { icon: '✅' }); actions.go('kitchen');
  } catch (e) { toast('That file isn’t a Shelf & Stock backup', { icon: '⚠️' }); }
}

// Home Inventory → the basement: a one-time code fetches its shelves, boxes, photos and people
function hiImportSheet() {
  openSheet({
    title: '📦 Bring in Home Inventory',
    html: `<p class="small muted" style="margin:0 0 10px">Type the import code. Sections become the basement racks, boxes keep their numbers, photos, owners, locks and privacy, and people are matched by name.</p>
      <div class="row" style="gap:8px"><input class="input grow" placeholder="HI-XXXX-XXXX" autocapitalize="characters" data-hicode><button class="btn btn-brass" data-higo>Bring it in</button></div>
      <div data-hiout style="margin-top:12px"></div>`,
    onMount: (b, close) => {
      const out = b.querySelector('[data-hiout]');
      b.querySelector('[data-higo]').onclick = async () => {
        const code = b.querySelector('[data-hicode]').value.trim(); if (!code) return;
        out.innerHTML = loader('Fetching your shelves…', ['📦', '🗄️', '📷']);
        try {
          const { takeImport, applyImport } = await import('../services/hiimport.js');
          const r = await applyImport(await takeImport(code), t => { const x = out.querySelector('.loader-text'); if (x) x.textContent = t; });
          out.innerHTML = `<div class="where-banner" style="background:var(--sage-2);color:var(--sage)">✅ <span>Brought in <b>${r.boxes} box${r.boxes === 1 ? '' : 'es'}</b>, ${r.items} thing${r.items === 1 ? '' : 's'} in them and ${r.photos} photo${r.photos === 1 ? '' : 's'}, matched to ${r.people} people. It's all in the Basement.</span></div>
            <button class="btn btn-brass btn-block" style="margin-top:10px" data-hisee>Go to the basement</button>`;
          out.querySelector('[data-hisee]').onclick = () => { close(); showRoom('basement'); actions.go('kitchen'); };
          haptic(25);
        } catch (e) { out.innerHTML = `<div class="where-banner">⚠️ <span>${esc(e.message || 'That didn’t work')}. Check the code and your connection, then try again.</span></div>`; }
      };
    },
  });
}
