// Make a cart: pick a store, pick a way (everything needed, your own picks, the cheapest split, or the same again),
// check it, then fill it on the store's own page. The order is always placed by a person, on that page.

import { storeName, fmtDate, today, addDays } from '../store.js';
import * as C from '../services/carts.js';
import { storeSearchUrl } from '../services/stores.js';
import { openSheet, confirmBox, esc, attr, imgOrEmoji, toast, haptic, $ } from './dom.js';

const money = n => '$' + (Number(n) || 0).toFixed(2);
const WAYS = [
  ['auto', '⚡', 'Auto cart', 'Everything you’re low on or out of, plus your list. You check it first.'],
  ['pick', '☑️', 'Pick your own', 'Tap only the things you want this time.'],
  ['split', '💸', 'Cheapest split', 'Puts each thing at the store where it costs least.'],
  ['again', '🔁', 'Same again', 'Repeat a cart, a shopping day, or what you buy most.'],
];
const TIMES = ['Any time', 'Morning', 'Midday', 'Afternoon', 'Evening'];
const GROUPS = [['On your list', ['list']], ['Running low, out, or needed', ['need']], ['Going off soon, or down to the last one', ['maybe']], ['Added by you', ['kitchen', 'typed']], ['Last time', ['again']]];
const things = n => `${n} thing${n === 1 ? '' : 's'}`;

export function makeCart() {
  let step = 'start', way = '', store = 'Hannaford', lines = [], q = '', split = null, after = null, via = 'items', allMaybe = false;
  let how = 'pickup', day = '', time = TIMES[0], busy = false;
  const on = () => lines.filter(l => l.on && !l.in), at = s => on().filter(l => l.store === storeName(s));
  const others = () => on().filter(l => l.store !== storeName(store)); // what's left for another store
  const sum = ls => ls.reduce((n, l) => n + (l.prod?.price || 0) * l.qty, 0);

  openSheet({
    cls: 'shop-full deals-full mc-full', title: '🛒 Make a cart',
    html: '<div data-mc></div><div class="mc-foot" data-foot hidden></div>',
    onMount: (b, close) => {
      const body = $('[data-mc]', b), foot = $('[data-foot]', b);
      const draw = () => {
        const [h, f] = ({ start: startHTML, again: againHTML, items: itemsHTML, stores: storesHTML, review: reviewHTML, list: listHTML, links: linksHTML, after: afterHTML })[step]();
        const keep = b.scrollTop; body.innerHTML = h; foot.innerHTML = f || ''; foot.hidden = !f; b.scrollTop = keep;
      };
      const go = s => { step = s; if (s === 'stores' || s === 'items') via = s; draw(); b.scrollTop = 0; };

      // ---- the pages ----
      const back = (to, label) => `<button class="mc-back" data-go="${to}">‹ ${esc(label)}</button>`;
      const about = l => esc([l.brand, l.size].filter(Boolean).join(' · '));
      const steps = l => `<span class="mc-qty"><button data-less aria-label="Fewer">−</button><b>${l.qty}</b><button data-plus aria-label="More">＋</button></span>`;

      function startHTML() {
        const st = C.cartStore(store);
        const wait = C.waitingCarts().map(c => `<div class="mc-wait"><b>${esc(c.store)} cart: ${things(c.lines.length)}${c.total ? `, ${money(c.total)}` : ''}</b><small>Filled ${esc(fmtDate(new Date(c.ts).toLocaleDateString('en-CA')))}. Not marked as ordered yet.</small><div class="mc-btns"><button class="btn btn-sm btn-sage" data-ordered="${attr(c.id)}">✓ I ordered it</button>${C.cartStore(c.store)?.cart ? `<button class="btn btn-sm btn-ghost" data-opencart="${attr(c.store)}">Open the cart</button>` : ''}<button class="btn btn-sm btn-ghost" data-dropcart="${attr(c.id)}">Remove</button></div></div>`).join('');
        return [`${wait}<h3 class="mc-h">1. Which store?</h3>
          <div class="mc-stores">${C.CART_STORES.map(s => `<button class="mc-store ${store === s.name ? 'on' : ''}" data-store="${attr(s.name)}"><span>${s.emoji}</span><b>${esc(s.name)}</b><small>${esc(s.note)}</small></button>`).join('')}<button class="mc-store ${store === '' ? 'on' : ''}" data-store=""><span>🤷</span><b>Pick items first</b><small>Sort out stores after</small></button></div>
          ${st?.how === 'auto' && !C.canOpenCart() ? '<p class="dl-tip">Filling by itself works in the Android app. Here, you get a link to each thing instead.</p>' : ''}
          <h3 class="mc-h">2. How?</h3>
          ${WAYS.map(([k, e, n, d]) => `<button class="mc-way" data-way="${k}"><span>${e}</span><span class="t"><b>${n}</b><small>${d}</small></span><i>›</i></button>`).join('')}
          <p class="dl-tip">Nothing gets bought from here. You sign in and place the order on the store’s own page, so this app never keeps your password or card.</p>`];
      }
      function againHTML() {
        return [`${back('start', 'Stores')}<h3 class="mc-h">Which one again?</h3>${C.repeats().map(x => `<button class="mc-way" data-again="${attr(x.id)}"><span>${x.emoji}</span><span class="t"><b>${esc(x.title)}</b><small>${things(x.lines.length)}: ${esc(x.lines.slice(0, 4).map(l => l.name).join(', '))}</small></span><i>›</i></button>`).join('') || '<div class="empty"><span class="big">🔁</span>Nothing to repeat yet.<br><span class="small">Once you make a cart or put groceries away, it shows up here.</span></div>'}`];
      }
      const row = l => `<div class="mc-row ${l.on ? 'on' : ''}" data-k="${l.k}"><button class="mc-tick" data-tick aria-pressed="${l.on}" aria-label="${l.on ? 'Leave out' : 'Add'} ${attr(l.name)}">${l.on ? '✓' : ''}</button><span class="mc-pic">${imgOrEmoji(l)}</span><span class="t"><b>${esc(l.name)}</b><small>${about(l)}</small><small>${esc(l.why)}${store && l.usual && l.usual !== storeName(store) ? ` · usually ${esc(l.usual)}` : ''}</small></span>${l.on ? steps(l) : ''}</div>`;
      function itemsHTML() {
        const found = q.trim().length > 1 ? C.kitchenSearch(q, lines) : [], n = on().length, rest = lines.filter(l => !l.in);
        return [`${back('start', 'Stores')}<h3 class="mc-h">${way === 'pick' ? 'Tap what you want' : 'Check what goes in'}${store ? ` <small>for ${esc(store)}</small>` : ''}</h3>
          <div class="dl-find"><input class="input" data-q placeholder="Add something else" value="${attr(q)}" enterkeyhint="done"><button class="btn btn-brass" data-typed>＋ Add</button></div>
          ${found.map(l => `<button class="mc-row" data-found="${attr(l.itemId)}"><span class="mc-pic">${imgOrEmoji(l)}</span><span class="t"><b>${esc(l.name)}</b><small>${about(l)}</small></span><span class="mc-plus">＋</span></button>`).join('')}
          ${GROUPS.map(([t, from]) => { const g = rest.filter(l => from.includes(l.from)); return g.length ? `<div class="group-h">${t}<span class="line"></span><button class="link" data-all="${attr(t)}">${g.every(l => l.on) ? 'None' : 'All'}</button></div>${(from[0] === 'maybe' && !allMaybe ? g.filter((l, i) => l.on || i < 6) : g).map(row).join('')}${from[0] === 'maybe' && !allMaybe && g.length > 6 ? `<button class="btn btn-ghost btn-block" data-allmaybe>Show all ${g.length}</button>` : ''}` : ''; }).join('')}
          ${rest.length ? '' : '<div class="empty"><span class="big">🎉</span>Nothing is on the list or running low.<br><span class="small">Type something above to add it.</span></div>'}`,
        n ? `<button class="btn btn-brass btn-block" data-next>${nextLabel(n)}</button>` : ''];
      }
      function nextLabel(n) {
        const st = C.cartStore(store);
        if (!store || way === 'split') return `Next: sort ${things(n)} by store`;
        return st.how === 'auto' && C.canOpenCart() ? `Find ${things(n)} at ${esc(store)}` : st.how === 'list' ? `Make the list (${n})` : `Start the ${esc(store)} cart (${n})`;
      }
      function storesHTML() {
        const by = [...new Set(on().map(l => l.store))], many = by.length > 1;
        const say = split ? `${split.save > 0.05 ? `Splitting saves about <b>${money(split.save)}</b>${split.far.length ? `, but I don’t know how far ${esc(split.far.join(' or '))} is, so <b>count the drive yourself</b>` : split.drive ? `, and the extra driving costs about ${money(split.drive)}, so ${split.save > split.drive ? 'it’s worth it' : '<b>one store is better this time</b>'}` : ''}.` : 'I don’t know a cheaper store for any of these yet.'} I had two prices to compare for ${split.compared} of ${on().length}. Sizes can differ between stores.` : many ? 'Each store is its own cart and its own pickup. Move things around, or get everything at one.' : '';
        return [`${back('items', 'Items')}<h3 class="mc-h">${many ? `⚠️ These are at ${by.length} stores` : `All at ${esc(by[0] || '')}`}</h3>${say ? `<p class="dl-tip">${say}</p>` : ''}
          ${many ? `<div class="chips">${C.CART_STORES.filter(s => by.includes(storeName(s.name)) || s.name === 'Hannaford').map(s => `<button class="chip" data-allat="${attr(s.name)}">All at ${esc(s.name)}</button>`).join('')}</div>` : ''}
          ${by.map(s => { const g = at(s), st = C.cartStore(s); return `<div class="dl-card"><div class="mc-sh"><b>${st?.emoji || '🛒'} ${esc(s)}</b><span>${things(g.length)}</span></div>${g.map(l => `<div class="mc-line" data-k="${l.k}"><span class="t"><b>${esc(l.name)} × ${l.qty}</b>${l.storeWhy ? `<small>${esc(l.storeWhy)}</small>` : ''}</span><select class="input" data-move aria-label="Store for ${attr(l.name)}">${C.CART_STORES.map(x => `<option ${storeName(x.name) === s ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>`).join('')}<button class="btn btn-brass btn-block" data-make="${attr(s)}">${st?.how === 'list' ? 'Make this list' : 'Make this cart'}</button></div>`; }).join('')}`];
      }
      function reviewHTML() {
        const ls = at(store), ok = ls.filter(l => l.prod), no = ls.filter(l => !l.prod);
        const card = l => `<div class="dl-card" data-k="${l.k}"><div class="dl-top">${l.prod.img ? `<img class="dl-pic sl-pic" src="${attr(l.prod.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : `<span class="dl-pic dl-em">${esc(l.emoji)}</span>`}<div class="dl-what"><b>${esc(l.prod.name)}</b><small>${esc(l.prod.size.toLowerCase())}</small><small class="${l.exact ? 'dl-why' : 'mc-check'}">${l.exact ? '✓ Same barcode as yours' : `Closest to “${esc(l.name)}”. Check it`}</small></div></div>
            <div class="mc-buy"><span class="dl-now">${l.prod.price != null ? money(l.prod.price * l.qty) : 'No price'}</span>${l.prod.was ? '<span class="dl-off">On sale</span>' : ''}${steps(l)}</div>
            ${l.prod.weigh ? '<small class="muted">Sold by weight, so the final price can differ a little.</small>' : ''}${l.prod.coupon ? '<small class="muted">🎟️ Hannaford has a coupon for this. Clip it on their page.</small>' : ''}
            <div class="mc-btns"><button class="btn btn-sm btn-ghost" data-change>🔄 Change</button><button class="btn btn-sm btn-ghost" data-drop>Leave out</button></div></div>`;
        return [`${back(via, via === 'stores' ? 'Stores' : 'Items')}<h3 class="mc-h">Are these the right ones?</h3><p class="mc-p">Prices from ${esc(store)}’s site right now. Tap Change to pick another one.</p>
          <div class="dl-cards">${ok.map(card).join('')}</div>
          ${no.length ? `<div class="group-h">Not found<span class="line"></span></div>${no.map(l => `<div class="mc-line" data-k="${l.k}"><span class="t"><b>${esc(l.name)}</b><small>${l.found?.length ? 'Out of stock there' : l.asked ? 'Hannaford doesn’t seem to carry it' : 'Not looked up yet'}</small></span><button class="btn btn-sm btn-ghost" data-drop>Leave out</button></div>`).join('')}${no.some(l => !l.asked) ? '<button class="btn btn-ghost btn-block" data-refind>🔍 Look those up</button>' : ''}` : ''}
          <h3 class="mc-h">When do you want it?</h3>
          <div class="seg" data-how><button class="${how === 'pickup' ? 'on' : ''}" data-v="pickup">🚗 Pickup</button><button class="${how === 'delivery' ? 'on' : ''}" data-v="delivery">🏠 Delivery</button></div>
          <div class="row mc-when"><label class="field grow"><span>Day</span><input class="input" type="date" data-day min="${today()}" max="${addDays(today(), 14)}" value="${attr(day)}"></label><label class="field grow"><span>Time</span><select class="input" data-time>${TIMES.map(t => `<option ${t === time ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
          <p class="mc-p">This is your reminder. You pick the real time slot on ${esc(store)}’s page, where you can see what’s open.</p>`,
        ok.length ? `<div class="mc-total"><span>${ok.reduce((n, l) => n + l.qty, 0)} items, before tax</span><b>${money(sum(ok))}</b></div><button class="btn btn-brass btn-block" data-fill>Put these in my ${esc(store)} cart</button>` : ''];
      }
      function listHTML() {
        const st = C.cartStore(store);
        return [`${back(via, via === 'stores' ? 'Stores' : 'Items')}<h3 class="mc-h">${st.emoji} ${esc(st.name)}</h3><p class="dl-tip">${st.phone ? `I couldn’t find online ordering for ${esc(st.name)}, so this is a list to call in. The number came from a business listing.` : `I couldn’t find online ordering on ${esc(st.name)}’s own site, so this is a list to take with you.`}</p>
          <div class="dl-card">${at(store).map(l => `<div class="mc-line"><span class="t"><b>${l.qty} × ${esc(l.name)}</b><small>${about(l)}</small></span></div>`).join('')}</div>${st.address ? `<p class="mc-p">📍 ${esc(st.address)}</p>` : ''}`,
        `<div class="mc-btns">${st.phone ? `<a class="btn btn-brass grow" href="tel:${attr(st.phone.replace(/\D/g, ''))}">📞 ${esc(st.phone)}</a>` : ''}<button class="btn btn-ghost grow" data-copy>📋 Copy</button><button class="btn btn-sage grow" data-tolist>＋ My list</button></div>`];
      }
      function linksHTML() {
        return [`${back(via, via === 'stores' ? 'Stores' : 'Items')}<h3 class="mc-h">Your ${esc(store)} cart</h3><p class="mc-p">Tap each thing to open it at ${esc(store)}, add it there, and come back for the next.</p>${at(store).map(l => `<a class="mc-row ${l.seen ? 'on' : ''}" data-seen="${l.k}" href="${attr(storeSearchUrl(store, l))}" target="_blank" rel="noopener"><span class="mc-tick">${l.seen ? '✓' : ''}</span><span class="mc-pic">${imgOrEmoji(l)}</span><span class="t"><b>${esc(l.name)} × ${l.qty}</b><small>${about(l)}</small></span></a>`).join('')}`,
        at(store).some(l => l.seen) ? '<button class="btn btn-brass btn-block" data-linksdone>Done adding</button>' : ''];
      }
      function afterHTML() {
        const left = others().length, miss = at(store);
        return [`<h3 class="mc-h">${after.in.length ? `${things(after.in.length)} in your ${esc(store)} cart` : 'Nothing went in the cart'}</h3>
          ${after.total != null ? `<p class="mc-big">${money(after.total)} <small>in the whole cart before tax, by ${esc(store)}’s count</small></p>` : ''}
          ${after.where ? `<p class="mc-p">📍 For the store at <b>${esc(after.where)}</b></p>` : ''}
          ${after.out.length ? `<div class="dl-not">Didn’t go in: ${esc(after.out.map(l => l.name).join(', '))}</div>` : ''}
          ${miss.length ? `<div class="dl-not">Not found at ${esc(store)}: ${esc(miss.map(l => l.name).join(', '))}</div>` : ''}
          ${after.cart ? `<div class="dl-card"><b class="mc-q">Did you place the order?</b><p class="mc-p">If you did, I’ll tick these off the list${day ? ' and put it on everyone’s trips' : ''}.</p><div class="mc-btns"><button class="btn btn-sage grow" data-ordered="${attr(after.cart.id)}">✓ Yes, ordered</button><button class="btn btn-ghost grow" data-notyet>Not yet</button></div></div>` : ''}
          ${left ? `<button class="btn btn-brass btn-block" data-go="stores">Next store (${left} left)</button>` : ''}`];
      }

      // ---- doing it ----
      async function find(ls, more = false) {
        if (busy || !ls.length) return false; busy = true;
        try { const r = await C.findAtHannaford(ls, more); if (r === 'refused') { byHand(); return 'refused'; } if (!r) toast('Stopped early. You can look up the rest.', { icon: '🔍' }); } finally { busy = false; }
      }
      // the store turned the app away: same cart, one tap each, in the phone's own browser
      const byHand = () => { toast(`${store} isn’t letting the app in, so use these links`, { icon: '🔗' }); go('links'); };
      async function make(name) {
        store = name; const ls = at(name), st = C.cartStore(name); if (!ls.length || busy) return;
        if (st.how === 'list') return go('list');
        if (!C.canOpenCart()) return go('links');
        if (st.how === 'auto') { if (await find(ls.filter(l => !l.prod)) === 'refused') return; return ls.some(l => l.asked) ? go('review') : undefined; }
        busy = true; let r; try { r = await C.walkStore(name, ls); } finally { busy = false; }
        const got = Array.isArray(r.added) ? r.added : [];
        if (got.length) finish(ls.filter(l => got.includes(l.k)), ls, null);
      }
      function finish(inn, all, total, where = '') {
        const t = Number(total) > 0 ? Number(total) : null;
        for (const l of inn) l.in = true;
        after = { where: typeof where === 'string' ? where.slice(0, 80) : '', in: inn, out: all.filter(l => !l.in), total: t, cart: inn.length ? C.saveCart(store, inn, { how, day, time: time === TIMES[0] ? '' : time.toLowerCase(), total: t }) : null };
        for (const l of after.out) l.on = false;
        go('after');
      }
      function next() {
        if (way === 'split') { split = C.cheapest(on(), store || 'Hannaford'); return go('stores'); }
        split = null;
        if (!store) { for (const l of on()) { l.store = storeName(C.cartStore(l.usual)?.name || 'Hannaford'); l.storeWhy = ''; } return go('stores'); }
        for (const l of on()) l.store = storeName(store);
        return make(store);
      }
      const typed = () => { const t = q.trim(); if (!t) return; lines.push(C.typedLine(t)); q = ''; haptic(); draw(); };
      async function fill() {
        const ls = at(store).filter(l => l.prod), n = ls.reduce((a, l) => a + l.qty, 0); if (busy || !ls.length) return;
        if (!await confirmBox(`Put ${n} item${n > 1 ? 's' : ''} (about ${money(sum(ls))}) in your ${store} cart? This doesn’t buy anything. You place the order yourself.`, { ok: 'Yes, fill my cart' })) return;
        C.savePicks(store, ls); busy = true; let r; try { r = await C.fillHannaford(ls); } finally { busy = false; }
        if (r.refused) return byHand();
        const got = Array.isArray(r.added) ? r.added : [];
        if (got.length || r.finished) finish(ls.filter(l => got.includes(l.k)), ls, r.total, r.store); else toast('The cart wasn’t filled', { icon: '🛒' });
      }

      b.addEventListener('input', e => { if (e.target.matches('[data-q]')) { q = e.target.value; const c = e.target.selectionStart; draw(); const i = $('[data-q]', b); i.focus(); i.setSelectionRange(c, c); } });
      b.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-q]')) typed(); });
      b.addEventListener('change', e => {
        if (e.target.matches('[data-day]')) day = e.target.value;
        if (e.target.matches('[data-time]')) time = e.target.value;
        if (e.target.matches('[data-move]')) { const l = lines.find(x => x.k === e.target.closest('[data-k]').dataset.k); l.store = storeName(e.target.value); l.storeWhy = ''; split = null; draw(); }
      });
      b.addEventListener('click', async e => {
        const hit = s => e.target.closest(s), l = lines.find(x => x.k === hit('[data-k]')?.dataset.k); let x;
        if (x = hit('[data-go]')) return go(x.dataset.go);
        if (x = hit('[data-store]')) { store = x.dataset.store; haptic(); return draw(); }
        if (x = hit('[data-way]')) { way = x.dataset.way; split = null; haptic(); if (way === 'again') return go('again'); lines = way === 'pick' ? C.pickLines() : C.autoLines(); q = ''; return go('items'); }
        if (x = hit('[data-again]')) { const r = C.repeats().find(y => y.id === x.dataset.again); if (!r) return; lines = C.repeatLines(r); if (r.store && C.cartStore(r.store)) store = C.cartStore(r.store).name; return go('items'); }
        if (x = hit('[data-found]')) { const f = C.kitchenSearch(q, lines).find(y => y.itemId === x.dataset.found); if (f) lines.push(f); q = ''; haptic(); return draw(); }
        if (hit('[data-allmaybe]')) { allMaybe = true; return draw(); }
        if (hit('[data-typed]')) return typed();
        if (x = hit('[data-all]')) { const from = GROUPS.find(g => g[0] === x.dataset.all)[1], g = lines.filter(y => !y.in && from.includes(y.from)), to = !g.every(y => y.on); for (const y of g) y.on = to; return draw(); }
        if (hit('[data-less]')) { l.qty = Math.max(1, l.qty - 1); haptic(); return draw(); }
        if (hit('[data-plus]')) { l.qty = Math.min(24, l.qty + 1); haptic(); return draw(); }
        if (hit('[data-drop]')) { l.on = false; haptic(); return draw(); }
        if (hit('[data-change]')) return changeSheet(l);
        if (l && step === 'items') { l.on = !l.on; haptic(); return draw(); }
        if (hit('[data-next]')) return next();
        if (x = hit('[data-allat]')) { for (const y of on()) { y.store = storeName(x.dataset.allat); y.storeWhy = ''; } split = null; return draw(); }
        if (x = hit('[data-make]')) return make(C.cartStore(x.dataset.make).name);
        if (hit('[data-refind]')) { if (await find(at(store).filter(y => !y.asked)) === 'refused') return; return draw(); }
        if (x = hit('[data-how] [data-v]')) { how = x.dataset.v; return draw(); }
        if (hit('[data-fill]')) return fill();
        if (x = hit('[data-seen]')) { lines.find(y => y.k === x.dataset.seen).seen = true; return void setTimeout(draw, 300); } // after the link has gone to the store
        if (hit('[data-linksdone]')) { const ls = at(store); return finish(ls.filter(y => y.seen), ls, null); }
        if (x = hit('[data-ordered]')) {
          if (!await confirmBox('Did the store confirm your order?', { ok: 'Yes, it’s ordered' })) return;
          C.markOrdered(x.dataset.ordered); haptic(20); toast('Ticked off the list. Tap Put away when it’s home.', { icon: '📦' });
          return step !== 'after' ? draw() : others().length ? go('stores') : close();
        }
        if (hit('[data-notyet]')) { toast('It waits at the top of Make a cart', { icon: '🛒' }); return others().length ? go('stores') : close(); }
        if (x = hit('[data-opencart]')) return C.openCartPage(x.dataset.opencart);
        if (x = hit('[data-dropcart]')) { if (await confirmBox('Forget this cart? What’s in the store’s own cart stays there.', { ok: 'Forget it' })) { C.dropCart(x.dataset.dropcart); draw(); } return; }
        if (hit('[data-copy]')) { const t = at(store).map(y => `${y.qty} x ${[y.brand, y.name, y.size].filter(Boolean).join(' ')}`).join('\n'); try { await navigator.clipboard.writeText(t); toast('Copied', { icon: '📋' }); } catch { toast('Couldn’t copy', { icon: '📋' }); } return; }
        if (hit('[data-tolist]')) { const ls = at(store); C.linesToList(store, ls); toast(`On the list for ${store}`, { icon: '🛒' }); for (const y of ls) y.in = true; return on().length ? go('stores') : close(); }
      });

      function changeSheet(l) {
        openSheet({
          title: `Which ${esc(l.name)}?`, html: '<div data-opts></div>',
          onMount: (b2, close2) => {
            const show = () => { $('[data-opts]', b2).innerHTML = `${l.found.map((p, i) => `<button class="mc-row ${p.id === l.prod?.id ? 'on' : ''}" data-i="${i}" ${p.out ? 'disabled' : ''}><span class="mc-pic">${p.img ? `<img src="${attr(p.img)}" alt="" referrerpolicy="no-referrer">` : esc(l.emoji)}</span><span class="t"><b>${esc(p.name)}</b><small>${esc(p.size.toLowerCase())}${p.out ? ' · out of stock' : ''}</small></span><b class="mc-pr">${p.price != null ? money(p.price) : ''}</b></button>`).join('')}${l.found.length < 2 ? '<button class="btn btn-ghost btn-block" data-more>🔍 Show others like it</button>' : ''}`; };
            show();
            b2.onclick = async e => {
              const i = e.target.closest('[data-i]');
              if (i) { const p = l.found[i.dataset.i]; if (p.id !== l.prod?.id) l.exact = false; l.prod = p; haptic(); close2(); return draw(); }
              if (e.target.closest('[data-more]')) { const was = l.prod, ex = l.exact; await find([l], true); const same = l.found.find(p => p.id === was?.id); if (same) { l.prod = same; l.exact = ex; } show(); draw(); }
            };
          },
        });
      }
      draw();
    },
  });
}
