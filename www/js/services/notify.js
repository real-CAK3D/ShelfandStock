// Household notices for phones where the app is closed. The Android app checks for new notices
// in the background (every ~15 minutes) and shows them as notifications; it also keeps the
// home-screen widget up to date. In a browser these calls are harmless no-ops beyond the insert.

import { state, subscribe, itemStatus, needsBuying, activeTrips, who } from '../store.js';
import { syncInfo, onSyncChange } from './sync.js';

const URL = 'https://rmshsswlodfvdffnlqdy.supabase.co';
const KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU';
const PREFS = 'shelfstock.notify';
export const KINDS = { trip: 'Store runs', atstore: 'Someone is at the store', request: 'New list requests', out: 'Used the last of something', note: 'Messages from the house', ask: 'Someone asks for your OK', box: 'Changes to your boxes and things' };

export function notifyPrefs() {
  const all = { vib: 'normal', repMin: 0, repTimes: 3, rep_note: true, rep_trip: true, rep_ask: true, rep_request: false, note: true, trip: true, atstore: true, request: true, out: true, ask: true, box: true, shopAlert: true };
  try { return { ...all, ...JSON.parse(localStorage.getItem(PREFS) || '{}') }; } catch { return all; }
}
export function setNotifyPref(kind, on) {
  const p = { ...notifyPrefs(), [kind]: on };
  try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch { }
  configureNative();
}

export async function notifyHouse(kind, text, data = {}) {
  const code = syncInfo().code;
  if (!code) return;
  try {
    await fetch(`${URL}/rest/v1/rpc/shelfstock_notify`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code, p_by: who(), p_kind: kind, p_text: text, p_data: data }) });
  } catch { }
}

// Tell the Android app (if we're inside it) where to look and what this person wants to hear about.
export function configureNative() {
  const N = window.LarderNative;
  if (!N?.configureNotices) return;
  try { N.configureNotices(URL, KEY, syncInfo().code || '', who() || '', JSON.stringify(notifyPrefs())); } catch { }
}

export function askNotificationPermission() { try { window.LarderNative?.requestNotifications?.(); } catch { } }

// Home-screen widget: the shopping list and what's about to go bad.
let wt;
function updateWidget() {
  const N = window.LarderNative;
  if (!N?.updateWidget) return;
  clearTimeout(wt);
  wt = setTimeout(() => {
    const low = state.items.filter(i => needsBuying(i) && Number(i.qty) >= 0 && !state.shopping.some(x => (x.foodId && x.foodId === i.foodId) || x.name === i.name)).slice(0, 8).map(i => i.name);
    const bad = state.items.filter(i => Number(i.qty) > 0 && i.expires && ['today', 'soon'].includes(itemStatus(i).key) && itemStatus(i).days <= 2).slice(0, 6).map(i => i.name);
    // the same shape the phone fetches for itself when the app is closed
    try { N.updateWidget(JSON.stringify({ list: state.shopping.slice(0, 150).map(x => ({ id: x.id, n: x.name, q: x.qty, u: x.unit, done: !!x.done, by: x.by || '', st: x.store || '', a: x.aisle || '' })), members: (state.members || []).map(m => ({ id: m.id, n: m.name, c: m.color })), trips: activeTrips().map(t => ({ by: t.by, store: t.store, date: t.date, cutoff: t.cutoff })), low, bad })); } catch { }
  }, 800);
}

export function startNotify() {
  configureNative();
  pushLights();
  onSyncChange(configureNative);
  updateWidget();
  subscribe(updateWidget);
}

// ---------- the widget's light ----------
// each reason: what it means, its color, and whether it flashes. Kept per phone.
export const LIGHTS = [['note', 'A message: go to the store', '#e5352b'], ['new', 'New things on the list', '#2f7df6'], ['trip', 'Someone is going to the store', '#f2c200'], ['atstore', 'Someone is at the store now', '#22b455'], ['low', 'Low stock', '#ff8a1f'], ['bad', 'Going bad soon', '#a24be0']];
export function lightPrefs() { try { return JSON.parse(localStorage.getItem('widget.lights') || '{}'); } catch { return {}; } }
export function setLight(kind, p) { const all = lightPrefs(); all[kind] = { ...all[kind], ...p }; try { localStorage.setItem('widget.lights', JSON.stringify(all)); } catch { } pushLights(); }
export function pushLights() { const all = lightPrefs(); try { window.LarderNative?.widgetLights?.(JSON.stringify(Object.fromEntries(LIGHTS.map(([k, , c]) => [k, { on: all[k]?.on !== false, c: all[k]?.c || c }])))); } catch { } }

// a message that scrolls across everyone's widget (or one person's) and pops up as a notice
export const sendNote = (text, to = '') => notifyHouse('note', String(text).trim().slice(0, 140), to ? { to } : {});
