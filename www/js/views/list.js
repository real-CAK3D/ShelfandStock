// Shopping list: tick things off in the store, then "put away" to move them into the kitchen
// and read their real dates off the packages.

import { wide } from '../ui/fold.js';
import { state, update, subscribe, addToList, checkOffToStock, suggestions, catOf, fmtQty, sectionById, tint, activeTrips, priceInfo, money, myTripStore, storeName, aisleAt, setAisle, aisleOrder, subsFor, stillGood } from '../store.js';
import { attachPicker, subsSheet } from '../ui/foodpicker.js';
import { isShopping, startShopping, stopShopping, isLate } from '../services/shopping.js';
import { currentStore, storeEmoji, storeSearchUrl, canReadAisle, lookUpAisle } from '../services/stores.js';
import { CATEGORIES, FOOD_BY_ID } from '../data/foods.js';
import { esc, attr, icon, $, $$, toast, haptic, confetti, flyTo, openSheet, confirmBox } from '../ui/dom.js';
import { labelWalk, dateSheet } from '../ui/itemSheet.js';
import { actions } from '../router.js';
import { tripBannerHTML, tripSheet, tripDetail, liveStripHTML } from '../ui/house.js';
import { receiptFlow } from '../ui/receipt.js';
import { cartFlow } from '../ui/cart.js';
import { makeCart } from '../ui/makecart.js';
import { waitingCarts } from '../services/carts.js';
import { me, memberById, firstName, avatar } from '../services/people.js';
import { recallMatches, recallSheet } from '../services/recalls.js';
import { unitPriceSheet } from '../ui/unitprice.js';
import { inSeason } from '../data/inseason.js';
import { recipeEditor } from './recipes.js';
import { entryPic, listSheet, restockBoard } from '../ui/listadd.js';
import { totals, unitPrice, budget, noteCross, finishWalk, walkSort, learned, forgetWalk } from '../services/trip.js';
import { scanToCross, priceSheet, budgetSheet } from '../ui/shopscan.js';
import { dealForEntry, listSavings, savingsFor, priceOf, trust, forTheHouse, saleForEntry, saleById, storeSales, saleHits, isCoupon } from '../services/deals.js';

// the way in to this week's sales and the deals, with pictures of the ones for this house
function saleBanner() {
  const all = storeSales().filter(x => !isCoupon(x)), h = saleHits(), mine = all.filter(x => h.has(x.id)).sort((x, y) => h.get(y.id).rank - h.get(x.id).rank), seen = new Set();
  const pics = [...mine, ...all].filter(x => x.img && !seen.has(x.cat) && seen.add(x.cat)).slice(0, 3), n = forTheHouse().length;
  return `<button class="sale-banner" data-sales><span class="sb-t"><b>On sale this week</b><span>${all.length ? `${all.length} sales nearby${mine.length ? `, ${mine.length} on things you use` : ''}` : 'See what’s on sale nearby'}</span></span><span class="sb-p">${pics.map(x => `<img src="${attr(x.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`).join('')}</span></button>
    <div class="row" style="margin:8px 12px 0;gap:8px"><button class="btn btn-ghost grow" data-deals>🎟️ Deals &amp; coupons${n ? ` (${n})` : ''}</button><button class="btn btn-ghost grow" data-whichstore>🧭 Which store?</button></div>`;
}

const ORDER = CATEGORIES.map(c => c.id);
let morePerish = false, moreRestock = false; // the suggestion lists start short

export function render(root) {
  const open = state.shopping;
  const done = open.filter(x => x.done);
  const groups = {};
  for (const e of open) (groups[e.cat] ||= []).push(e);
  // By store: a section per store (where each thing is usually bought), "Anywhere" for the rest, aisles in order inside.
  // By aisle: the old way. Defaults to by store once anything on the list has a store.
  const byStore = (state.settings.listGroup || (open.some(e => e.store) ? 'store' : 'aisle')) === 'store';
  const aisleSort = (x, y) => (ORDER.indexOf(x.cat) + 99 * (ORDER.indexOf(x.cat) < 0)) - (ORDER.indexOf(y.cat) + 99 * (ORDER.indexOf(y.cat) < 0));
  const sections = byStore
    ? [...new Set(open.map(e => storeName(e.store)))].sort((x, y) => !x ? 1 : !y ? -1 : open.filter(e => e.store === y).length - open.filter(e => e.store === x).length || x.localeCompare(y))
        .map(st => { const items = open.filter(e => storeName(e.store) === st).sort((x, y) => { const a = aisleOrder(x.aisle), b2 = aisleOrder(y.aisle); return a[0] - b2[0] || a[1] - b2[1] || a[2].localeCompare(b2[2]) || aisleSort(x, y); }); return { name: st || 'Anywhere', emoji: st ? storeEmoji(st) : '🛒', items, total: st ? Math.round(items.reduce((a, e) => a + (priceInfo(e.foodId, e.name).byStore.find(p => p.store === st)?.price || 0) * (Number(e.qty) || 1), 0) * 100) / 100 : 0 }; })
    : ORDER.filter(c => groups[c]).concat(Object.keys(groups).filter(c => !ORDER.includes(c))).map(c => ({ name: catOf(c).name, emoji: catOf(c).emoji, items: groups[c], total: 0 }));
  const what = e => [e.brand, e.kind, e.size].filter(Boolean).join(' · ');
  const hand = e => Math.max(0, (state.members || []).findIndex(m => m.id === e.by)) % 4;
  const row = e => `<div class="lrow hand-${hand(e)} ${e.done ? 'done' : ''} ${!e.done && isLate(e) ? 'late' : ''}" data-id="${e.id}">
          <button class="cb" data-check="${e.id}" aria-label="Check ${attr(e.name)}">${icon('check')}</button>
          <button class="l-pic" data-edit="${e.id}" aria-label="Change ${attr(e.name)}">${entryPic(e, 'lthumb')}</button>
          <span class="lt" style="${tint(e.cat)}"><b>${esc(e.name)}${recalled.has(e.id) ? ' <span class="pill bad" title="Possible recall">⚠️ recall</span>' : ''}</b>${what(e) || e.aisle ? `<small class="l-what">${e.aisle ? `<span class="aisle-pill">${/^\d/.test(e.aisle) ? 'Aisle ' : ''}${esc(e.aisle)}</span> ` : ''}${esc(what(e))}</small>` : ''}${e.reasons?.length || e.by ? `<small>${e.by ? `<span class="by">${avatar(memberById(e.by), 16)} ${esc(firstName(e.by))}</span>${e.reasons?.length ? ' · ' : ''}` : ''}${esc((e.reasons || []).join(' · '))}</small>` : ''}
          ${(d => d && !e.done ? (a => `<button class="l-sub dl-pill t-${trust(d)}" data-dealpill="${e.id}">🏷️ ${esc(d.store)}: ${esc(d.valueLabel)}${a ? ` · saves ${money(a)}` : ' · check it'}</button>`)(savingsFor(d, Number(e.qty) || 1)) : !e.done ? (x => x ? `<button class="l-sub dl-pill" data-salepill="${attr(x.id)}">🛒 On sale at ${esc(x.store)}: ${esc(x.label)}</button>` : '')(saleForEntry(e)) : '')(dealForEntry(e))}
          ${!e.aisle && !e.done ? `<button class="l-sub" data-setstore="${e.id}">📍 ${e.store ? `Find the aisle at ${esc(e.store)}` : 'Add an aisle or section'}</button>` : ''}
          ${e.done ? '' : (() => { const subs = subsFor(e.foodId, e.name); return `<button class="l-sub" data-subs="${e.id}">🔁 ${subs.length ? `or ${esc(subs.map(s => s.name).join(', or '))}` : 'If it’s not there…'}</button>`; })()}
          ${byStore ? '' : `<button class="l-store" data-setstore="${e.id}">${e.store ? `${storeEmoji(e.store)} ${esc(e.store)}` : '＋ store'}</button>`}${byStore ? `<button class="l-store" data-setstore="${e.id}" aria-label="Move to another store">⇄</button>` : ''}</span>
          <span class="lq"><button class="l-qty ${Number(e.qty) > 1 ? 'many' : ''}" data-edit="${e.id}" aria-label="Change how many">${Number(e.qty) > 1 ? '×' : ''}${fmtQty(e.qty)} ${esc(e.unit === 'ea' ? '' : e.unit)}</button>${(() => { const pi = priceInfo(e.foodId, e.name), here = e.store && pi.byStore.find(p => p.store === e.store), c = pi.cheapest; return here ? `<small style="display:block;font-size:11px;color:var(--sage)">${money(here.price)}${c && c.store !== e.store && c.price < here.price ? ` · ${money(c.price)} ${esc(c.store)}` : ''}</small>` : c ? `<small style="display:block;font-size:11px;color:var(--sage)">${money(c.price)} ${esc(c.store)}</small>` : ''; })()}</span>
          <button class="icon-btn" style="width:32px;height:32px;color:var(--ink-3);background:none;border:0" data-del="${e.id}" aria-label="Remove">${icon('close')}</button>
        </div>`;
  const sugg = suggestions();

  const mineTrip = activeTrips().find(t => t.by === me()?.id);
  const perish = sugg.filter(x => x.group === 'perish' || x.group === 'few'), restock = sugg.filter(x => !x.group), checks = sugg.filter(x => x.group === 'check');
  const recalls = recallMatches(), recalled = new Set(recalls.flatMap(r => r.hits.filter(h => h.it.where === 'list').map(h => h.it.id)));
  const onList = new Set(open.filter(e => !e.done).map(e => e.foodId));
  const season = inSeason().map(id => FOOD_BY_ID[id]).filter(f => f && !onList.has(f.id));
  const suggRow = s => `<div class="sugg" style="${tint(FOOD_BY_ID[s.foodId]?.cat)}">${entryPic(s, 'lthumb')}<span class="t"><b>${esc(s.name)}</b><small>${s.icon} ${esc(s.reason)}</small></span><button class="btn btn-ghost btn-sm" data-sugg="${sugg.indexOf(s)}">${icon('plus')}</button></div>`;
  root.innerHTML = `
    ${tripBannerHTML()}
    <div data-live>${liveStripHTML()}</div>
    ${wide('<div class="fo-two fo-list"><div>')}<div class="row" style="margin:12px 12px 0;gap:8px">${mineTrip ? '' : `<button class="btn btn-wood wood-mid grow" data-trip-new>🚗 I'm going to the store</button>`}<button class="btn btn-ghost ${mineTrip ? 'grow' : ''}" data-receipt>🧾 Add receipt</button></div>
    <button class="btn btn-sage btn-block" style="margin:8px 12px 0;width:calc(100% - 24px)" data-shopmode>🛒 ${isShopping() ? 'Back to my shopping list' : 'Start shopping (full screen)'}</button>
    ${saleBanner()}
    <div class="row" style="margin:8px 12px 0;gap:8px"><button class="btn btn-ghost btn-sm grow" data-unitprice>⚖️ Which is cheaper?</button><button class="btn btn-ghost btn-sm grow" data-recipephoto>📖 Recipe photo</button><button class="btn btn-ghost btn-sm grow ${recalls.length ? 'recall-btn' : ''}" data-recalls>🛡️ ${recalls.length ? `${recalls.length} recall${recalls.length > 1 ? 's' : ''} to check` : 'Recalls'}</button></div>
    <div class="row" style="margin:8px 12px 0;gap:8px"><button class="btn btn-ghost btn-sm grow" data-fromcart>📸 List from a cart</button><button class="btn btn-ghost btn-sm grow" data-fillcart>🛒 Make a cart${waitingCarts().length ? ` (${waitingCarts().length})` : ''}</button></div>
    <div class="row" style="margin:8px 12px 0;gap:8px"><button class="btn btn-ghost btn-sm grow" data-note>📣 Message the house</button><button class="btn btn-ghost btn-sm grow" data-lights>💡 List widget</button></div>
    <button class="btn btn-brass btn-block" style="margin:8px 12px 0;width:calc(100% - 24px)" data-board>🧺 Restock from pictures</button>
    <div class="addbar" data-tour="list-add"><input class="input" placeholder="Add to list… (e.g. 2 lb apples)" data-new autocomplete="off"><button class="btn btn-brass" data-addnew aria-label="Add">${icon('plus')}</button></div>
    ${checks.length ? `<div class="section-title"><h2>Time to check</h2></div><p class="small muted" style="margin:-6px 16px 8px">You asked to be reminded about these. Running low, or still good?</p><div class="stagger">${checks.map(s => `<div class="sugg" style="${tint(FOOD_BY_ID[s.foodId]?.cat)}"><span class="em" style="width:40px;height:40px;border-radius:11px;display:grid;place-items:center">${s.emoji}</span><span class="t"><b>${esc(s.name)}</b><small>${s.icon} ${esc(s.reason)}</small></span><button class="btn btn-ghost btn-sm" data-stillgood="${s.itemId}">Still good</button><button class="btn btn-sage btn-sm" data-sugg="${sugg.indexOf(s)}">Buy</button></div>`).join('')}</div>` : ''}
    ${sugg.length ? `<div class="chips" style="margin-top:8px">${sugg.filter(x => x.group !== 'check').slice(0, 8).map(x => `<button class="chip" data-sugg="${sugg.indexOf(x)}" title="${attr(x.reason)}">${x.emoji} ${esc(x.name)} <span class="n">${x.icon}</span></button>`).join('')}</div>` : ''}
    ${done.length ? `<div style="margin:12px 12px 0"><button class="btn btn-sage btn-block" data-putaway>📦 Put away ${done.length} item${done.length > 1 ? 's' : ''} &amp; date them</button></div>` : ''}
    ${wide('</div><div>')}<div class="notepad-top wood-dark" style="margin-top:14px"></div>
    <div class="notepad" style="margin-top:0">
      ${open.length ? `<div class="seg seg-sm list-group" style="margin:6px 16px 6px 56px;width:auto" data-listgroup><button class="${byStore ? 'on' : ''}" data-v="store">🏪 By store</button><button class="${byStore ? '' : 'on'}" data-v="aisle">🥬 By aisle</button></div>` : ''}
      ${(s => s.sure || s.maybe ? `<button class="dl-strip" data-deals style="margin:4px 16px 6px 56px">🏷️ Deals on the list: <b>${money(s.sure)}</b> counted${s.maybe ? ` · +${money(s.maybe)} if you check them` : ''}</button>` : '')(listSavings(open.filter(e => !e.done)))}
      ${open.length ? sections.map(sec => `
        <div class="group-h list-sec" style="margin:4px 16px 2px 56px">${sec.emoji} ${esc(sec.name)} <span class="n">${sec.items.length}</span>${sec.total ? `<span class="sec-total">≈ ${money(sec.total)}</span>` : ''}</div>
        ${sec.items.map(row).join('')}`).join('') : `<div class="empty"><span class="big">📝</span>Your list is empty.<br><span class="small">Add things above, or grab suggestions below.</span></div>`}
    </div>
    ${open.length ? `<div class="row" style="margin:0 12px;gap:8px"><button class="btn btn-ghost grow btn-sm" data-receipt>🧾 Scan receipt</button><button class="btn btn-ghost grow btn-sm" data-share>${icon('share')} Share list</button><button class="btn btn-ghost grow btn-sm" data-clear>${icon('trash')} Clear all</button></div>` : ''}${wide('</div></div>')}
    ${perish.length ? `<div class="section-title"><h2>Pick up while you're out</h2></div><p class="small muted" style="margin:-6px 16px 8px">Going bad soon or down to the last one.</p><div class="stagger">${(morePerish ? perish : perish.slice(0, 5)).map(suggRow).join('')}</div>${perish.length > 5 ? `<button class="btn btn-ghost btn-sm btn-block" style="width:auto;margin:0 12px" data-moreperish>${morePerish ? 'Show fewer' : `Show all ${perish.length}`}</button>` : ''}` : ''}
    ${season.length ? `<div class="section-title"><h2>🌱 In season now</h2></div><p class="small muted" style="margin:-6px 16px 8px">Usually cheaper and tastier this month. Tap to add.</p><div class="chips" data-tour="season">${season.slice(0, 14).map(f => `<button class="chip" data-season-add="${f.id}" style="${tint(f.cat)}">${f.emoji} ${esc(f.name)}</button>`).join('')}</div>` : ''}
    ${restock.length ? `<div class="section-title"><h2>You should get</h2><button class="link" data-addall>Add all</button></div><div class="stagger">${(moreRestock ? restock : restock.slice(0, 6)).map(suggRow).join('')}</div>${restock.length > 6 ? `<button class="btn btn-ghost btn-sm btn-block" style="width:auto;margin:0 12px 16px" data-morerestock>${moreRestock ? 'Show fewer' : `Show all ${restock.length}`}</button>` : ''}` : ''}
  `;

  const inp = $('[data-new]', root);
  // "2 lb apples": the amount typed goes along with whichever result was tapped
  const addNew = (picked = null) => {
    const v = inp.value.trim(); if (!v) return;
    picker.hide();
    if (picked && (picked.itemId || (!picked.typed && (picked.image || picked.foodId)))) { // a known thing: how many, and where
      const a = v.match(/^(\d*\.?\d+)\s/), item = picked.itemId && state.items.find(i => i.id === picked.itemId); inp.value = ''; inp.blur();
      return listSheet({ ...(item ? { item } : { pick: picked }), qty: a ? Number(a[1]) : null });
    }
    const m = v.match(/^(\d*\.?\d+)\s*(lb|lbs|oz|gal|dozen|ea|can|cans|bag|bags|box|jar|pack|bottle)?\s+(.+)$/i);
    const amount = m ? { qty: Number(m[1]), unit: m[2] ? m[2].toLowerCase().replace(/s$/, '') : undefined } : {};
    const details = picked && !picked.typed ? { foodId: picked.foodId || undefined, emoji: picked.emoji, cat: picked.cat, unit: picked.unit, brand: picked.brand, size: picked.size } : {};
    const added = addToList({ name: picked?.name || (m ? m[3] : v), ...details, ...(amount.qty ? { qty: amount.qty } : {}), ...(amount.unit ? { unit: amount.unit } : {}) });
    haptic(); toast(added ? 'Added' : 'Already on the list — bumped the amount', { icon: '📝' });
    setTimeout(() => $('[data-new]')?.focus(), 50);
  };
  const picker = attachPicker(inp, addNew, { house: true });
  $('[data-addnew]', root).onclick = () => addNew();
  inp.onkeydown = e => { if (e.key === 'Enter') addNew(); };

  root.onclick = async e => {
    const cb = e.target.closest('[data-check]');
    if (cb) {
      return toggleCheck(cb.dataset.check);
    }
    if (e.target.closest('[data-shopmode]')) return shopMode();
    if (e.target.closest('[data-deals]')) return import('../ui/deals.js').then(m => m.dealsPage());
    if (e.target.closest('[data-sales]')) return import('../ui/deals.js').then(m => m.dealsPage('sales'));
    if (e.target.closest('[data-whichstore]')) return import('../ui/deals.js').then(m => m.planSheet());
    const sp = e.target.closest('[data-salepill]'); if (sp) { const x = saleById(sp.dataset.salepill); if (x) import('../ui/deals.js').then(m => m.saleSheet(x)); return; }
    const dp = e.target.closest('[data-dealpill]'); if (dp) { const x = state.shopping.find(y => y.id === dp.dataset.dealpill), d = x && dealForEntry(x); if (d) import('../ui/deals.js').then(m => m.dealSheet(d)); return; }
    const sb =e.target.closest('[data-subs]'); if (sb) { const x = state.shopping.find(y => y.id === sb.dataset.subs); if (x) subsSheet({ foodId: x.foodId, name: x.name, entryId: x.id }); return; }
    const sgd = e.target.closest('[data-stillgood]'); if (sgd) { stillGood(sgd.dataset.stillgood); haptic(); toast('We’ll check again later', { icon: '👍' }); return; }
    const lg = e.target.closest('[data-listgroup] [data-v]'); if (lg) { haptic(); return update(s => { s.settings.listGroup = lg.dataset.v; }); }
    const ss = e.target.closest('[data-setstore]'); if (ss) return storePicker(ss.dataset.setstore);
    const del = e.target.closest('[data-del]');
    if (del) { const row = del.closest('.lrow'); row.classList.add('leaving'); setTimeout(() => update(s => { s.shopping = s.shopping.filter(x => x.id !== del.dataset.del); }, 'list-del'), 300); return; }
    if (e.target.closest('[data-putaway]')) return putAway();
    if (e.target.closest('[data-receipt]')) return receiptFlow();
    if (e.target.closest('[data-moreperish]')) { morePerish = !morePerish; return render(root); }
    if (e.target.closest('[data-morerestock]')) { moreRestock = !moreRestock; return render(root); }
    if (e.target.closest('[data-fromcart]')) return cartFlow();
    const ed = e.target.closest('[data-edit]'); if (ed) { const x = state.shopping.find(y => y.id === ed.dataset.edit); if (x) return listSheet({ entry: x }); }
    if (e.target.closest('[data-board]')) return restockBoard();
    if (e.target.closest('[data-note]')) return import('../ui/note.js').then(m => m.noteSheet());
    if (e.target.closest('[data-lights]')) return import('../ui/note.js').then(m => m.lightSheet());
    if (e.target.closest('[data-fillcart]')) return makeCart();
    if (e.target.closest('[data-unitprice]')) return unitPriceSheet();
    if (e.target.closest('[data-recipephoto]')) return recipeEditor({ fromPhoto: true }); // read a recipe, add what's missing
    if (e.target.closest('[data-recalls]')) return recallSheet();
    const sa = e.target.closest('[data-season-add]'); if (sa) { const f = FOOD_BY_ID[sa.dataset.seasonAdd]; addToList({ foodId: f.id, name: f.name, reason: 'In season' }); haptic(); toast(`${f.name} → list`, { icon: '🌱' }); return; }
    if (e.target.closest('[data-trip-new]')) return tripSheet();
    const tr = e.target.closest('[data-trip]'); if (tr) return tripDetail(tr.dataset.trip, () => { if (state.shopping.some(x => x.done)) putAway(); else toast('Tick off what you bought, then tap Put away', { icon: '🛒' }); });
    const sg = e.target.closest('[data-sugg]');
    if (sg) { const s = sugg[Number(sg.dataset.sugg)]; addToList({ ...s, reason: s.reason }); haptic(); (sg.closest('.sugg') || sg).animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(-40px)' }], { duration: 250 }); return; }
    if (e.target.closest('[data-addall]')) { restock.forEach(s => addToList({ ...s })); haptic(20); toast(`${restock.length} added`, { icon: '🛒' }); return; }
    if (e.target.closest('[data-share]')) return shareList();
    if (e.target.closest('[data-clear]')) { if (await confirmBox('Clear the whole shopping list?', { ok: 'Clear', danger: true })) update(s => { s.shopping = []; }, 'list-clear'); return; }
    // anywhere else on a line crosses it off
    const line = e.target.closest('.lrow');
    if (line && !e.target.closest('button, a, input, select')) toggleCheck(line.dataset.id);
  };

  // swipe right = check, swipe left = remove
  $$('.lrow', root).forEach(row => {
    let x0 = null, dx = 0;
    row.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; dx = 0; row.style.transition = 'none'; }, { passive: true });
    row.addEventListener('touchmove', e => { if (x0 == null) return; dx = e.touches[0].clientX - x0; if (Math.abs(dx) > 10) row.style.transform = `translateX(${dx}px)`; row.style.background = dx > 40 ? 'var(--sage-2)' : dx < -40 ? 'var(--tomato-2)' : ''; }, { passive: true });
    row.addEventListener('touchend', () => {
      row.style.transition = ''; row.style.background = '';
      const id = row.dataset.id;
      if (dx > 90) { row.style.transform = ''; update(s => { const x = s.shopping.find(y => y.id === id); if (x) x.done = true; }, 'list-check'); haptic(15); }
      else if (dx < -90) { row.classList.add('leaving'); setTimeout(() => update(s => { s.shopping = s.shopping.filter(x => x.id !== id); }, 'list-del'), 300); haptic(15); }
      else row.style.transform = '';
      x0 = null;
    });
  });
}

function toggleCheck(id) {
  haptic(15);
  update(s => { const x = s.shopping.find(y => y.id === id); if (x) { x.done = !x.done; x.boughtAt = x.done ? currentStore()?.name || myTripStore() || x.store || '' : ''; } }, 'list-check');
  const x = state.shopping.find(y => y.id === id); if (x && isShopping()) noteCross(x, x.boughtAt);
}

// The whole phone is the list, like paper in your hand: big lines, tap to cross off, new things from home in
// red at the top, crossed-off ones sink to the bottom. The screen stays on until you leave it.
function shopMode() {
  startShopping();
  let unsub = null;
  const awake = on => { try { window.LarderNative?.keepAwake?.(on); } catch { } };
  awake(true);
  openSheet({
    cls: 'shop-full',
    title: '🛒 Shopping',
    html: `<div class="shop-prog" data-prog></div><div class="shop-cash" data-cash></div><div class="chips" data-shopstores style="margin:0 0 6px"></div>
      <div class="shop-rows" data-rows></div>
      <div class="pick-host row shop-add"><button class="btn btn-wood wood-mid" data-scan aria-label="Scan a package">📷 Scan</button><button class="btn btn-ghost" data-coupons aria-label="Coupon book">🎟️</button><input class="input grow" data-shopnew placeholder="Add…" autocomplete="off"><button class="btn btn-brass" data-shopadd aria-label="Add">${icon('plus')}</button></div>
      <button class="btn btn-sage btn-block" data-shopdone>✅ Done shopping</button>`,
    onClose: () => { unsub?.(); awake(false); },
    onMount: (b, close) => {
      const rows = b.querySelector('[data-rows]');
      // one store at a time, or all of them under their own headings; starts on the store you're at
      let only = (() => { const here = storeName(currentStore()?.name || myTripStore() || ''); return here && state.shopping.some(e => storeName(e.store) === here) ? here : null; })();
      const line = e => {
        const late = !e.done && isLate(e), subs = subsFor(e.foodId, e.name), what = [e.brand, e.kind, e.size].filter(Boolean).join(' · ');
        return `<div class="shop-row hand-${Math.max(0, (state.members || []).findIndex(m => m.id === e.by)) % 4} ${e.done ? 'done' : ''} ${late ? 'late' : ''}" role="button" tabindex="0" data-tap="${e.id}">
          <span class="shop-box">${e.done ? icon('check') : ''}</span>${entryPic(e, 'shop-pic')}
          <span class="shop-t"><b>${esc(e.name)}</b>
            ${late ? `<small class="shop-new">🔔 Just added${e.by ? ` by ${esc(firstName(e.by))}` : ''}</small>` : ''}
            ${what ? `<small>${esc(what)}</small>` : ''}
            ${subs.length && !e.done ? `<small>🔁 or ${esc(subs.map(s => s.name).join(', or '))}</small>` : ''}</span>
          ${e.aisle && !e.done ? `<span class="aisle-pill">${/^\d/.test(e.aisle) ? 'Aisle ' : ''}${esc(e.aisle)}</span>` : ''}
          <span class="shop-side"><button class="shop-price" data-price="${e.id}" aria-label="Price">${(p => p ? `${p.sure ? '' : '~'}${money(p.price * (Number(e.qty) || 1))}` : '+ $')(unitPrice(e, only || ''))}</button>
          <span class="shop-q ${Number(e.qty) > 1 ? 'many' : ''}">${Number(e.qty) > 1 ? '×' : ''}${fmtQty(e.qty)} ${esc(e.unit === 'ea' ? '' : e.unit)}</span>
          ${e.done ? '' : `<button class="shop-sub" data-subfor="${e.id}" aria-label="Substitutes for ${attr(e.name)}">🔁</button>`}</span>
        </div>`;
      };
      const draw = () => {
        const names = [...new Set(state.shopping.map(e => storeName(e.store)))].sort((x, y) => !x ? 1 : !y ? -1 : x.localeCompare(y));
        if (only != null && !names.includes(only)) only = null;
        b.querySelector('[data-shopstores]').innerHTML = names.length < 2 ? '' : [null, ...names].map(s => { const n = state.shopping.filter(e => !e.done && (s == null || storeName(e.store) === s)).length; return `<button class="chip ${s === only ? 'on' : ''}" data-so="${s == null ? '*' : attr(s)}">${s == null ? 'All stores' : s ? `${storeEmoji(s)} ${esc(s)}` : 'Anywhere'} <span class="n">${n}</span></button>`; }).join('');
        b.querySelectorAll('[data-so]').forEach(x => x.onclick = () => { only = x.dataset.so === '*' ? null : x.dataset.so; haptic(); draw(); });
        const all = state.shopping.filter(e => only == null || storeName(e.store) === only || (only && !storeName(e.store))), left = all.filter(e => !e.done);
        const walk = (x, y) => (only != null ? 0 : (!storeName(x.store) - !storeName(y.store)) || storeName(x.store).localeCompare(storeName(y.store))) || walkSort(only || x.store)(x, y);
        const late = left.filter(isLate), rest = left.filter(e => !isLate(e)).sort(walk), done = all.filter(e => e.done);
        b.querySelector('[data-prog]').innerHTML = `<b>${done.length} of ${all.length}</b> crossed off<i style="width:${all.length ? Math.round(done.length / all.length * 100) : 0}%"></i>`;
        const t = totals(all, only || ''), cap = budget(), over = cap && t.all > cap;
        b.querySelector('[data-cash]').innerHTML = `<button data-budget class="${cap && t.cart > cap ? 'over' : over ? 'near' : ''}"><b>${money(t.cart)}</b> in the cart <small>of about ${money(t.all)}${cap ? ` · budget ${money(cap)}${over ? `, ${money(t.all - cap)} over` : `, ${money(cap - t.all)} to spare`}` : ' · set a budget'}${t.noPrice ? ` · ${t.noPrice} without a price` : ''}${(s => s.sure || s.maybe ? ` · 🏷️ saving ${money(s.sure)}${s.maybe ? ` (+${money(s.maybe)} to check)` : ''}` : '')(listSavings(all))}</small>${cap ? `<i style="width:${Math.min(100, Math.round(t.cart / cap * 100))}%"></i>` : ''}</button>${only && learned(only) ? `<button class="shop-learn" data-forget>🧭 In your usual order at ${esc(only)}</button>` : ''}`;
        b.querySelector('[data-budget]').onclick = () => budgetSheet(draw);
        b.querySelector('[data-forget]')?.addEventListener('click', async () => { if (await confirmBox(`Forget the order learned for ${only}? It starts over from the aisles.`, { ok: 'Forget' })) { forgetWalk(only); draw(); } });
        let at = null; const head = e => { const s = storeName(e.store); if (names.length < 2 || s === at) return ''; at = s; return `<div class="shop-store">${s ? `${storeEmoji(s)} ${esc(s)}` : 'Anywhere'}</div>`; };
        rows.innerHTML = all.length ? [...late.map(line), ...rest.map(e => head(e) + line(e)), ...(done.length && names.length > 1 ? ['<div class="shop-store">Crossed off</div>'] : []), ...done.map(line)].join('') : '<div class="empty"><span class="big">📝</span>Nothing on the list yet.</div>';
      };
      rows.onclick = e => {
        const pr = e.target.closest('[data-price]'); if (pr) { const x = state.shopping.find(y => y.id === pr.dataset.price); if (x) priceSheet(x, only || ''); return; }
        const sb = e.target.closest('[data-subfor]');
        if (sb) { const x = state.shopping.find(y => y.id === sb.dataset.subfor); if (x) subsSheet({ foodId: x.foodId, name: x.name, entryId: x.id }); return; }
        const t = e.target.closest('[data-tap]'); if (t) toggleCheck(t.dataset.tap);
      };
      b.querySelector('[data-scan]').onclick = () => scanToCross({ list: () => state.shopping, at: () => only || '', cross: id => { const x = state.shopping.find(y => y.id === id); if (x && !x.done) toggleCheck(id); } });
      b.querySelector('[data-coupons]').onclick = () => import('../ui/deals.js').then(m => m.dealsPage('book'));
      const inp = b.querySelector('[data-shopnew]');
      const add = picked => {
        const v = (picked?.name || inp.value).trim(); if (!v) return;
        if (picked?.itemId) addToList({ itemId: picked.itemId, qty: 1 }); else addToList({ name: v, ...(picked && !picked.typed ? { foodId: picked.foodId || undefined, emoji: picked.emoji, cat: picked.cat, unit: picked.unit } : {}) });
        inp.value = ''; pick.hide(); haptic();
      };
      const pick = attachPicker(inp, add, { online: false, house: true });
      b.querySelector('[data-shopadd]').onclick = () => add();
      inp.onkeydown = e => { if (e.key === 'Enter') add(); };
      b.querySelector('[data-shopdone]').onclick = () => {
        finishWalk(); stopShopping(); close();
        if (state.shopping.some(x => x.done)) putAway(); else update(() => { }, 'list-check');
      };
      draw();
      unsub = subscribe(draw);
    },
  });
}

const SECTIONS = ['Produce', 'Bakery', 'Deli', 'Meat', 'Seafood', 'Dairy', 'Frozen', 'Canned', 'Baking', 'Cereal', 'Snacks', 'Drinks', 'Household', 'Health & Beauty', 'Pet', 'Baby'];

// Move a list entry to a store's section (or Anywhere); a new store name can be typed in.
function storePicker(id) {
  const e = state.shopping.find(x => x.id === id); if (!e) return;
  const pi = priceInfo(e.foodId, e.name);
  const names = [...new Set([...(state.stores || []).map(x => x.name), ...(state.prices || []).map(p => p.store), ...state.shopping.map(x => x.store)].map(storeName).filter(Boolean))];
  openSheet({
    title: `Where to get ${esc(e.name)}`,
    html: `${names.map(n => { const p = pi.byStore.find(x => x.store === n); return `<button class="irow" style="width:100%;text-align:left" data-pick="${attr(n)}"><span class="em">${storeEmoji(n)}</span><span class="t"><b>${esc(n)}</b>${p ? `<small>${money(p.price)} last time${pi.cheapest?.store === n && pi.byStore.length > 1 ? ' · cheapest' : ''}</small>` : ''}</span>${e.store === n ? icon('check') : ''}</button>`; }).join('')}
      <button class="irow" style="width:100%;text-align:left" data-pick=""><span class="em">🛒</span><span class="t"><b>Anywhere</b></span>${!e.store ? icon('check') : ''}</button>
      <div class="row" style="gap:8px;margin-top:8px"><input class="input grow" data-newstore placeholder="Another store…"><button class="btn btn-brass" data-addstore>${icon('plus')}</button></div>
      <div class="group-h">${e.store ? `At ${esc(storeName(e.store))}` : 'In the store'}<span class="line"></span></div>
      <div class="row" style="gap:8px"><label class="field grow" style="margin:0"><span>Aisle or section</span><input class="input" data-aisle value="${attr(e.aisle || '')}" placeholder="7, A12, Dairy…"></label><button class="btn btn-ghost" data-saveaisle style="align-self:flex-end">Save</button></div>
      <div class="row wrap" style="gap:6px;margin-top:8px">${SECTIONS.map(s => `<button class="chip ${e.aisle === s ? 'on' : ''}" data-section="${attr(s)}">${esc(s)}</button>`).join('')}</div>
      ${e.store ? `${canReadAisle() ? `<button class="btn btn-wood wood-mid btn-block" style="margin-top:10px" data-lookaisle>${storeEmoji(e.store)} Look it up at ${esc(storeName(e.store))}</button>
        <p class="small muted" style="margin:6px 2px 0">Opens ${esc(storeName(e.store))}'s site here. Set your store on the site once if it asks. If the page shows an aisle, tap it to save it for next time.</p>` : `<a class="btn btn-wood wood-mid btn-block" style="margin-top:10px" href="${attr(storeSearchUrl(e.store, e))}" target="_blank" rel="noopener">${storeEmoji(e.store)} Look it up at ${esc(storeName(e.store))}</a>
        <p class="small muted" style="margin:6px 2px 0">Opens ${esc(storeName(e.store))}'s own app or site: the real aisle and today's price. Note the aisle here and it's remembered for next time.</p>`}` : ''}`,
    onMount: (b, close) => {
      const set = n => { const st = storeName(n); update(s => { const x = s.shopping.find(y => y.id === id); if (x) { x.store = st; x.aisle = aisleAt(st, x.foodId, x.name); } }, 'list-store'); haptic(); close(); };
      const saveSpot = v => { if (e.store) setAisle(e.store, e.foodId, e.name, v); update(s => { const x = s.shopping.find(y => y.id === id); if (x) x.aisle = v.trim(); }, 'aisle'); toast('Saved', { icon: '🧭' }); close(); };
      b.querySelector('[data-saveaisle]').onclick = () => saveSpot(b.querySelector('[data-aisle]').value);
      b.querySelectorAll('[data-section]').forEach(x => x.onclick = () => saveSpot(x.dataset.section));
      b.querySelector('[data-lookaisle]')?.addEventListener('click', async () => {
        const aisle = await lookUpAisle(storeSearchUrl(e.store, e), `${storeName(e.store)}: ${e.name}`);
        if (!aisle) return;
        setAisle(e.store, e.foodId, e.name, aisle);
        update(s => { const x = s.shopping.find(y => y.id === id); if (x) x.aisle = aisle; }, 'aisle');
        toast(`${e.name}: aisle ${aisle}`, { icon: '🧭' }); close();
      });
      b.querySelectorAll('[data-pick]').forEach(x => x.onclick = () => set(x.dataset.pick));
      b.querySelector('[data-addstore]').onclick = () => { const n = b.querySelector('[data-newstore]').value.trim(); if (n) set(n); };
    },
  });
}

function putAway() {
  const done = state.shopping.filter(x => x.done);
  const placed = done.map(e => checkOffToStock(e.id, { store: e.boughtAt || '' })).filter(Boolean);
  confetti(innerWidth / 2, innerHeight * .4, 40);
  flyTo($('[data-putaway]'), '.tab[data-v=kitchen]', '📦');
  const ids = placed.map(p => p.item.id);
  openSheet({
    title: 'Put away! 📦',
    html: `<p class="muted" style="margin-top:0">${placed.length} item${placed.length > 1 ? 's are' : ' is'} in your kitchen with <b>estimated</b> dates. Want to read the real dates off the packages now?</p>
      ${placed.map(p => { const s = sectionById(p.item.sectionId); return `<div class="irow"><span class="em">${p.item.emoji}</span><span class="t"><b>${esc(p.item.name)}</b><small>📍 ${s ? esc(s.zone.name + ' › ' + s.name) : ''}</small></span><button class="btn btn-ghost btn-sm" data-one="${p.item.id}" data-b="${p.batchId || ''}">📅</button></div>`; }).join('')}
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn btn-ghost grow" data-later>Later</button><button class="btn btn-brass grow" data-walk>🏷️ Date them now</button></div>`,
    onMount: (b, close) => {
      $('[data-later]', b).onclick = () => { close(); toast('Find them anytime under Stock › Undated', { icon: '🏷️' }); };
      $('[data-walk]', b).onclick = () => { close(); labelWalk(ids, { title: 'Date your groceries' }); };
      $$('[data-one]', b).forEach(x => x.onclick = () => dateSheet(x.dataset.one, x.dataset.b || null));
    },
  });
}

async function shareList() {
  const groups = {};
  const byStore = state.settings.listGroup !== 'aisle';
  for (const e of state.shopping.filter(x => !x.done)) { const subs = subsFor(e.foodId, e.name); (groups[byStore && e.store ? e.store : byStore ? 'Anywhere' : catOf(e.cat).name] ||= []).push(`☐ ${e.name}${[e.brand, e.kind, e.size].filter(Boolean).length ? ` (${[e.brand, e.kind, e.size].filter(Boolean).join(', ')})` : ''} — ${fmtQty(e.qty)} ${e.unit}${subs.length ? `\n   or ${subs.map(s => s.name).join(', or ')}` : ''}`); }
  const text = '🛒 Shelf & Stock shopping list\n\n' + Object.entries(groups).map(([k, v]) => `${k}\n${v.join('\n')}`).join('\n\n');
  try {
    if (window.LarderNative?.share) window.LarderNative.share(text);
    else if (navigator.share) await navigator.share({ title: 'Shopping list', text });
    else { await navigator.clipboard.writeText(text); toast('List copied to clipboard', { icon: '📋' }); }
  } catch { }
}
