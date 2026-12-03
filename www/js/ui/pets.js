// Clyde's page: how much he eats (so the app knows when his food runs out), his regular doses
// (flea, heartworm…), the vet, and a count of his food, treats and grooming things.

import { state, petById, savePet, medGiven, medDue, petFood, petAlerts, bagLbs, fmtDate, fmtQty, today, daysBetween, addDays } from '../store.js';
import { openSheet, esc, attr, toast, haptic, $, confirmBox } from './dom.js';
import { showItem } from './itemSheet.js';

const inSec = id => state.items.filter(i => i.sectionId === id && Number(i.qty) > 0);
// his MyPetID account (signed in there) holds the full records; these open its pages
const MPI = 'https://mypetid.vercel.app';
const MPI_PAGES = [['🐶 Profile', '/dashboard/pet/'], ['💊 Medical & medicines', '/dashboard/pet/medical/'], ['🩺 Vet appointments', '/dashboard/pet/appointments/'], ['🍽️ Feeding & schedule', '/dashboard/diet/'], ['🦮 Walks', '/dashboard/walks/']];
const okLink = u => /^https:\/\/[^\s"'<>`]+$/i.test(u || '');
// what people paste: a full link, one without the https://, or just the tag number
export function cleanLink(text) {
  let u = String(text || '').trim();
  if (/^MPID-\d+$/i.test(u)) u = `${MPI}/public/${u.toUpperCase()}`;
  else if (/^http:\/\//i.test(u)) u = 'https://' + u.slice(7);
  else if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
  return okLink(u) && u.length <= 300 && /^https:\/\/[^\/?#]+\.[a-z]{2,}([\/?#:]|$)/i.test(u) ? u : '';
}
const newId = () => 'med' + Math.random().toString(36).slice(2, 9);

export function petSheet(petId = 'clyde') {
  openSheet({
    title: `🐕 ${esc(petById(petId).name)}`,
    html: '<div data-pet></div>',
    onMount: b => draw($('[data-pet]', b)),
  });

  function draw(host, relink = false) {
    const pet = structuredClone(petById(petId)), food = petFood(pet), alerts = petAlerts(pet);
    const wet = state.items.filter(i => i.sectionId === 'cl-bag' && i.foodId === 'dog-food' && i.unit !== 'bag' && Number(i.qty) > 0);
    const counts = [['🦴 Treats', inSec('cl-treats')], ['🧴 Grooming', inSec('cl-care')], ['🥫 Wet food', wet]];
    host.innerHTML = `
      ${alerts.length ? `<div class="where-banner" style="margin-bottom:12px">🐾 <span class="grow">${alerts.map(a => `<b>${esc(a.text)}</b>`).join('<br>')}</span></div>` : ''}

      <div class="group-h">MyPetID<span class="line"></span></div>
      <p class="small muted" style="margin:0 0 6px">${esc(pet.name)}'s full records live in MyPetID. Sign in there once and these open right to each page.</p>
      <a class="btn btn-ghost btn-sm" style="margin-bottom:8px" href="${attr(MPI)}/dashboard/" target="mypetid">🔑 Sign in to MyPetID ↗</a>
      <div class="row wrap" style="gap:6px;margin-bottom:6px">${MPI_PAGES.map(([l, path]) => `<a class="chip" href="${attr(MPI + path)}" target="mypetid">${l} ↗</a>`).join('')}</div>
      ${okLink(pet.mypetid) && !relink
        ? `<div class="irow" style="padding:8px 10px"><span class="t"><b>✅ Profile linked</b><small style="overflow-wrap:anywhere">${esc(pet.mypetid.replace(/^https:\/\//, ''))}</small></span><a class="btn btn-brass btn-sm" href="${attr(pet.mypetid)}" target="_blank" rel="noopener">Open ↗</a><button class="btn btn-ghost btn-sm" data-relink>Change</button></div>`
        : `<label class="field" style="margin-bottom:6px"><span>Link his profile (copy it from MyPetID → Public page)</span><input class="input" type="url" inputmode="url" autocapitalize="off" data-mpi value="${attr(pet.mypetid || '')}" placeholder="Paste the link or tag number"></label>
      <div class="row" style="gap:6px;margin-bottom:10px"><button class="btn btn-brass grow" data-link>🔗 Link profile</button>${pet.mypetid ? '<button class="btn btn-ghost" data-unlink>Unlink</button>' : ''}</div>`}

      <div class="group-h">Food<span class="line"></span></div>
      <div class="kv">
        <div><small>Dry food left</small><b>${food.bags.length ? `${fmtQty(food.cups)} cups${food.unknown.length ? ' +' : ''}` : 'None'}</b></div>
        <div><small>Lasts</small><b>${food.days != null ? `~${food.days} day${food.days === 1 ? '' : 's'}` : pet.cupsPerDay ? 'Need bag sizes' : 'Set cups a day'}</b></div>
      </div>
      <label class="field"><span>Cups of dry food a day (all meals)</span><div class="stepper" style="width:fit-content"><button type="button" data-cd="-0.25">−</button><input data-cups inputmode="decimal" value="${pet.cupsPerDay ?? ''}" placeholder="e.g. 2"><button type="button" data-cd="0.25">+</button></div></label>
      ${food.bags.map(b => `<div class="irow" style="padding:8px 10px"><span class="t"><b>${esc(b.name)}</b><small>${fmtQty(b.qty)} bag${Number(b.qty) === 1 ? '' : 's'} left${bagLbs(b, pet) ? ` · ${fmtQty(bagLbs(b, pet))} lb bag` : ''}</small></span>${b.size && /lb|oz|kg|pound/i.test(b.size) ? '' : `<label class="row" style="gap:4px"><input class="input" style="width:70px" inputmode="decimal" data-lbs="${attr(b.id)}" value="${pet.bagLbs?.[b.id] ?? ''}" placeholder="lb"><small>lb bag</small></label>`}</div>`).join('')}
      <p class="small muted" style="margin:4px 0 12px">Figured at about 4 cups of kibble to the pound. Toppers and wet food aren't counted.</p>

      <div class="group-h">Doses<span class="line"></span></div>
      ${(pet.meds || []).map(m => `<div class="irow" style="padding:8px 10px"><span class="t"><b>${esc(m.name)}</b><small>Every ${Number(m.everyDays)} days · ${m.last ? `last ${fmtDate(m.last)}, next ${fmtDate(addDays(m.last, Number(m.everyDays)))}` : 'not given yet here'}</small></span>
          <button class="btn ${medDue(m) ? 'btn-brass' : 'btn-ghost'} btn-sm" data-given="${attr(m.id)}">${medDue(m) ? 'Given today' : '✓'}</button><button class="btn btn-ghost btn-sm" data-delmed="${attr(m.id)}" aria-label="Remove">✕</button></div>`).join('') || '<p class="small muted">Nothing yet. Add flea and tick, heartworm, or anything he takes on a schedule.</p>'}
      <div class="row" style="gap:6px;margin:6px 0 12px"><input class="input grow" data-medname placeholder="e.g. Flea & tick chew"><input class="input" style="width:64px" inputmode="numeric" data-medevery value="30" aria-label="Every how many days"><small>days</small><button class="btn btn-ghost btn-sm" data-addmed>＋</button></div>

      <div class="group-h">Vet<span class="line"></span></div>
      <label class="field"><span>Vet</span><input class="input" data-vet="name" value="${attr(pet.vet?.name || '')}" placeholder="Clinic name"></label>
      <label class="field"><span>Phone</span><input class="input" type="tel" data-vet="phone" value="${attr(pet.vet?.phone || '')}"></label>
      <div class="row" style="gap:8px"><label class="field grow"><span>Last visit</span><input class="input" type="date" data-vet="last" value="${attr(pet.vet?.last || '')}"></label><label class="field grow"><span>Next visit</span><input class="input" type="date" data-vet="next" value="${attr(pet.vet?.next || '')}"></label></div>
      <label class="field"><span>Notes</span><textarea class="input" data-notes rows="2" placeholder="Allergies, weight, what he won't eat…">${esc(pet.notes || '')}</textarea></label>

      <div class="group-h">His things<span class="line"></span></div>
      ${counts.map(([label, list]) => `<div class="small" style="margin:4px 0"><b>${label}</b> · ${list.length ? list.map(i => `<button class="link" data-item="${attr(i.id)}">${esc(i.name)}</button>`).join(', ') : '<span class="muted">none</span>'}</div>`).join('')}
      <button class="btn btn-brass btn-block" style="margin-top:14px" data-save>Save</button>`;

    const read = () => {
      const p = structuredClone(petById(petId));
      const c = Number($('[data-cups]', host).value); p.cupsPerDay = c > 0 ? Math.round(c * 100) / 100 : null;
      p.bagLbs ||= {}; host.querySelectorAll('[data-lbs]').forEach(i => { const n = Number(i.value); if (n > 0) p.bagLbs[i.dataset.lbs] = n; else delete p.bagLbs[i.dataset.lbs]; });
      p.vet = { ...(p.vet || {}) }; host.querySelectorAll('[data-vet]').forEach(i => p.vet[i.dataset.vet] = i.value.trim().slice(0, 80));
      p.notes = $('[data-notes]', host).value.trim().slice(0, 500);
      return p;
    };
    host.querySelectorAll('[data-cd]').forEach(b => b.onclick = () => { const i = $('[data-cups]', host); i.value = Math.max(0, Math.round(((Number(i.value) || 0) + Number(b.dataset.cd)) * 100) / 100); savePet(read()); haptic(); });
    const setLink = link => { savePet({ ...read(), mypetid: link }); haptic(15); draw(host); };
    const linkNow = () => {
      const link = cleanLink($('[data-mpi]', host).value);
      if (!link) return toast('That doesn’t look like a MyPetID link. Nothing was saved.', { icon: '🔗' });
      setLink(link); toast('Profile linked and saved', { icon: '✅' });
    };
    const lb = $('[data-link]', host); if (lb) { lb.onclick = linkNow; $('[data-mpi]', host).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); linkNow(); } }; }
    const rb = $('[data-relink]', host); if (rb) rb.onclick = () => { savePet(read()); draw(host, true); $('[data-mpi]', host).focus(); };
    const ub = $('[data-unlink]', host); if (ub) ub.onclick = () => { setLink(''); toast('Profile unlinked', { icon: '🔗' }); };
    // everything else on the page saves as you finish each box, so leaving without Save loses nothing
    host.onchange = e => { if (e.target.matches('[data-cups],[data-lbs],[data-vet],[data-notes]')) savePet(read()); };
    $('[data-save]', host).onclick = () => { const typed = $('[data-mpi]', host)?.value.trim(); if (typed) { const link = cleanLink(typed); if (!link) return toast('That doesn’t look like a MyPetID link. Fix it or clear it.', { icon: '🔗' }); savePet({ ...read(), mypetid: link }); } savePet(read()); haptic(15); toast(`Saved ${petById(petId).name}'s page`, { icon: '🐕' }); draw(host); };
    $('[data-addmed]', host).onclick = () => {
      const name = $('[data-medname]', host).value.trim().slice(0, 60), every = Math.max(1, Math.min(400, Number($('[data-medevery]', host).value) || 30));
      if (!name) return toast('Name the dose first', { icon: '💊' });
      const p = read(); p.meds = [...(p.meds || []), { id: newId(), name, everyDays: every, last: '' }]; savePet(p); draw(host);
    };
    host.querySelectorAll('[data-given]').forEach(b => b.onclick = () => { savePet(read()); medGiven(petId, b.dataset.given); haptic(15); toast('Marked as given today', { icon: '💊' }); draw(host); });
    host.querySelectorAll('[data-delmed]').forEach(b => b.onclick = async () => { if (!await confirmBox('Remove this dose from the list?', { ok: 'Remove', danger: true })) return; const p = read(); p.meds = p.meds.filter(m => m.id !== b.dataset.delmed); savePet(p); draw(host); });
    host.querySelectorAll('[data-item]').forEach(b => b.onclick = () => showItem(b.dataset.item));
  }
}
