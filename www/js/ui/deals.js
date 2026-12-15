// Deals & coupons: offers for the house (from the Lewiston Savings Ledger), checking one in the store, the coupon book
// with big barcodes, which store to go to, and what the house has saved.
import { state, update, subscribe, today, money, storeName } from '../store.js';
import { openSheet, esc, attr, toast, haptic, confirmBox, $, $$, imgTag } from './dom.js';
import { pic } from './listadd.js';
import { me, firstName } from '../services/people.js';
import { getPosition, distanceM, miles, saveStore } from '../services/stores.js';
import { scanAnyCode } from '../services/vision.js';
import { barcodeSVG, canDraw } from './barcode.js';
import * as D from '../services/deals.js';

const CAT_EMOJI = { Cereal: '🥣', Snacks: '🍪', Produce: '🥬', Baking: '🧁', Beverages: '🫖', Grocery: '🛒', Household: '🧻' };
const ago = ts => { if (!ts) return 'never'; const m = Math.round((Date.now() - ts) / 6e4); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const endText = n => n == null ? 'No end date given' : n < 0 ? 'Ended' : n === 0 ? 'Ends today' : n === 1 ? 'Ends tomorrow' : `Ends in ${n} days`;
const photoPick = () => new Promise(res => { const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }); i.setAttribute('capture', 'environment'); i.onchange = () => res(i.files[0] || null); i.addEventListener('cancel', () => res(null)); i.click(); });
async function takePhoto() { const f = await photoPick(); if (!f) return null; const { shrink, savePhoto } = await import('../services/photos.js'); return savePhoto(await shrink(f, 1400, .8)); }

// ---------- a deal card ----------
export function dealCard(d, { why = '', item = null, compact = false } = {}) {
  const t = D.trust(d), p = D.priceOf(d), [kind, kEm] = D.KIND(d), end = D.endsIn(d), [tEm, tTxt] = D.TRUST[t], c = D.checkOf(d.id), not = t === 'check' && p.known ? '' : D.whyNot(d); // the badge already says it needs a check
  const img = item ? pic(item, 'dl-pic') : `<span class="dl-pic dl-em">${D.dealEmoji(d) || CAT_EMOJI[d.category] || '🏷️'}</span>`;
  return `<div class="dl-card t-${t}" data-deal="${attr(d.id)}">
    <div class="dl-top">${img}<div class="dl-what"><b>${esc(d.item)}</b><small>${esc(d.store)} · ${kEm} ${esc(kind)}${d.channel === 'online' ? ' · online only' : d.channel === 'in-person' ? ' · in store only' : ''}</small>${why ? `<small class="dl-why">⭐ ${esc(why)}</small>` : ''}</div></div>
    <div class="dl-money">${p.now != null && p.was ? `<span class="dl-now">${money(p.now)}</span><s>${money(p.was)}</s>` : `<span class="dl-now dl-lbl">${esc(d.valueLabel)}</span>`}
      ${p.each ? `<span class="dl-off">−${money(p.each)}${p.pct ? ` (${p.pct}%)` : ''}${p.min > 1 ? ` each when you buy ${p.min}` : ''}</span>` : ''}${p.unit ? `<span class="dl-unit">${money(p.unit.per)}/${p.unit.of}</span>` : ''}</div>
    <div class="dl-meta"><span class="pill dl-t">${tEm} ${esc(tTxt)}${t === 'mine' && c ? ` · ${esc(firstName(c.by))}` : ''}</span><span class="pill ${end != null && end <= 2 ? 'bad' : ''}">⏳ ${endText(end)}</span></div>
    ${!compact && not ? `<p class="dl-not">${esc(not)}</p>` : ''}
    ${compact ? '' : `<div class="dl-act">${t !== 'expired' ? `<button class="btn btn-sm ${t === 'check' ? 'btn-brass' : 'btn-ghost'}" data-dconfirm="${attr(d.id)}">${t === 'mine' ? '✏️ Re-check' : '✅ Confirm it'}</button><button class="btn btn-sm btn-sage" data-dlist="${attr(d.id)}">＋ List</button><button class="btn btn-sm btn-ghost" data-dbook="${attr(d.id)}">🎟️ Save</button>` : ''}${d.sourceUrl ? `<a class="btn btn-sm btn-ghost" href="${attr(d.sourceUrl)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</div>`}
  </div>`;
}
// what a tap on a card's buttons does (used on every screen that shows cards)
export function wireCards(root, after) {
  root.addEventListener('click', e => {
    const id = x => D.dealFeed().deals.find(d => d.id === x);
    const c = e.target.closest('[data-dconfirm]'); if (c) { const d = id(c.dataset.dconfirm); if (d) confirmSheet(d, after); return; }
    const l = e.target.closest('[data-dlist]'); if (l) { const d = id(l.dataset.dlist); if (d) { D.dealToList(d); haptic(); toast(`${d.item.split(' — ')[0]} → list`, { icon: '🏷️' }); after?.(); } return; }
    const b = e.target.closest('[data-dbook]'); if (b) { const d = id(b.dataset.dbook); if (d) couponEditor({ fromDeal: d }, after); return; }
  });
}

// one deal on its own (from a list line)
export function dealSheet(d) {
  const r = D.forTheHouse().find(x => x.d.id === d.id);
  openSheet({ title: '🏷️ Deal', html: dealCard(d, { why: r?.why, item: r?.item }), onMount: (b, close) => wireCards(b, close) });
}

// ---------- the Deals page ----------
let tab = 'us', storeOnly = '', q = '';
export function dealsPage(start = 'us') {
  tab = start; D.loadDeals(); D.loadSales();
  let un1 = null, un2 = null;
  openSheet({
    cls: 'shop-full deals-full', title: '🏷️ Deals & coupons', onClose: () => { un1?.(); un2?.(); },
    html: `<div class="seg seg-sm dl-tabs" data-tabs>${[['us', '⭐ For us'], ['sales', '🛒 Sales'], ['all', '🏷️ Offers'], ['book', '🎟️ Coupons'], ['saved', '💰 Saved']].map(([k, n]) => `<button data-t="${k}">${n}</button>`).join('')}</div><div class="dl-body" data-body></div>`,
    onMount: (b, close) => {
      const body = $('[data-body]', b);
      let was = '';
      const draw = () => {
        const side = $$('.chips', body).map(c => c.scrollLeft), now = [tab, storeOnly, saleCat, q].join('|');
        $$('[data-t]', b).forEach(x => x.classList.toggle('on', x.dataset.t === tab));
        body.innerHTML = tab === 'book' ? bookHTML() : tab === 'saved' ? savedHTML() : tab === 'sales' ? salesHTML() : dealsHTML();
        $$('.chips', body).forEach((c, i) => { c.scrollLeft = side[i] || 0; });
        if (was && now !== was) b.scrollTop = 0; was = now;
        const s = $('[data-q]', body); if (s) { s.value = q; s.oninput = () => { q = s.value; const p = s.selectionStart; draw(); const n = $('[data-q]', body); n.focus(); n.setSelectionRange(p, p); }; }
      };
      $('[data-tabs]', b).onclick = e => { const t = e.target.closest('[data-t]'); if (t) { tab = t.dataset.t; storeOnly = ''; q = ''; saleMax = 40; haptic(); draw(); } };
      wireCards(body, draw);
      body.addEventListener('click', async e => {
        const so = e.target.closest('[data-so]'); if (so) { storeOnly = so.dataset.so; saleMax = 40; haptic(); return draw(); }
        const sc = e.target.closest('[data-sc]'); if (sc) { saleCat = sc.dataset.sc; saleMax = 40; haptic(); return draw(); }
        if (e.target.closest('[data-more]')) { saleMax += 60; return draw(); }
        const sl = e.target.closest('[data-slist]'); if (sl) { const x = D.saleById(sl.dataset.slist); if (x) { D.saleToList(x); haptic(); toast(`${x.item.slice(0, 40)} → list`, { icon: '🛒' }); } return; }
        const sd = e.target.closest('[data-sdel]'); if (sd) { if (await confirmBox('Take this sale down for everyone?', { ok: 'Remove', danger: true })) D.unconfirm(sd.dataset.sdel); return; }
        if (e.target.closest('[data-addsale]')) return addSaleSheet(draw);
        if (e.target.closest('[data-srefresh]')) {
          const btn = e.target.closest('[data-srefresh]'); btn.disabled = true; btn.textContent = 'Reading the flyers…';
          try { const r = await D.refreshSales(); toast(`${r.sales} sales this week`, { icon: '🔄' }); } catch { await D.loadSales(true); toast('nukebox didn’t answer; showing the last copy', { icon: '📡' }); }
          return draw();
        }
        if (e.target.closest('[data-refresh]')) {
          const btn = e.target.closest('[data-refresh]'); btn.disabled = true; btn.textContent = 'Asking nukebox…';
          try { const r = await D.refreshFromLedger(); toast(r ? `${r.deals} offers · ${r.added} new, ${r.gone} gone, ${r.changed} changed` : 'Up to date', { icon: '🔄' }); }
          catch { await D.loadDeals(true); toast('nukebox didn’t answer; showing the last copy', { icon: '📡' }); }
          return draw();
        }
        if (e.target.closest('[data-stores]')) return storesSheet();
        if (e.target.closest('[data-plan]')) return planSheet();
        if (e.target.closest('[data-addcoupon]')) return couponEditor({}, draw);
        if (e.target.closest('[data-addcard]')) return couponEditor({ kind: 'loyalty' }, draw);
        const cp = e.target.closest('[data-coupon]'); if (cp) return showCoupon(cp.dataset.coupon, draw);
        if (e.target.closest('[data-addsave]')) return manualSaving(draw);
        if (e.target.closest('[data-policies]')) return policySheet();
      });
      un1 = subscribe(why => { if (!['sync', 'deal-check', 'coupon', 'coupon-use', 'saving', 'list-add', 'list-edit'].includes(why)) return; draw(); });
      un2 = D.onDeals(draw);
      draw();
    },
  });
}
// ---------- store sales (this week's flyers) ----------
let saleCat = '', saleMax = 40;
const SALE_CATS = [['meat', '🥩', 'Meat & fish'], ['produce', '🥬', 'Produce'], ['dairy', '🧀', 'Dairy & eggs'], ['bakery', '🍞', 'Bakery'], ['pantry', '🥫', 'Pantry'], ['frozen', '🧊', 'Frozen'], ['snacks', '🍪', 'Snacks'], ['drinks', '🥤', 'Drinks'], ['home', '🧻', 'Household'], ['pet', '🐶', 'Pets'], ['other', '🛒', 'Other']];
const saleEm = c => (SALE_CATS.find(x => x[0] === c) || SALE_CATS[10])[1];
export function saleCard(x) {
  const h = D.saleHits().get(x.id), left = x.end ? Math.round((new Date(x.end + 'T12:00') - new Date(today() + 'T12:00')) / 864e5) : null, soon = x.start && x.start > today();
  const em = `<span class="dl-pic dl-em">${saleEm(x.cat)}</span>`, img = x.photo ? imgTag('photo:' + x.photo, 'class="dl-pic"') : x.img ? `<img class="dl-pic sl-pic" src="${attr(x.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML=this.dataset.em" data-em="${attr(em)}">` : em;
  const weigh = x.cat === 'meat' && !x.unit && x.price && x.n === 1 && /roast|steak|rib|loin|brisket|ham\b|whole|breast|thigh/i.test(x.item);
  return `<div class="dl-card sl-card" data-sale="${attr(x.id)}"><div class="dl-top">${img}<div class="dl-what"><b>${esc(x.item)}</b><small>${esc(x.store)}${x.own ? ` · seen by ${esc(firstName(x.by))}` : D.isCoupon(x) ? ' coupon' : ' flyer'}</small>${h ? `<small class="dl-why">⭐ ${esc(h.why)}</small>` : ''}</div></div>
    <div class="dl-money"><span class="dl-now ${x.label.length > 14 ? 'dl-lbl' : ''}">${esc(x.label)}</span>${x.was ? `<s>${money(x.was)}</s><span class="dl-off">−${money(x.was - x.price)} (${Math.round((1 - x.price / x.was) * 100)}%)</span>` : ''}${weigh ? '<span class="dl-unit">likely per lb; the flyer doesn’t say</span>' : ''}</div>
    ${x.terms ? `<small class="muted">${esc(x.terms.replace(' · no end date shown', ''))}</small>` : ''}
    <div class="sl-foot"><span class="pill ${left != null && left <= 2 ? 'bad' : ''}">⏳ ${soon ? `Starts ${new Date(x.start + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : /no end date shown/.test(x.terms) ? 'No end date given' : endText(left)}</span>${x.own ? `<button class="btn btn-sm btn-ghost" data-sdel="${attr(x.id)}" aria-label="Remove">🗑️</button>` : ''}<button class="btn btn-sm btn-sage" data-slist="${attr(x.id)}">＋ List</button></div></div>`;
}
function salesHTML() {
  // hundreds of store coupons would bury the sales, so they're listed on their own (a search looks through both)
  const every = D.storeSales(), ql = q.trim().toLowerCase(), h = D.saleHits(), cps = every.filter(D.isCoupon), cpOnly = saleCat === 'coupon';
  const all = cpOnly ? cps : ql ? every : every.filter(x => !D.isCoupon(x)), stores = [...new Set(['Hannaford', ...every.map(x => x.store)])].sort();
  const inStore = all.filter(x => !storeOnly || x.store === storeOnly), cats = SALE_CATS.filter(([c]) => inStore.some(x => x.cat === c));
  if (saleCat && !cpOnly && !cats.some(c => c[0] === saleCat)) saleCat = '';
  const list = inStore.filter(x => (!saleCat || cpOnly || x.cat === saleCat) && (!ql || ql.split(/\s+/).every(w => `${x.item} ${x.store}`.toLowerCase().includes(w))))
    .sort((a, b) => (h.get(b.id)?.rank || 0) - (h.get(a.id)?.rank || 0) || !!b.own - !!a.own || SALE_CATS.findIndex(c => c[0] === a.cat) - SALE_CATS.findIndex(c => c[0] === b.cat));
  const yours = all.filter(x => h.has(x.id)).length;
  return `<div class="dl-find"><input class="input" data-q placeholder="Search sales, like rib roast"><button class="btn btn-brass" data-addsale>＋ Add one</button></div>
    <div class="chips"><button class="chip ${!storeOnly ? 'on' : ''}" data-so="">All stores</button>${stores.map(s => `<button class="chip ${storeOnly === s ? 'on' : ''}" data-so="${attr(s)}">${esc(s)} <span class="n">${all.filter(x => x.store === s).length}</span></button>`).join('')}</div>
    <div class="chips"><button class="chip ${!saleCat ? 'on' : ''}" data-sc="">Everything</button>${cps.length ? `<button class="chip ${cpOnly ? 'on' : ''}" data-sc="coupon">🎟️ Store coupons <span class="n">${cps.filter(x => !storeOnly || x.store === storeOnly).length}</span></button>` : ''}${cats.map(([c, e, n]) => `<button class="chip ${saleCat === c ? 'on' : ''}" data-sc="${c}">${e} ${esc(n)}</button>`).join('')}</div>
    <div class="dl-head"><span><b>${list.length}</b> ${cpOnly ? 'coupons' : 'on sale'}${!storeOnly && (!saleCat || cpOnly) && !ql && yours ? `, <b>${yours}</b> for you first` : ''}<br>Updated ${ago(Date.parse(D.salesAt()))}</span><button class="btn btn-sm btn-ghost" data-srefresh>🔄 Check now</button></div>
    ${cpOnly ? '<p class="dl-tip">Clip these on your own account with the store first, then they come off at the register.</p>' : ''}
    ${storeOnly === 'Hannaford' && !all.some(x => x.store === 'Hannaford' && !x.own) ? `<p class="dl-tip">This week’s Hannaford ad isn’t in yet. <a href="https://www.hannaford.com/savings" target="_blank" rel="noopener">Open Hannaford’s savings ↗</a>, then tap “＋ Add one” for the good ones so the whole house sees them.</p>` : ''}
    <div class="dl-cards">${list.slice(0, saleMax).map(saleCard).join('')}</div>${list.length ? '' : `<div class="empty"><span class="big">🛒</span>${all.length ? 'No sales match that.' : 'No sales yet. Tap Check now.'}</div>`}
    ${list.length > saleMax ? `<button class="btn btn-brass btn-block" data-more>Show more (${list.length - saleMax} left)</button>` : list.length ? '<p class="dl-end">That’s all of them</p>' : ''}`;
}
export function saleSheet(x) { openSheet({ title: '🛒 On sale', html: saleCard(x), onMount: (b, close) => { $('[data-slist]', b).onclick = () => { D.saleToList(x); haptic(); toast('On the list', { icon: '🛒' }); close(); }; $('[data-sdel]', b)?.addEventListener('click', () => { D.unconfirm(x.id); close(); }); } }); }
function addSaleSheet(after) {
  let photo = null; const names = [...new Set(D.LOCAL_STORES.map(s => s.name))];
  openSheet({
    title: '🛒 A sale I saw',
    html: `<label class="field"><span>Store</span><select class="input" data-s>${names.map(n => `<option ${n === (storeOnly || 'Hannaford') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="field"><span>What’s on sale</span><input class="input" data-w placeholder="Prime rib roast" maxlength="120"></label>
      <div class="row" style="gap:8px"><label class="field grow"><span>Sale price</span><input class="input" data-p inputmode="decimal"></label><label class="field grow"><span>Regular (if shown)</span><input class="input" data-was inputmode="decimal"></label></div>
      <div class="row" style="gap:8px"><label class="field grow"><span>Priced</span><select class="input" data-u><option value="">each</option><option value="lb">per lb</option></select></label><label class="field grow"><span>Kind</span><select class="input" data-c>${SALE_CATS.map(([c, e, n]) => `<option value="${c}">${e} ${esc(n)}</option>`).join('')}</select></label></div>
      <label class="field"><span>Ends (blank = a week)</span><input class="input" type="date" data-end min="${today()}"></label>
      <button class="btn btn-ghost btn-block" data-photo style="margin-bottom:8px">📷 Photo of the flyer or tag</button>
      <button class="btn btn-brass btn-block" data-ok>Share with the house</button>`,
    onMount: (b, close) => {
      const v = s => $(s, b).value.trim(), n = s => Number(v(s).replace(/[^0-9.]/g, '')) || 0;
      $('[data-photo]', b).onclick = async () => { const id = await takePhoto(); if (id) { photo = id; $('[data-photo]', b).textContent = '📷 Photo saved'; } };
      $('[data-ok]', b).onclick = () => {
        if (!v('[data-w]') || !n('[data-p]')) return toast('Type what it is and the sale price', { icon: '🛒' });
        D.addOwnSale({ store: v('[data-s]'), item: v('[data-w]'), price: n('[data-p]'), wasPrice: n('[data-was]') > n('[data-p]') ? n('[data-was]') : null, unit: v('[data-u]'), cat: v('[data-c]'), endDate: v('[data-end]') || null, photo });
        haptic(30); close(); toast('Everyone can see it now', { icon: '🛒' }); after?.();
      };
    },
  });
}

function dealsHTML() {
  const f = D.dealFeed(), ch = f.changes || {}, recent = ch.at && Date.now() - Date.parse(ch.at) < 3 * 864e5;
  const head = `<div class="dl-head"><span>${f.deals.length} offers · updated ${ago(Date.parse(f.fetchedAt))}${recent && (ch.added?.length || ch.gone?.length || ch.changed?.length) ? ` · <b>${ch.added?.length || 0} new, ${ch.gone?.length || 0} gone, ${ch.changed?.length || 0} changed</b>` : ''}</span><button class="btn btn-sm btn-ghost" data-refresh>🔄 Check now</button></div>
    <div class="row" style="gap:8px;margin:0 0 10px"><button class="btn btn-ghost btn-sm grow" data-stores>📍 Lewiston stores</button><button class="btn btn-ghost btn-sm grow" data-plan>🧭 Which store?</button><button class="btn btn-ghost btn-sm grow" data-policies>📜 Rules</button></div>`;
  if (!f.deals.length) return head + `<div class="empty"><span class="big">🏷️</span>No offers yet.<br><span class="small">nukebox brings them over from the Lewiston Savings Ledger every few hours. Tap Check now.</span></div>`;
  const ls = D.listSavings();
  const sav = `<div class="dl-totals"><div><small>Counts now</small><b>${money(ls.sure)}</b></div><div><small>If you check the rest</small><b class="muted">+${money(ls.maybe)}</b></div><small class="dl-note">On your list. Leads only count once the Ledger or someone here has checked them.</small></div>`;
  if (tab === 'us') {
    const recs = D.forTheHouse();
    return head + sav + (recs.length ? `<p class="small muted dl-intro">Deals on things your house uses, best first.</p><div class="dl-cards">${recs.map(r => dealCard(r.d, { why: r.why, item: r.item })).join('')}</div><p class="dl-end">That’s all of them</p>` : `<div class="empty"><span class="big">🔍</span>Nothing on sale matches your kitchen right now.<br><span class="small">See Sales for everything on sale this week.</span></div>`);
  }
  const stores = [...new Set(f.deals.map(d => d.store))].sort();
  const ql = q.trim().toLowerCase(), order = { mine: 0, verified: 1, check: 2, expired: 3 };
  const list = f.deals.filter(d => (!storeOnly || d.store === storeOnly) && (!ql || `${d.item} ${d.store} ${d.category}`.toLowerCase().includes(ql))).sort((a, b) => order[D.trust(a)] - order[D.trust(b)] || (D.priceOf(b).each - D.priceOf(a).each));
  return head + `<input class="input" data-q placeholder="Search deals…" style="margin-bottom:8px"><div class="chips" style="margin:0 0 8px"><button class="chip ${!storeOnly ? 'on' : ''}" data-so="">All stores</button>${stores.map(s => `<button class="chip ${storeOnly === s ? 'on' : ''}" data-so="${attr(s)}">${esc(s)} <span class="n">${f.deals.filter(d => d.store === s && !D.isExpired(d)).length}</span></button>`).join('')}</div>` + `<div class="dl-cards">${(hs => list.map(d => dealCard(d, { item: hs.find(r => r.d.id === d.id)?.item })).join(''))(D.forTheHouse())}</div><p class="dl-end">That’s all of them</p>`;
}

// ---------- confirming a deal in the store ----------
export function confirmSheet(d, after) {
  const p = D.priceOf(d), c = D.checkOf(d.id), branches = D.LOCAL_STORES.filter(s => storeName(s.name) === storeName(d.store)), fav = D.branch(d.store);
  let photo = c?.photo || null, code = null;
  openSheet({
    title: '✅ Check this deal',
    html: `<div class="dl-what" style="margin-bottom:8px"><b>${esc(d.item)}</b><small>${esc(d.store)} · ${esc(d.valueLabel)}</small></div>
      ${fav?.setFirst ? `<p class="dl-tip">📍 ${esc(fav.setFirst)}</p>` : ''}
      <p class="small muted" style="margin:4px 0 10px">${esc(d.requirements)}</p>
      ${d.sourceUrl ? `<a class="btn btn-wood wood-mid btn-block" href="${attr(d.sourceUrl)}" target="_blank" rel="noopener">Open the offer at ${esc(d.store)} ↗</a>` : ''}
      <div class="row" style="gap:8px;margin-top:12px"><label class="field grow"><span>Price now</span><input class="input" data-now inputmode="decimal" value="${c?.price ?? (p.now != null ? p.now.toFixed(2) : '')}" placeholder="3.49"></label><label class="field grow"><span>Regular price</span><input class="input" data-was inputmode="decimal" value="${c?.wasPrice ?? (p.was ? p.was.toFixed(2) : '')}" placeholder="4.29"></label></div>
      <div class="row" style="gap:8px"><label class="field grow"><span>You save</span><input class="input" data-off inputmode="decimal" value="${c?.amount ?? (p.known ? p.off.toFixed(2) : '')}" placeholder="1.00"></label><label class="field grow"><span>When you buy</span><input class="input" data-min inputmode="numeric" value="${c?.minQty ?? p.min}"></label></div>
      <label class="field"><span>Ends</span><input class="input" type="date" data-end value="${c?.endDate || d.endDate || ''}" min="${today()}"></label>
      ${branches.length > 1 ? `<div class="field"><span>Store</span><div class="chips" data-br>${branches.map(s => `<button class="chip ${(c?.store || D.storeKey(fav)) === D.storeKey(s) ? 'on' : ''}" data-k="${attr(D.storeKey(s))}">${esc(s.address.split(',')[0])}</button>`).join('')}</div></div>` : ''}
      <div class="row" style="gap:8px;margin:4px 0 10px"><button class="btn btn-ghost grow" data-photo>📷 ${photo ? 'Retake photo' : 'Photo of tag or coupon'}</button><button class="btn btn-ghost grow" data-scan>🔍 Scan coupon code</button></div>
      <div data-got class="small muted"></div>
      <label class="row" style="gap:10px;margin:6px 0 12px"><span class="toggle"><input type="checkbox" data-book ${/coupon|digital|smart/i.test(d.couponType + d.offerClass) ? 'checked' : ''}><i></i></span><span>Put it in the coupon book</span></label>
      <button class="btn btn-brass btn-block" data-ok>✅ Verified by ${esc(me()?.name || 'me')}</button>
      ${c ? `<button class="btn btn-ghost btn-block" data-undo style="margin-top:8px">Take back the check</button>` : ''}
      <p class="small muted" style="margin:10px 2px 0">A check is good for ${D.CHECK_DAYS} days, or until the deal ends. After that it’s a lead again.</p>`,
    onMount: (b, close) => {
      let brKey = c?.store?.includes('|') ? c.store : fav ? D.storeKey(fav) : '';
      $$('[data-br] [data-k]', b).forEach(x => x.onclick = () => { brKey = x.dataset.k; $$('[data-br] [data-k]', b).forEach(y => y.classList.toggle('on', y === x)); haptic(); });
      const got = () => { $('[data-got]', b).innerHTML = [photo ? '📷 Photo saved' : '', code ? `🔍 Code ${esc(code.code)} (${esc(code.format)})` : ''].filter(Boolean).join(' · '); };
      $('[data-photo]', b).onclick = async () => { const id = await takePhoto(); if (id) { photo = id; got(); } };
      $('[data-scan]', b).onclick = async () => { const r = await scanAnyCode(); if (r) { code = r; $('[data-book]', b).checked = true; got(); haptic(30); } else if (!window.LarderNative) toast('Scanning works in the Android app. Type the code in the coupon book instead.', { icon: '📷' }); };
      $('[data-undo]', b)?.addEventListener('click', () => { D.unconfirm(d.id); close(); after?.(); });
      $('[data-ok]', b).onclick = () => {
        const n = s => Number(String($(s, b).value).replace(/[^0-9.]/g, '')) || 0;
        const now = n('[data-now]'), was = n('[data-was]'); let off = n('[data-off]');
        if (!off && now && was && was > now) off = Math.round((was - now) * 100) / 100;
        if (!off && !now) return toast('Type the price you see, or how much it saves', { icon: '💲' });
        const end = $('[data-end]', b).value || null, min = Math.max(1, n('[data-min]') || 1);
        D.confirmDeal(d, { price: now, wasPrice: was, amount: off, minQty: min, endDate: end, store: brKey || d.store, photo });
        if ($('[data-book]', b).checked) D.addCoupon({ dealId: d.id, store: d.store, item: d.item, valueLabel: off ? `${money(off)} off${min > 1 ? ` ${min}` : ''}` : d.valueLabel, amount: off, minQty: min, code: code?.code || '', format: code?.format || '', photo, endDate: end, sourceUrl: d.sourceUrl, note: d.requirements });
        haptic(30); close(); toast(`Checked. It counts until ${D.checkOf(d.id)?.until}`, { icon: '✅' }); after?.();
      };
      got();
    },
  });
}

// ---------- the coupon book ----------
function bookHTML() {
  const all = (state.coupons || []), live = all.filter(c => c.kind === 'loyalty' || D.couponLive(c)), cards = live.filter(c => c.kind === 'loyalty'), cps = live.filter(c => c.kind !== 'loyalty').sort((a, b) => (a.endDate || '9') < (b.endDate || '9') ? -1 : 1);
  const used = all.filter(c => c.kind !== 'loyalty' && !D.couponLive(c)).slice(-8).reverse();
  const row = c => { const n = c.endDate ? Math.round((new Date(c.endDate + 'T23:59') - Date.now()) / 864e5) : null; return `<button class="irow cp-row" data-coupon="${attr(c.id)}"><span class="em">${c.kind === 'loyalty' ? '💳' : c.code ? '▥' : '🎟️'}</span><span class="t"><b>${esc(c.item || c.store)}</b><small>${esc(c.store)}${c.valueLabel ? ` · ${esc(c.valueLabel)}` : ''}${n != null ? ` · ${n < 0 ? 'ended' : n === 0 ? 'ends today' : `${n} days left`}` : ''}${c.uses?.length ? ` · used ${c.uses.length}×` : ''}</small></span><span class="cp-go">Show</span></button>`; };
  return `<div class="row" style="gap:8px;margin-bottom:10px"><button class="btn btn-brass grow" data-addcoupon>＋ Add a coupon</button><button class="btn btn-ghost grow" data-addcard>💳 Add a store card</button></div>
    ${cards.length ? `<div class="group-h">Store cards<span class="line"></span></div>${cards.map(row).join('')}` : ''}
    <div class="group-h">Coupons<span class="line"></span></div>${cps.length ? cps.map(row).join('') : '<p class="small muted">Nothing here yet. Save one from a deal, or scan a coupon at the store.</p>'}
    ${used.length ? `<div class="group-h">Used or ended<span class="line"></span></div>${used.map(row).join('')}` : ''}
    <p class="small muted" style="margin:12px 2px">Everything here works offline. Tap one at the register for a big, bright barcode.</p>`;
}
export function couponEditor({ fromDeal = null, kind = 'coupon', store = '' } = {}, after) {
  const d = fromDeal, p = d ? D.priceOf(d) : null;
  let code = null, photo = null;
  const stores = [...new Set(D.LOCAL_STORES.map(s => s.name))];
  openSheet({
    title: kind === 'loyalty' ? '💳 Store card' : '🎟️ Coupon',
    html: `<div class="row" style="gap:8px;margin-bottom:10px"><button class="btn btn-wood wood-mid grow" data-scan>🔍 Scan its code</button><button class="btn btn-ghost grow" data-photo>📷 Photo</button></div><div data-got class="small muted" style="margin-bottom:8px"></div>
      <label class="field"><span>Store</span><input class="input" data-store list="dl-stores" value="${attr(d?.store && !/multi/i.test(d.store) ? d.store : store)}" placeholder="Hannaford"><datalist id="dl-stores">${stores.map(s => `<option value="${attr(s)}">`).join('')}</datalist></label>
      <label class="field"><span>${kind === 'loyalty' ? 'Name on it' : 'What it’s for'}</span><input class="input" data-item value="${attr(d?.item || (kind === 'loyalty' ? 'Rewards card' : ''))}"></label>
      ${kind === 'loyalty' ? '' : `<div class="row" style="gap:8px"><label class="field grow"><span>Saves</span><input class="input" data-off inputmode="decimal" value="${p?.known ? p.off.toFixed(2) : ''}" placeholder="1.00"></label><label class="field grow"><span>When you buy</span><input class="input" data-min inputmode="numeric" value="${p?.min || 1}"></label></div>
      <label class="field"><span>Ends</span><input class="input" type="date" data-end value="${d?.endDate || ''}"></label>`}
      <label class="field"><span>Code (if you’d rather type it)</span><input class="input" data-code inputmode="text" placeholder="the numbers under the barcode, or a phone number"></label>
      <label class="field"><span>Notes</span><input class="input" data-note value="${attr(d?.requirements || '')}"></label>
      <button class="btn btn-brass btn-block" data-ok>Save to the coupon book</button>`,
    onMount: (b, close) => {
      const got = () => { $('[data-got]', b).innerHTML = [code ? `🔍 ${esc(code.format)} code read` : '', photo ? '📷 Photo saved' : ''].filter(Boolean).join(' · '); if (code) $('[data-code]', b).value = code.code; };
      $('[data-scan]', b).onclick = async () => { const r = await scanAnyCode(); if (r) { code = r; haptic(30); got(); } else if (!window.LarderNative) toast('Scanning works in the Android app; type the code below', { icon: '📷' }); };
      $('[data-photo]', b).onclick = async () => { const id = await takePhoto(); if (id) { photo = id; got(); } };
      $('[data-ok]', b).onclick = () => {
        const v = s => ($(s, b)?.value || '').trim(), typed = v('[data-code]').replace(/\s+/g, '');
        if (!typed && !photo) return toast('Scan it, type its code, or take a photo', { icon: '🎟️' });
        const fmt = code && code.code === typed ? code.format : typed ? 'TYPED' : '';
        const off = Number(v('[data-off]').replace(/[^0-9.]/g, '')) || 0, min = Math.max(1, Number(v('[data-min]')) || 1);
        D.addCoupon({ kind, dealId: d?.id, store: v('[data-store]'), item: v('[data-item]'), valueLabel: off ? `${money(off)} off${min > 1 ? ` ${min}` : ''}` : d?.valueLabel || '', amount: off, minQty: min, code: typed, format: fmt, photo, endDate: v('[data-end]') || null, note: v('[data-note]'), sourceUrl: d?.sourceUrl || '' });
        haptic(30); close(); toast('In the coupon book', { icon: '🎟️' }); after?.();
      };
    },
  });
}
// the register screen: big, bright, white
export async function showCoupon(id, after) {
  const c = D.couponById(id); if (!c) return;
  const svg = c.code && canDraw(c.format) ? await barcodeSVG(c.code, c.format) : '';
  const bright = on => { try { window.LarderNative?.brightScreen?.(on); window.LarderNative?.keepAwake?.(on); } catch { } };
  bright(true);
  openSheet({
    cls: 'shop-full cp-full', title: `${c.kind === 'loyalty' ? '💳' : '🎟️'} ${esc(c.store || 'Coupon')}`,
    html: `<div class="cp-card"><b class="cp-item">${esc(c.item)}</b>${c.valueLabel ? `<span class="cp-val">${esc(c.valueLabel)}</span>` : ''}
        ${svg ? `<div class="cp-code">${svg}</div>` : c.code ? `<div class="cp-digits">${esc(c.code)}</div><p class="small">This kind of code can’t be redrawn. Show the photo, or read the numbers to the cashier.</p>` : ''}
        ${c.photo ? `<div class="cp-photo">${imgTag('photo:' + c.photo, 'class="cp-img"')}</div>` : ''}
        <small>${[c.endDate ? `Ends ${c.endDate}` : '', c.minQty > 1 ? `Buy ${c.minQty}` : '', c.note].filter(Boolean).map(esc).join(' · ')}</small></div>
      ${c.kind === 'loyalty' ? '' : `<button class="btn btn-sage btn-block" data-used>✔️ Used it at checkout</button>`}
      <div class="row" style="gap:8px;margin-top:8px">${c.sourceUrl ? `<a class="btn btn-ghost grow" href="${attr(c.sourceUrl)}" target="_blank" rel="noopener">Offer ↗</a>` : ''}<button class="btn btn-ghost grow" data-del>🗑️ Remove</button></div>`,
    onClose: () => bright(false),
    onMount: (b, close) => {
      $('[data-used]', b)?.addEventListener('click', () => {
        openSheet({ title: 'How much did it save?', html: `<input class="input" data-a inputmode="decimal" value="${c.amount ? c.amount.toFixed(2) : ''}" placeholder="1.00" style="font-size:24px"><button class="btn btn-brass btn-block" data-ok style="margin-top:10px">Save</button>`,
          onMount: (b2, close2) => { $('[data-ok]', b2).onclick = () => { D.useCoupon(c.id, Number($('[data-a]', b2).value.replace(/[^0-9.]/g, '')) || c.amount); haptic(30); close2(); close(); toast('Nice. It’s in your savings.', { icon: '💰' }); after?.(); }; } });
      });
      $('[data-del]', b).onclick = async () => { if (await confirmBox('Take this out of the coupon book?', { ok: 'Remove', danger: true })) { D.removeCoupon(c.id); close(); after?.(); } };
    },
  });
}

// ---------- saved ----------
function savedHTML() {
  const h = D.savingsHistory(), mon = k => new Date(k + '-15').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const bars = (rows, max = Math.max(1, ...rows.map(r => r[1]))) => rows.map(([k, v]) => `<div class="sv-bar"><span>${esc(k)}</span><i style="width:${Math.round(v / max * 100)}%"></i><b>${money(v)}</b></div>`).join('');
  return `<div class="dl-totals"><div><small>This month</small><b>${money(h.thisMonth)}</b></div><div><small>All time</small><b>${money(h.total)}</b></div></div>
    <div class="dl-totals"><div><small>Planned on the list</small><b>${money(h.planned.sure)}</b></div><div><small>Waiting on a check</small><b class="muted">${money(h.planned.maybe)}</b></div></div>
    <button class="btn btn-ghost btn-block" data-addsave style="margin:4px 0 8px">＋ Add a saving from a receipt</button>
    ${h.byMonth.length ? `<div class="group-h">By month<span class="line"></span></div>${bars(h.byMonth.slice(0, 6).map(([k, v]) => [mon(k), v]))}` : ''}
    ${h.byStore.length ? `<div class="group-h">By store<span class="line"></span></div>${bars(h.byStore)}` : ''}
    ${h.byCat.length > 1 ? `<div class="group-h">By kind of food<span class="line"></span></div>${bars(h.byCat)}` : ''}
    ${h.missed.length ? `<div class="group-h">Coupons that ran out unused<span class="line"></span></div>${h.missed.slice(-10).reverse().map(c => `<div class="irow"><span class="em">⌛</span><span class="t"><b>${esc(c.item)}</b><small>${esc(c.store)} · ${esc(c.valueLabel)} · ended ${esc(c.endDate)}</small></span></div>`).join('')}` : ''}
    ${h.rows.length ? `<div class="group-h">Recent<span class="line"></span></div>${h.rows.slice(0, 25).map(r => `<div class="irow"><span class="em">💰</span><span class="t"><b>${esc(r.what || 'Saving')}</b><small>${esc(r.store)} · ${new Date(r.ts).toLocaleDateString()} · ${esc(firstName(r.by))}</small></span><b>${money(r.amount)}</b></div>`).join('')}` : '<div class="empty"><span class="big">💰</span>Nothing saved yet.<br><span class="small">Tap “Used it” on a coupon at the register, or add a saving off a receipt.</span></div>'}`;
}
function manualSaving(after) {
  openSheet({
    title: '💰 Add a saving', html: `<label class="field"><span>Store</span><input class="input" data-s list="dl-stores2" placeholder="Hannaford"><datalist id="dl-stores2">${[...new Set(D.LOCAL_STORES.map(s => s.name))].map(s => `<option value="${attr(s)}">`).join('')}</datalist></label><label class="field"><span>What</span><input class="input" data-w placeholder="Strawberries sale"></label><label class="field"><span>Saved</span><input class="input" data-a inputmode="decimal" placeholder="0.99"></label><button class="btn btn-brass btn-block" data-ok>Save</button>`,
    onMount: (b, close) => { $('[data-ok]', b).onclick = () => { const a = Number($('[data-a]', b).value.replace(/[^0-9.]/g, '')); if (!(a > 0)) return toast('How much did it save?', { icon: '💲' }); D.noteSaving({ store: $('[data-s]', b).value.trim(), what: $('[data-w]', b).value.trim(), amount: a }); close(); after?.(); }; },
  });
}

// ---------- stores ----------
let pos = null;
async function here() { if (pos) return pos; try { pos = await getPosition({ enableHighAccuracy: false, maximumAge: 300000 }); } catch { pos = null; } return pos; }
export async function storesSheet() {
  const p = await here(), favs = new Set(state.settings.favStores || []);
  const rows = D.LOCAL_STORES.map(s => ({ s, d: p ? distanceM(p, s) : null, o: D.openNow(s.hours), pol: D.policyFor(s.name) })).sort((a, b) => (favs.has(D.storeKey(b.s)) - favs.has(D.storeKey(a.s))) || (a.d ?? 0) - (b.d ?? 0));
  openSheet({
    title: '📍 Lewiston stores',
    html: `${p ? '' : '<p class="small muted">Turn on location to see how far each one is.</p>'}${rows.map(({ s, d, o, pol }) => `<div class="st-card ${favs.has(D.storeKey(s)) ? 'fav' : ''}"><div class="st-top"><b>${esc(s.name)}</b><button class="st-star" data-fav="${attr(D.storeKey(s))}" aria-label="Favorite">${favs.has(D.storeKey(s)) ? '★' : '☆'}</button></div>
        <small>${esc(s.address)}${d != null ? ` · ${miles(d)}` : ''}</small>
        ${o ? `<small class="${o.open ? 'st-open' : 'st-shut'}">${esc(o.text)}</small>` : '<small class="muted">Hours not listed</small>'}
        ${pol ? `<small>🛒 ${esc(pol.online)}</small><small>✂️ ${esc(pol.stacking)}</small>` : ''}
        ${s.setFirst ? `<small class="dl-tip">📍 ${esc(s.setFirst)}</small>` : ''}
        <div class="row" style="gap:6px;margin-top:6px">${s.site ? `<a class="btn btn-sm btn-ghost" href="${attr(s.site)}" target="_blank" rel="noopener">Open ↗</a>` : ''}<a class="btn btn-sm btn-ghost" href="${attr(D.directionsUrl(s))}" target="_blank" rel="noopener">🧭 Directions</a><button class="btn btn-sm btn-ghost" data-save="${attr(D.storeKey(s))}">＋ My stores</button></div></div>`).join('')}
      <p class="small muted">Addresses and hours from OpenStreetMap. Hours can be out of date, so check before a late trip.</p>`,
    onMount: (b, close) => {
      b.onclick = e => {
        const f = e.target.closest('[data-fav]'); if (f) { const k = f.dataset.fav, chain = k.split('|')[0]; update(s => { s.settings.favStores = [...(s.settings.favStores || []).filter(x => !x.startsWith(chain + '|')), ...(favs.has(k) ? [] : [k])]; }, 'prefs'); haptic(); close(); setTimeout(storesSheet, 280); return; }
        const sv = e.target.closest('[data-save]'); if (sv) { const s = D.LOCAL_STORES.find(x => D.storeKey(x) === sv.dataset.save); toast(saveStore({ name: s.name, lat: s.lat, lon: s.lon, address: s.address }) ? `${s.name} saved to your stores` : 'Already in your stores', { icon: '📍' }); }
      };
    },
  });
}
function policySheet() {
  const ps = D.dealFeed().policies;
  openSheet({ title: '📜 Coupon rules', html: ps.length ? ps.map(p => `<div class="st-card"><b>${esc(p.store)}</b><small>✂️ ${esc(p.stacking)}</small><small>🛒 ${esc(p.online)}</small><small class="muted">${p.confidence === 'verified' ? 'Verified' : 'Unverified'} · ${esc(String(p.validatedAt).slice(0, 10))}${p.sourceUrl ? ` · <a href="${attr(p.sourceUrl)}" target="_blank" rel="noopener">source ↗</a>` : ''}</small></div>`).join('') : '<p class="muted">No rules yet.</p>' });
}

// ---------- which store ----------
export async function planSheet() {
  const p = await here(), open = state.shopping.filter(e => !e.done);
  if (!open.length) return toast('Put some things on the list first', { icon: '📝' });
  const r = D.planTrip(p, open);
  const line = x => `<div class="pl-row ${r.best && x.store === r.best.store ? 'best' : ''}"><b>${esc(x.store)}</b><small>${esc(x.branch.address.split(',')[0])} · ${x.miles} mi round trip</small><span>${money(x.total)}${x.off ? ` <small class="dl-off">−${money(x.off)} deals</small>` : ''}</span><span class="muted">+ ${money(x.drive)} drive</span><b class="pl-all">${money(x.all)}</b>${x.missing ? `<small class="muted">${x.missing} thing${x.missing > 1 ? 's' : ''} without a price there</small>` : ''}</div>`;
  const near = r.rows.slice().sort((a, b) => a.miles - b.miles)[0], cheap = r.rows.slice().sort((a, b) => a.total - b.total)[0];
  const say = !r.best ? 'There aren’t enough prices yet. Scan receipts or type prices in shopping mode, and this gets smarter.'
    : cheap && near && cheap.store !== near.store ? (cheap.all < near.all ? `${cheap.store} saves ${money(near.total - cheap.total)} on the list, and still wins by ${money(near.all - cheap.all)} after the extra driving.` : `${cheap.store} saves ${money(near.total - cheap.total)}, but ${near.store} is closer. After driving, ${near.store} wins by ${money(cheap.all - near.all)}.`)
    : `${r.best.store} is the best trip: ${money(r.best.all)} with driving.`;
  openSheet({
    title: '🧭 Which store?',
    html: `<p class="pl-say">${esc(say)}</p>${r.split ? `<div class="pl-split">🔀 Splitting between <b>${esc(r.split.stores.join(' and '))}</b> comes to ${money(r.split.all)} with ${r.split.miles} mi of driving: ${money(r.best.all - r.split.all)} better.<button class="btn btn-sm btn-sage" data-split style="margin-top:6px">Sort the list that way</button></div>` : ''}
      ${r.rows.map(line).join('')}
      <p class="small muted" style="margin-top:10px">Uses the prices your house has paid or checked, minus deals that count. Driving at ${money(r.mileCost)} a mile <button class="link" data-mile>change</button>. ${p ? 'Distances from where you are.' : 'Location is off, so distances are from the middle of Lewiston.'}</p>
      ${open.filter(e => D.dealForEntry(e)).some(e => D.priceOf(D.dealForEntry(e)).min > 1) ? `<div class="group-h">Deals that need more than one<span class="line"></span></div>${open.map(e => ({ e, d: D.dealForEntry(e) })).filter(x => x.d && D.priceOf(x.d).min > 1).map(x => `<div class="irow"><span class="em">✖️${D.priceOf(x.d).min}</span><span class="t"><b>${esc(x.e.name)}</b><small>${esc(x.d.valueLabel)} at ${esc(x.d.store)} · you have ${esc(String(x.e.qty))} on the list</small></span></div>`).join('')}` : ''}`,
    onMount: (b, close) => {
      $('[data-split]', b)?.addEventListener('click', () => { update(s => { for (const e of s.shopping) if (r.split.where[e.id]) e.store = r.split.where[e.id]; }, 'list-store'); haptic(30); close(); toast('List sorted by store', { icon: '🔀' }); });
      $('[data-mile]', b).onclick = () => openSheet({ title: 'Cost of driving', html: `<label class="field"><span>Dollars per mile (gas and wear)</span><input class="input" data-m inputmode="decimal" value="${D.MILE_COST()}"></label><button class="btn btn-brass btn-block" data-ok>Save</button>`, onMount: (b2, c2) => { $('[data-ok]', b2).onclick = () => { const v = Number($('[data-m]', b2).value); if (v > 0) update(s => { s.settings.mileCost = v; }, 'prefs'); c2(); close(); setTimeout(planSheet, 280); }; } });
    },
  });
}
