// Cooking with Tote: one step at a time, read out loud, with timers, what each step needs and where it is. Hands full?
// Talk to him: next, back, repeat, how much butter, set a timer, what can I use instead of eggs.

import { state, recipeById, recipeMatch, scaleQty, fmtQty, today } from '../store.js';
import { openSheet, esc, attr, toast, haptic, $ } from './dom.js';
import { crumb } from './itemSheet.js';
import { wordsOf, rank, spotFor } from './quick.js';
import { speak, stopSpeaking, listen, stopListening, canListen, canSpeak, voicePrefs, isSpeaking } from '../services/voice.js';
import { brainOn, think } from '../services/brain.js';
import { FOOD_BY_ID, matchFood } from '../data/foods.js';

const KEY = 'cook.session';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const save = v => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch { } };
export const cookingNow = () => { const s = load(); return s && Date.now() - s.ts < 6 * 36e5 && recipeById(s.id) ? s : null; };
const tote = () => window.__tote?.alive?.() ? window.__tote : null;

// ---------- what to use instead ----------
const SUBS = {
  buttermilk: '1 cup buttermilk: 1 cup milk with 1 tablespoon lemon juice or vinegar, left 5 minutes.', egg: '1 egg: ¼ cup applesauce, half a mashed banana, or 1 tablespoon ground flaxseed in 3 tablespoons water. Best for baking.',
  butter: '1 cup butter: 1 cup margarine, or ¾ cup oil in baking.', milk: '1 cup milk: ½ cup evaporated milk and ½ cup water, or 1 cup of any plant milk.', 'heavy cream': '1 cup heavy cream: ¾ cup milk and ⅓ cup melted butter. It won’t whip.', 'sour cream': '1 cup sour cream: 1 cup plain yogurt.', yogurt: '1 cup yogurt: 1 cup sour cream.',
  'baking powder': '1 teaspoon baking powder: ¼ teaspoon baking soda and ½ teaspoon cream of tartar or vinegar.', 'baking soda': '¼ teaspoon baking soda: 1 teaspoon baking powder.', 'brown sugar': '1 cup brown sugar: 1 cup white sugar and 1 tablespoon molasses, or just white sugar.', sugar: '1 cup sugar: ¾ cup honey or maple syrup, and use a little less liquid.', honey: '1 cup honey: 1¼ cups sugar and ¼ cup more liquid.',
  'cornstarch': '1 tablespoon cornstarch: 2 tablespoons flour.', flour: '1 tablespoon flour for thickening: 1½ teaspoons cornstarch.', 'cake flour': '1 cup cake flour: 1 cup flour minus 2 tablespoons, plus 2 tablespoons cornstarch.', 'self-rising flour': '1 cup self-rising flour: 1 cup flour, 1½ teaspoons baking powder and ¼ teaspoon salt.',
  garlic: '1 clove garlic: ⅛ teaspoon garlic powder.', onion: '1 onion: 1 tablespoon onion powder.', 'lemon juice': 'Lemon juice: the same amount of lime juice, or half as much vinegar.', wine: 'Wine: the same amount of broth, with a splash of vinegar.', broth: '1 cup broth: 1 bouillon cube in 1 cup hot water.', 'tomato sauce': '1 cup tomato sauce: ⅓ cup tomato paste and ⅔ cup water.', 'tomato paste': '1 tablespoon tomato paste: 3 tablespoons tomato sauce, cooked down.', breadcrumbs: 'Breadcrumbs: crushed crackers, cornflakes or oats.', vinegar: 'Vinegar: the same amount of lemon juice.', oil: 'Oil: the same amount of melted butter, or applesauce in baking.', 'soy sauce': 'Soy sauce: Worcestershire with a pinch of salt.', mayonnaise: 'Mayonnaise: sour cream or plain yogurt.', ketchup: '1 cup ketchup: 1 cup tomato sauce, ¼ cup sugar and 2 tablespoons vinegar.', 'fresh herbs': '1 tablespoon fresh herbs: 1 teaspoon dried.', 'parmesan': 'Parmesan: Romano or Asiago.', ricotta: 'Ricotta: cottage cheese.', 'cream cheese': 'Cream cheese: strained plain yogurt or ricotta.', vanilla: 'Vanilla: the same amount of maple syrup.',
};
export function substitute(text) {
  const w = wordsOf(text), t = w.join(' '); if (!t) return '';
  const k = Object.keys(SUBS).sort((a, b) => b.length - a.length).find(k => { const kw = wordsOf(k); return kw.length && kw.every(x => w.includes(x)); });
  return k ? SUBS[k] : '';
}
// volumes and weights, in teaspoons and ounces
const VOL = { teaspoon: 1, tsp: 1, tablespoon: 3, tbsp: 3, cup: 48, pint: 96, quart: 192, gallon: 768, 'fluid ounce': 6, stick: 24 }, WT = { ounce: 1, oz: 1, pound: 16, lb: 16, gram: .035274, kilogram: 35.274 };
export function convertAsk(t) {
  const u = Object.keys({ ...VOL, ...WT }).sort((a, b) => b.length - a.length).join('|');
  const m = t.match(new RegExp(`how many (${u})s? (?:are |is )?(?:there )?in (?:an? |one )?([\\d./]+|half an?|a quarter|quarter)? ?(?:of an? )?(${u})s?`)); if (!m) return '';
  const n = !m[2] ? 1 : /half/.test(m[2]) ? .5 : /quarter/.test(m[2]) ? .25 : m[2].includes('/') ? Number(m[2].split('/')[0]) / Number(m[2].split('/')[1]) : Number(m[2]);
  const T = VOL[m[1]] && VOL[m[3]] ? VOL : WT[m[1]] && WT[m[3]] ? WT : null; if (!T || !n) return '';
  const v = Math.round(n * T[m[3]] / T[m[1]] * 100) / 100;
  return `${fmtQty(v)} ${m[1]}${v === 1 ? '' : 's'}.`;
}

// ---------- timers (keep going while the app is open, whatever screen you're on) ----------
const timers = []; let tick;
const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return `${h ? h + ':' : ''}${h ? String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`; };
const longTime = s0 => { const s = Math.max(0, Math.round(s0)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = Math.round(s % 60); return [h && `${h} hour${h > 1 ? 's' : ''}`, m && `${m} minute${m > 1 ? 's' : ''}`, !h && x && `${x} second${x > 1 ? 's' : ''}`].filter(Boolean).join(' ') || 'no time'; };
let audio;
const beep = () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); for (let i = 0; i < 4; i++) { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = i % 2 ? 1175 : 880; g.gain.setValueAtTime(.25, audio.currentTime + i * .28); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + i * .28 + .24); o.connect(g).connect(audio.destination); o.start(audio.currentTime + i * .28); o.stop(audio.currentTime + i * .28 + .26); } } catch { } };
export function startTimer(sec, label = 'Timer') {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { }
  timers.push({ id: Math.random().toString(36).slice(2), label, end: Date.now() + sec * 1000 });
  tick ||= setInterval(() => {
    for (const t of timers.filter(t => t.end <= Date.now())) { timers.splice(timers.indexOf(t), 1); beep(); haptic(400); setTimeout(beep, 1500); toast(`${t.label}: time’s up!`, { icon: '⏰', ms: 15000, action: 'OK' }); tote()?.react('jump', 'surprised'); if (voicePrefs().when !== 'off') setTimeout(() => speak(`Time's up! ${t.label}.`), 1300); }
    window.dispatchEvent(new Event('cook:tick'));
    if (!timers.length) { clearInterval(tick); tick = null; }
  }, 500);
  window.dispatchEvent(new Event('cook:tick'));
}
const SEC = u => /^s/.test(u) ? 1 : /^m/.test(u) ? 60 : 3600;
const TIME = /(\d+(?:\.\d+)?|an?|one|two|three|four|five|ten|fifteen|twenty|thirty|half an)\s*(?:(?:-|–|to|or)\s*(\d+(?:\.\d+)?))?\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b(?:\s*(?:and\s*)?(\d+)\s*(minutes?|mins?))?/i;
const NUMS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, 'half an': .5 };
export const readTime = s => { const m = String(s).toLowerCase().match(TIME); if (!m) return 0; const n = NUMS[m[1]] ?? Number(m[1]); return n * SEC(m[3]) + (m[4] ? Number(m[4]) * 60 : 0); };
const timesIn = s => [...String(s).matchAll(new RegExp(TIME.source, 'gi'))].map(m => ({ text: m[0], sec: readTime(m[0]) })).filter(x => x.sec >= 20 && x.sec <= 36e3).slice(0, 3);

const DULL = new Set(['fresh', 'large', 'small', 'ground', 'whole', 'sliced', 'chopped', 'diced', 'dried', 'canned', 'frozen', 'cooked', 'black', 'white', 'red', 'green', 'sweet', 'hot', 'powder', 'extra', 'lean', 'plain', 'unsalted', 'sauce', 'all', 'purpose', 'mix', 'water']);
const uses = (step, ing) => { const s = new Set(wordsOf(step)), w = wordsOf(ing.name); const key = w.filter(x => !DULL.has(x) && x.length > 2); return key.length ? key.some(x => s.has(x)) : w.length > 0 && w.every(x => s.has(x)); };
const longUnit = (q, u) => ({ tbsp: 'tablespoon', tsp: 'teaspoon', oz: 'ounce', lb: 'pound', g: 'gram', ml: 'milliliter' }[u] || u) + (Number(q) > 1 && u && u !== 'ea' && !/s$/.test(u) ? 's' : '');
const keepAwake = on => { try { window.LarderNative?.keepAwake?.(on); if (on && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { keepAwake.lock = l; }).catch(() => { }); else if (!on) keepAwake.lock?.release?.(); } catch { } };

export async function cookMode(idOrRecipe, servings0) {
  const r = typeof idOrRecipe === 'string' ? recipeById(idOrRecipe) : idOrRecipe;
  if (!r?.steps?.length) return toast('That recipe has no steps written down', { icon: '📖' });
  const was = load(), resume = was?.id === r.id && Date.now() - was.ts < 6 * 36e5 ? was : null;
  let servings = servings0 || resume?.servings || r.servings || 4, at = resume ? resume.at : -1, hands = false, open = true, b, stand, talkOut = canSpeak() && voicePrefs().when !== 'off';
  const steps = r.steps, qty = i => scaleQty(i.qty, r.servings, servings);
  const amount = i => `${fmtQty(qty(i))} ${i.unit === 'ea' ? '' : longUnit(qty(i), i.unit)}`.trim(), one = i => `${amount(i)} ${i.unit === 'ea' && Number(qty(i)) <= 1 ? i.name.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : i.name}`;
  const keep = () => save({ id: r.id, at, servings, ts: Date.now() });

  openSheet({
    title: `👩‍🍳 ${esc(r.title)}`, cls: 'cook-sheet',
    html: `<div class="cook-top"><div class="cook-bar" data-bar></div><div class="talk-spot" data-spot></div></div><div class="cook-main" data-main aria-live="polite"></div><div class="cook-timers" data-timers></div><div class="cook-said" data-said hidden></div>
      <div class="row cook-nav"><button class="btn btn-ghost" data-back>◀ Back</button><button class="btn btn-brass grow" data-next>Next ▶</button></div>
      <form class="talk-form" data-form>${canListen() ? '<button type="button" class="btn btn-ghost" data-mic aria-label="Speak">🎤</button>' : ''}<input class="input" data-say placeholder="Ask: how much butter?" enterkeyhint="send" autocomplete="off" aria-label="Ask Tote"><button class="btn btn-ghost" aria-label="Send">➤</button></form>
      <div class="row wrap" style="gap:6px;margin-top:6px">${canSpeak() ? '<button class="chip" data-voice></button>' : ''}${canListen() ? '<button class="chip" data-hands></button>' : ''}<button class="chip" data-all>🧾 Ingredients</button><button class="chip" data-undo>↩️ Undo</button></div>`,
    onMount: (body, close) => {
      b = body; keepAwake(true); tote()?.hush(); tote()?.mute(true);
      stand = () => { const s = $('[data-spot]', b)?.getBoundingClientRect(); if (s?.width) tote()?.front({ x: s.left, y: s.top }); else tote()?.back(); };
      setTimeout(stand, 480); addEventListener('resize', stand); addEventListener('cook:tick', drawTimers);
      const reply = (text, { move = 'nod', face, out = talkOut } = {}) => { const el = $('[data-said]', b); el.hidden = false; el.textContent = text; tote()?.react(move, face, text); return out ? speak(text) : Promise.resolve(); };
      const draw = () => {
        keep();
        $('[data-bar]', b).innerHTML = `<b>${at < 0 ? 'Get ready' : at >= steps.length ? 'All done!' : `Step ${at + 1} of ${steps.length}`}</b><div class="cook-prog"><i style="width:${Math.max(0, Math.min(100, (at + 1) / (steps.length + 1) * 100))}%"></i></div>${at < 0 ? `<span class="row" style="gap:6px;margin-top:8px"><small>Serves</small><span class="stepper" style="height:36px"><button data-sv="-1">−</button><input value="${servings}" readonly style="width:40px"><button data-sv="1">+</button></span></span>` : ''}`;
        const m = recipeMatch(r, servings), main = $('[data-main]', b);
        if (at < 0) main.innerHTML = `<p class="cook-lead">First, get these out:</p>${m.rows.map(x => `<label class="cook-ing"><input type="checkbox"><span><b>${esc(amount(x.ing))} ${esc(x.ing.name)}</b><small>${x.stock[0] ? `📍 ${esc(crumb(spotFor(x.stock[0])))}` : x.staple ? 'A staple' : x.ing.optional ? 'Optional' : '🛒 Not in the house'}</small></span></label>`).join('')}`;
        else if (at >= steps.length) main.innerHTML = `<p class="cook-step">That’s it. Enjoy! 🎉</p><button class="btn btn-sage btn-block" data-cooked>✅ I cooked this (take off what I used)</button><button class="btn btn-ghost btn-block" data-leave style="margin-top:8px">Just close</button>`;
        else {
          const s = steps[at], need = r.ingredients.filter(i => uses(s, i)), times = timesIn(s);
          main.innerHTML = `<p class="cook-step">${esc(s)}</p>${need.length ? `<div class="cook-need">${need.map(i => `<span>${esc(amount(i))} <b>${esc(i.name)}</b></span>`).join('')}</div>` : ''}${times.length ? `<div class="row wrap" style="gap:8px">${times.map((t, i) => `<button class="btn btn-ghost" data-t="${i}">⏱️ ${esc(t.text)}</button>`).join('')}</div>` : ''}`;
          main.querySelectorAll('[data-t]').forEach(x => x.onclick = () => { const t = times[Number(x.dataset.t)]; startTimer(t.sec, `${r.title}, step ${at + 1}`); reply(`Timer set for ${longTime(t.sec)}.`); });
        }
        main.scrollTop = 0;
        b.querySelectorAll('[data-sv]').forEach(x => x.onclick = () => { servings = Math.max(1, servings + Number(x.dataset.sv)); haptic(); draw(); });
        $('[data-next]', b).hidden = at >= steps.length; $('[data-next]', b).textContent = at < 0 ? 'Start cooking ▶' : at === steps.length - 1 ? 'Finish ✓' : 'Next ▶'; $('[data-back]', b).disabled = at < 0;
        $('[data-cooked]', b)?.addEventListener('click', async () => { save(null); const R = await import('../views/recipes.js'); close(); setTimeout(() => R.cookedFlow(r, recipeMatch(r, servings), servings), 320); });
        $('[data-leave]', b)?.addEventListener('click', () => { save(null); close(); });
        const v = $('[data-voice]', b), h = $('[data-hands]', b); if (v) v.textContent = talkOut ? '🔊 Reading aloud' : '🔇 Silent'; if (h) { h.textContent = hands ? '🎙️ Hands-free on' : '🎙️ Hands-free'; h.classList.toggle('on', hands); }
      };
      const sayStep = () => at < 0 ? Promise.resolve() : at >= steps.length ? reply('All done. Enjoy your meal!', { move: 'celebrate', face: 'joy' }) : (tote()?.react('nod', 'happy', steps[at]), $('[data-said]', b).hidden = true, talkOut ? speak(`Step ${at + 1}. ${steps[at]}`) : Promise.resolve());
      const go = n => { at = Math.max(-1, Math.min(steps.length, n)); haptic(); draw(); return sayStep(); };
      const ingOf = t => { const w = wordsOf(t); return r.ingredients.find(i => { const iw = wordsOf(i.name); return w.length && (w.every(x => iw.includes(x)) || iw.filter(x => !DULL.has(x)).some(x => w.includes(x))); }); };

      // what you can say while cooking. heard = it came through hands-free, so anything that isn't for Tote is ignored
      const hear = async (text, heard = false) => {
        const named = /^\W*(hey |hi |ok |okay )?tote\b/i.test(text), t = String(text).toLowerCase().replace(/’/g, "'").replace(/^\W*(hey |hi |ok |okay )?tote\W*/i, '').replace(/[?.!]+$/, '').trim(); let m;
        if (!t) return named ? reply('Yes?', { move: 'bigwave' }) : null;
        if (/^(next|continue|done|keep going|go on|what'?s next|next step|okay next|ok next|got it|ready|i'?m done|start cooking)\b/.test(t) && t.split(' ').length < 6) return go(at + 1);
        if (/^(back|previous|go back|last step|previous step)\b/.test(t)) return go(at - 1);
        if (/^(repeat|again|say (that|it) again|what was that|what step|which step|read (it|that)( again)?|one more time|current step)\b/.test(t)) return at < 0 ? reply('We’re still getting things out. Say next to start.') : sayStep();
        if ((m = t.match(/^(?:go to |skip to )?step (\d+|one|two|three|four|five)\b/))) return go((NUMS[m[1]] || Number(m[1])) - 1);
        if (/\b(stop|quiet|shush|be quiet)\b/.test(t) && t.split(' ').length < 4) { stopSpeaking(); return null; }
        if (/^(undo|take that back)\b/.test(t)) { const U = await import('./undo.js'); return reply(U.doUndo() ? 'Took that back.' : 'Nothing to undo.'); }
        if (/\b(cancel|stop|clear) (the |my )?timers?\b/.test(t)) { const n = timers.length; timers.length = 0; drawTimers(); return reply(n ? 'Timer stopped.' : 'No timers are running.'); }
        if (/\b(how (long|much time)|time) (is )?(left|remaining|to go)\b|\bcheck (the |my )?timer\b/.test(t)) return reply(timers.length ? timers.map(x => `${longTime((x.end - Date.now()) / 1000)} left`).join(', and ') + '.' : 'No timers are running.');
        if (/\btimer\b|^(set|start) .*(minute|hour|second)/.test(t)) { const sec = readTime(t) || (at >= 0 && at < steps.length ? timesIn(steps[at])[0]?.sec : 0); if (!sec) return reply('For how long? Say, set a timer for ten minutes.', { move: 'think' }); startTimer(sec, r.title); return reply(`Timer set for ${longTime(sec)}.`); }
        const conv = convertAsk(t); if (conv) return reply(conv);
        if ((m = t.match(/(?:substitut\w*|replace\w*|swap\w*|instead of|in place of|out of|don'?t have(?: any)?|no more|ran out of)(?: for| the| of)?\s+(.+)/)) || (m = t.match(/what can i use for (.+)/))) {
          const sub = substitute(m[1]); if (sub) return reply(sub);
          if (brainOn()) return ai(t);
          return reply(`I don’t know a good swap for ${wordsOf(m[1]).join(' ') || 'that'}.`, { move: 'shrug', face: 'confused' });
        }
        if ((m = t.match(/how (?:much|many) (.+?)(?: do (?:i|we) (?:need|use|add)| goes in| is (?:in )?(?:it|there)| should i (?:use|add))?$/))) { const i = ingOf(m[1]); if (i) return reply(`${one(i)}.`); }
        if (/^(what are the |read (me )?the |list )?ingredients\b|what do i need/.test(t)) { const list = at >= 0 && at < steps.length && /this step|now/.test(t) ? r.ingredients.filter(i => uses(steps[at], i)) : r.ingredients; return reply(list.map(one).join(', ') + '.'); }
        if ((m = t.match(/^where(?:'s| is| are)(?: the| my)? (.+)/))) { const c = rank(wordsOf(m[1])).filter(x => x.all && Number(x.it.qty) > 0)[0]; return reply(c ? `${c.it.name}: ${crumb(spotFor(c.it))}.` : `I don’t see ${wordsOf(m[1]).join(' ')} in the house.`, { move: c ? 'point' : 'shrug' }); }
        if (/^(i'?m |we'?re )?(finish|finished|all done|exit|close|stop cooking|quit)/.test(t)) return go(steps.length);
        if (heard && !named) return null; // kitchen chatter
        // anything else about the house: "need more butter", "used the last of the eggs", "bought milk"
        const { tellTote } = await import('./talk.js'), x = await tellTote(t);
        if (x?.said) return reply(x.said, { move: 'pack' });
        if (brainOn()) return ai(t);
        return reply(x?.ask || 'I didn’t get that. Try next, repeat, set a timer, or how much butter.', { move: 'shrug', face: 'confused' });
      };
      const ai = async t => {
        reply('Let me think…', { move: 'think', face: 'thinking', out: false });
        try { const a = await think(t, { cooking: { title: r.title, servings, ingredients: r.ingredients.map(i => `${amount(i)} ${i.name}`).join(', '), step: at + 1, stepText: steps[at] || '' } }); return open && reply(a.say || 'I’m not sure about that one.', { move: 'nod' }); } catch { return open && reply('I can’t reach my thinking cap right now.', { move: 'shrug' }); }
      };
      const loop = async () => {
        while (open && hands) {
          while (open && hands && (isSpeaking() || document.hidden)) await new Promise(x => setTimeout(x, 250));
          if (!open || !hands) break;
          $('[data-hands]', b)?.classList.add('hearing'); const t0 = Date.now(), s = await listen({ quiet: true }); $('[data-hands]', b)?.classList.remove('hearing');
          if (s && open && hands) await hear(s, true); else await new Promise(x => setTimeout(x, Date.now() - t0 < 700 ? 1600 : 300)); // a recognizer that gives up at once gets a rest
        }
      };
      $('[data-next]', b).onclick = () => go(at + 1); $('[data-back]', b).onclick = () => go(at - 1);
      $('[data-all]', b).onclick = () => { openSheet({ title: 'Ingredients', html: recipeMatch(r, servings).rows.map(x => `<div class="cook-ing"><span><b>${esc(amount(x.ing))} ${esc(x.ing.name)}</b><small>${x.stock[0] ? `📍 ${esc(crumb(spotFor(x.stock[0])))}` : ''}</small></span></div>`).join('') }); };
      $('[data-undo]', b).onclick = () => import('./undo.js').then(U => U.doUndo());
      $('[data-voice]', b)?.addEventListener('click', () => { talkOut = !talkOut; if (!talkOut) stopSpeaking(); draw(); if (talkOut) sayStep(); });
      $('[data-hands]', b)?.addEventListener('click', () => { hands = !hands; draw(); if (hands) { reply('Hands-free is on. Say next, repeat, or start with Tote to ask me anything.'); loop(); } else stopListening(); });
      $('[data-mic]', b)?.addEventListener('click', async e => { if (hands) return; const mic = e.currentTarget; mic.classList.add('on'); tote()?.react('think', 'curious'); const s = await listen({ onPartial: p => { $('[data-say]', b).value = p; } }); mic.classList.remove('on'); $('[data-say]', b).value = ''; if (s && open) hear(s); });
      $('[data-form]', b).addEventListener('submit', e => { e.preventDefault(); const i = $('[data-say]', b), v = i.value.trim(); i.value = ''; i.blur(); if (v) hear(v); });
      b._hear = hear; draw(); drawTimers();
      if (at < 0) reply(resume ? 'Welcome back!' : `Let’s make ${r.title}! Get everything out, then say next.`, { move: 'bigwave', face: 'happy' }); else sayStep();
    },
    onClose: () => { open = false; hands = false; stopSpeaking(); stopListening(); keepAwake(false); removeEventListener('resize', stand); removeEventListener('cook:tick', drawTimers); tote()?.mute(false); tote()?.back(); },
  });
  function drawTimers() {
    const host = b && $('[data-timers]', b); if (!host) return;
    host.innerHTML = timers.map(t => `<button class="chip on" data-x="${t.id}" aria-label="Stop this timer">⏰ ${clock((t.end - Date.now()) / 1000)} ✕</button>`).join('');
    host.querySelectorAll('[data-x]').forEach(x => x.onclick = () => { const i = timers.findIndex(t => t.id === x.dataset.x); if (i >= 0) timers.splice(i, 1); drawTimers(); });
  }
}
// tonight's planned recipe, if there is one
export const tonight = () => state.events.filter(e => e.date === today() && e.kind !== 'reminder').flatMap(e => e.recipeIds || []).map(recipeById).find(Boolean) || null;
export { FOOD_BY_ID, matchFood };
