// Runs inside hannaford.com, in the person's own session, when they ask Shelf & Stock to find things or fill their cart.
// It looks products up and sets amounts in the cart, one at a time. It never signs in, never checks out, never reads
// an account, and stops if the site wants to check for a robot: that's for the person to answer.
(() => {
  const LEWISTON = 50002234, wait = ms => new Promise(r => setTimeout(r, ms));
  const S = window.__ssCart = { state: 'idle', i: 0, n: 0, note: '', out: null, start };
  class Blocked extends Error { }
  async function api(url, method = 'GET', body) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { }
    if (r.status === 403 || r.status === 429 || (r.ok && !j)) throw new Blocked('check');
    return { ok: r.ok, j };
  }
  const upc = b => { const d = String(b || '').replace(/\D/g, ''); return d.length < 11 ? '' : d.padStart(13, '0').slice(0, 12).replace(/^0+/, ''); }; // the site drops the check digit and leading zeros
  const plain = p => ({ id: p.prodId, name: [p.brand && p.brand !== 'USDA Produce' && !String(p.name).toLowerCase().startsWith(String(p.brand).toLowerCase()) ? p.brand : '', p.name].filter(Boolean).join(' '), size: p.size || '', price: p.price ?? null, was: p.regularPrice > p.price ? p.regularPrice : null, img: p.image?.xlarge || p.image?.large || '', upc: p.upc || '', shelf: p.pickStoreLocationId || '', weigh: !!p.variableWeight, out: !!(p.flags?.outOfStock || p.flags?.longTermOutOfStock || p.purchaseDisabled), coupon: !!p.hasCoupon });
  async function cart() {
    for (let i = 0; i < 12 && !localStorage.getItem('ActiveCart'); i++) await wait(1000); // the site makes one on a first visit
    const id = localStorage.getItem('ActiveCart'); if (!id) return null;
    const r = await api('/api/v1/cart/cartByCartId', 'POST', { cartId: id, includeServiceLocation: true }); return r.j?.body || null;
  }
  async function find(job) {
    const me = (await api('/api/v1.0/current/user')).j?.userId || 2, c = await cart().catch(e => { if (e instanceof Blocked) throw e; return null; });
    const loc = me !== 2 && c?.serviceLocationId ? c.serviceLocationId : LEWISTON;
    const search = async k => (await api(`/api/v6.0/products/${me}/${loc}?sort=bestMatch+asc&filter=&start=0&flags=true&keywords=${encodeURIComponent(k)}&nutrition=false&facetExcludeFilter=true&semanticSearch=false&platform=web&includeSponsoredProducts=false`)).j?.response?.products || [];
    const out = [];
    for (const l of job.lines) {
      S.i++; S.note = l.name; let list = [], exact = false; const code = l.pickUpc || upc(l.barcode);
      if (code) { list = (await search(code)).filter(p => String(p.upc) === code); exact = !!list.length; await wait(350); }
      if (!exact || l.more) for (const q of l.q) { const more = (await search(q)).slice(0, 6); await wait(350); if (more.length) { list = [...list, ...more.filter(p => !list.some(x => x.prodId === p.prodId))]; break; } }
      out.push({ k: l.k, exact, found: list.slice(0, 6).map(plain) });
    }
    return { loc, lines: out };
  }
  // A new guest cart starts at whichever store the site picks, which can be a town away. Move it to Lewiston the way the
  // site's own store picker does: a trial run first, and only go ahead if nothing already in the cart would be lost.
  // Someone signed in picked their own store, so that's left alone.
  async function rightStore(c) {
    if (c.serviceLocationId === LEWISTON || ((await api('/api/v1.0/current/user')).j?.userId || 2) !== 2) return c;
    const move = action => api('/api/v1/cart/serviceLocation', 'PUT', { cartId: String(c.cartId), action, serviceLocation: String(LEWISTON) });
    S.note = 'the Lewiston store'; const dry = await move('DRY_RUN'); if (!dry.ok || dry.j?.body?.msg !== 'ALL_PRODUCT_AVAILABLE') return c;
    await wait(400); await move('ACCEPT_DRY_RUN'); return await cart() || c;
  }
  async function fill(job) {
    let c = await cart(); if (!c) throw new Error('nocart'); c = await rightStore(c);
    const have = new Map((c.items || []).map(x => [x.prodId, x.qty])), out = [];
    for (const l of job.lines) {
      S.i++; S.note = l.name; const want = Math.max(have.get(l.id) || 0, l.qty); // never lowers what's already there
      if (have.get(l.id) === want) { out.push(l.k); continue; }
      const r = await api('/api/v1/cart/item', 'PUT', { cartId: String(c.cartId), productId: l.id, quantity: want });
      if (r.ok && r.j?.result === 'SUCCESS') out.push(l.k); await wait(450);
    }
    // what counts is what the store's cart says it holds afterwards
    const now = await cart(), got = new Map((now?.items || []).map(x => [x.prodId, x.qty]));
    return { added: job.lines.filter(l => (got.get(l.id) || 0) >= l.qty).map(l => l.k), store: [now?.serviceLocationModel?.address1, now?.serviceLocationModel?.city].filter(Boolean).join(', ').slice(0, 80), total: now?.cartSubTotal ?? null, count: (now?.items || []).length };
  }
  async function start(job) {
    if (S.state === 'run') return; Object.assign(S, { state: 'run', i: 0, n: job.lines.length, note: '', out: null });
    try { S.out = await (job.mode === 'fill' ? fill : find)(job); S.state = 'done'; }
    catch (e) { S.state = e instanceof Blocked ? 'blocked' : 'failed'; S.note = e.message === 'nocart' ? 'The store didn’t start a cart.' : ''; }
  }
})();
