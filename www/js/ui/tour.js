// First-run welcome slides + spotlight walkthrough. Replayable from Settings.

import { state, update, seedSample } from '../store.js';
import { $, esc, haptic, confetti } from './dom.js';
import { actions } from '../router.js';
import { joinHousehold } from '../services/sync.js';

const SLIDES = [
  { art: '🏡', orbit: ['🥛', '🥕', '🧀', '🍞', '🥫', '🍎'], title: 'Welcome to Shelf & Stock', body: 'Your whole house in your pocket: the kitchen, the bathroom, the basement shelves, the garage and the shed, down to the box.' },
  { tote: 'hi', orbit: ['💬', '🎤', '🛒', '👩‍🍳', '📅', '↩️'].map(x => x === '👩‍🍳' ? '🍳' : x), title: 'Meet Tote', body: 'Your kitchen helper. Just tell Tote: “ate 2 eggs, need bread”. Tote keeps the shelves and the list, plans meals, and talks you through recipes.' },
  { art: '🔎', orbit: ['🧂', '🔑', '🔋', '🧯', '🎁', '🔦'], title: 'Find anything', body: '“Where’s the cinnamon?” Search shows the exact cabinet and shelf, opens it, and points right at it. Even the box in the basement.' },
  { art: '📅', orbit: ['🦃', '🎄', '🏈', '🥞', '🎂', '🌮'], title: 'Plan meals & gatherings', body: 'Put dinners and holidays on the calendar. Shelf & Stock checks your shelves and builds the shopping list for you.' },
  { tote: 'yay', orbit: ['🍝', '🥗', '🍪', '🍲', '🥧', '🍳'], title: 'Cook with Tote', body: 'See what you can make right now with what you have. Then Tote reads you each step, sets the timers, and answers while your hands are full.' },
  { art: '🛒', orbit: ['📝', '👨‍👩‍👧', '📱', '🔔', '🧾', '✅'].map(x => x === '👨‍👩‍👧' ? '👪' : x), title: 'Shop together', body: 'One list for the whole house. Anyone can add or cross off, everyone sees it right away, and it sits on your home screen like a note on the fridge.' },
  { tote: 'point', orbit: ['📷', '📦', '⏰', '✅', '🛒', '📍'], title: 'Real labels, real dates', body: 'Scan barcodes for real product labels and nutrition. Keep each batch’s printed date so “use soon” means something.' },
];

export function welcome() {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'welcome wood-dark';
    el.innerHTML = `
      <div class="slides">${SLIDES.map((s, i) => `<div class="slide ${i === 0 ? 'cur' : ''}"><div class="art">${s.tote ? `<img class="w-tote" src="vendor/helper/poses/${s.tote}.webp" alt="Tote, a friendly paper grocery bag">` : s.art}<div class="orbit">${s.orbit.map((o, j) => { const a = (j / s.orbit.length) * Math.PI * 2; return `<span style="left:${50 + 46 * Math.cos(a)}%;top:${50 + 46 * Math.sin(a)}%;margin:-18px 0 0 -18px">${o}</span>`; }).join('')}</div></div><h1>${esc(s.title)}</h1><p>${esc(s.body)}</p></div>`).join('')}</div>
      <div class="foot">
        <div class="wdots">${SLIDES.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>
        <div data-nav style="width:100%;max-width:360px;display:flex;gap:10px"><button class="btn btn-wood grow" data-skip style="background:rgba(255,255,255,.08)">Skip</button><button class="btn btn-brass grow" data-next>Next</button></div>
        <div data-choose class="hidden" style="width:100%;max-width:360px;display:flex;flex-direction:column;gap:10px">
          <button class="btn btn-brass btn-block" data-join>👪 Join my household</button>
          <button class="btn btn-wood btn-block" data-sample style="background:rgba(255,255,255,.08)">🏠 Explore a sample kitchen</button>
          <button class="btn btn-wood btn-block" data-empty style="background:rgba(255,255,255,.08)">Start with an empty kitchen</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    let i = 0;
    const show = n => {
      i = n;
      el.querySelector('.slides').style.transform = `translateX(-${i * 100}%)`;
      el.querySelectorAll('.slide').forEach((s, k) => s.classList.toggle('cur', k === i));
      el.querySelectorAll('.wdots i').forEach((d, k) => d.classList.toggle('on', k === i));
      const last = i === SLIDES.length - 1;
      el.querySelector('[data-nav]').classList.toggle('hidden', last);
      el.querySelector('[data-choose]').classList.toggle('hidden', !last);
      haptic();
    };
    let x0 = null;
    el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (dx < -50 && i < SLIDES.length - 1) show(i + 1); if (dx > 50 && i > 0) show(i - 1); x0 = null; });
    const finish = sample => {
      if (sample) seedSample();
      update(s => { s.settings.onboarded = true; }, 'onboard');
      el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.08)' }], { duration: 450, easing: 'ease-in', fill: 'forwards' });
      setTimeout(() => { el.remove(); resolve(sample); }, 460);
    };
    el.querySelector('[data-next]').onclick = () => show(i + 1);
    el.querySelector('[data-skip]').onclick = () => show(SLIDES.length - 1);
    // someone in the house already has a kitchen: its code brings the people, shelves and list here
    const join = (code = '') => {
      const foot = el.querySelector('[data-choose]'), was = foot.innerHTML;
      foot.innerHTML = `<label style="color:#e5cfb0;font-size:14px;text-align:center">The household code. Whoever invited you can send it: Settings › Household sync.</label><input class="input" data-code value="${esc(code)}" placeholder="XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" spellcheck="false" style="text-align:center;font:700 18px ui-monospace,Menlo,monospace;letter-spacing:.06em;text-transform:uppercase"><div data-msg role="status" style="min-height:20px;text-align:center;color:#ffd9a0;font-size:14px"></div><button class="btn btn-brass btn-block" data-go>Join</button><button class="btn btn-wood btn-block" data-back style="background:rgba(255,255,255,.08)">Back</button>`;
      const inp = foot.querySelector('[data-code]'), msg = foot.querySelector('[data-msg]'), go = foot.querySelector('[data-go]');
      inp.oninput = () => { const v = inp.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 16); inp.value = v.replace(/(.{4})(?=.)/g, '$1-'); msg.textContent = ''; };
      if (code) inp.oninput();
      foot.querySelector('[data-back]').onclick = () => { foot.innerHTML = was; wire(); };
      go.onclick = async () => {
        if (inp.value.length < 19) { msg.textContent = 'The code has 16 letters and numbers.'; return; }
        go.disabled = true; msg.textContent = 'Looking for your kitchen…';
        try { await joinHousehold(inp.value); msg.textContent = 'Found it!'; haptic(30); confetti(innerWidth / 2, innerHeight / 2, 40); setTimeout(() => finish(false), 700); }
        catch (e) { go.disabled = false; msg.textContent = /No household/.test(e.message) ? 'No household has that code. Check it and try again.' : 'Couldn’t reach it. Check your connection.'; }
      };
      setTimeout(() => inp.focus(), 150);
    };
    const wire = () => {
    el.querySelector('[data-join]').onclick = () => join();
    el.querySelector('[data-sample]').onclick = () => finish(true);
    el.querySelector('[data-empty]').onclick = () => finish(false);
    };
    wire();
    // opened from an invite link
    const invited = (location.hash.match(/join=([0-9A-F-]{16,19})/i) || [])[1];
    if (invited) { show(SLIDES.length - 1); join(invited); }
  });
}

export const STEPS = [
  { view: 'kitchen', sel: null, title: 'Hi, I’m Tote! 👋', body: 'Welcome to your kitchen! I live here and I’ll help with everything. Let me show you around. It takes about a minute.' },
  { view: 'kitchen', sel: '[data-tour=scene]', title: 'This is your kitchen', body: 'Every door opens. Tap one to swing it open and see what’s on each shelf. Badges show counts — orange means something expires soon, red means it already did.' },
  { view: 'kitchen', sel: '[data-tour=fridge]', title: 'The fridge', body: 'Top shelf, the sliding fresh box, the small and bottom shelves, two drawers, and the door bins (swipe to them), each tracked separately. The freezer drawer sits below it.' },
  { view: 'kitchen', sel: '[data-tour=cabinets]', title: 'Cabinets & pantry', body: 'Baking and spices, canned goods, snacks, pots and pans. Rename them to match your real kitchen in Settings.' },
  { view: 'kitchen', sel: '[data-tour=holiday]', title: 'Holiday closet', body: 'Roasting pan, cookie cutters, the good platter. Tag them “thanksgiving” or “christmas” and they show up on that holiday with exactly where they are.' },
  { view: 'kitchen', sel: '[data-tour=house]', title: 'Every room of the house', body: 'Kitchen, Bathroom, Basement, Garage and Shed each have their own walls to swipe through. In the kitchen, swipe right from the stove for the pantry closet and the garage fridges.' },
  { view: 'kitchen', sel: '[data-act=me]', title: 'That’s you', body: 'Everything you do is signed with your name, so the house sees things like “Andrew requested coffee”. Tap your picture to switch person or change your PIN.' },
  { view: 'kitchen', sel: '[data-act=help]', title: 'Help, anytime', body: 'Tap ? and then tap anything on screen. I’ll hop over and tell you what it is and how to use it.' },
  { view: 'kitchen', sel: '[data-quick]', title: 'Just tell me', body: 'Type here, or tap me and talk: “used the last of the milk”, “need bread”, “plan tacos for Friday”, “what can I make with chicken?” I’ll do it.' },
  { view: 'kitchen', sel: null, title: 'Calling me', body: 'Tap me any time. Hold me for my voice and more. Drag me wherever you like; drop me at the bottom and I’ll hide. Tap the little bag to call me back. Made a mistake? Look for the round ↩️ button, it undoes anything.' },
  { view: 'kitchen', sel: '.fab', title: 'Add groceries', body: 'Search 200+ foods, scan a barcode for the real label and nutrition, or add anything custom. Shelf & Stock suggests the shelf and an expiration date.' },
  { view: 'kitchen', sel: '[data-act=search]', title: 'Find anything', body: '“Where’s the cinnamon?” Search shows the exact cabinet and shelf, then opens it with the item highlighted.' },
  { view: 'stock', sel: '.tab[data-v=stock]', title: 'Stock', body: 'Everything in one list. Filter just the fridge, just one cabinet, one aisle, things expiring soon, or undated items you still need to label.' },
  { view: 'recipes', sel: '.tab[data-v=recipes]', title: 'Recipes', body: 'Ranked by what you have. Open one to see what’s missing and where things are, or save one from Allrecipes. Tap “Cook it with Tote” and I’ll walk you through it.' },
  { view: 'plan', sel: '[data-tour=calendar]', title: 'Plan the week, and the year', body: 'Meals, gatherings and holidays. The 2-week planner fills your dinners using food that’s about to expire. Or just tell me what you’re having.' },
  { view: 'list', sel: '[data-tour=list-add]', title: 'Shopping list', body: 'Tick items off in the store. At home, tap “Put away” and they go into your kitchen, then read the real dates off the packages.' },
  { view: 'kitchen', sel: null, title: 'You’re all set! 🎉', body: 'Try opening the fridge first. You can replay this tour anytime from Settings.' },
];

export async function tour() {
  // Tote walks you through it himself when he's up (he starts a moment after sign-in)
  for (let k = 0; k < 20 && !window.__tote?.alive(); k++) await new Promise(r => setTimeout(r, 100));
  if (window.__tote?.alive()) return window.__tote.guide(STEPS.map(s => ({ ...s })), { onEnd: () => { update(s => { s.settings.tourDone = true; }, 'tour'); actions.go('kitchen'); } });
  let i = 0;
  const blocker = Object.assign(document.createElement('div'), { className: 'tour-blocker' });
  const hole = Object.assign(document.createElement('div'), { className: 'tour-hole' });
  const tip = Object.assign(document.createElement('div'), { className: 'tour-tip wood-dark' });
  document.body.append(blocker, hole, tip);
  const end = () => { blocker.remove(); hole.remove(); tip.remove(); update(s => { s.settings.tourDone = true; }, 'tour'); actions.go('kitchen'); };
  const step = async () => {
    const s = STEPS[i];
    tip.querySelectorAll('button').forEach(b => { b.disabled = true; }); // a second tap while moving would skip a step
    if (actions.current() !== s.view) { actions.go(s.view); await new Promise(r => setTimeout(r, 380)); }
    const target = s.sel && document.querySelector(s.sel);
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await new Promise(r => setTimeout(r, 350));
      const r = target.getBoundingClientRect(), pad = 8;
      Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px', opacity: 1, borderRadius: target.classList.contains('fab') ? '50%' : '18px' });
      const below = r.top + r.height / 2 < innerHeight / 2;
      tip.style.top = below ? Math.min(r.bottom + 18, innerHeight - 230) + 'px' : 'auto';
      tip.style.bottom = below ? 'auto' : Math.max(innerHeight - r.top + 18, 20) + 'px';
    } else {
      Object.assign(hole.style, { left: '50%', top: '45%', width: '0px', height: '0px' });
      tip.style.top = '36%'; tip.style.bottom = 'auto';
      confetti(innerWidth / 2, innerHeight * .35, 50);
    }
    tip.innerHTML = `<h3>${esc(s.title)}</h3><p>${esc(s.body)}</p><div class="row"><div class="tour-dots">${STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div><div class="row" style="gap:8px">${i < STEPS.length - 1 ? '<button class="btn btn-sm btn-wood" data-skip style="background:rgba(255,255,255,.08)">Skip</button>' : ''}<button class="btn btn-sm btn-brass" data-next>${i < STEPS.length - 1 ? 'Next' : 'Let’s go'}</button></div></div>`;
    tip.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
    tip.querySelector('[data-next]').onclick = () => { haptic(); i++; i < STEPS.length ? step() : end(); };
    tip.querySelector('[data-skip]')?.addEventListener('click', end);
  };
  step();
}
