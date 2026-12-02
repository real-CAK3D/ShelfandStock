// Tell it what happened, in plain words: "used the last sleeve of premium crackers, out of milk, bought 3 cans of tuna".
// Each part becomes a change to one thing in the house. Nothing changes until you look it over and tap Apply.

import { state, adjustQty, update, who, pullOf, groupOf, fmtQty, standIns } from '../store.js';
import { FOOD_BY_ID, matchFood } from '../data/foods.js';
import { openSheet, esc, attr, toast, haptic, $ } from './dom.js';
import { crumb } from './itemSheet.js';

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, half: 0.5, couple: 2 };
const ACTIONS = {
  gone: { label: 'Used up / out', re: /\b(out of|ran out|run out|running out|finished|used up|all gone|gone|no more|the last|last of|last one|last sleeve|last bag|last can|last box|empty)\b/ },
  toss: { label: 'Tossed', re: /\b(threw|thrown|tossed|toss|throw|went bad|gone bad|spoiled|moldy|expired)\b/ },
  add: { label: 'Bought / added', re: /\b(bought|buy|got|picked up|added|restocked|stocked up|brought home)\b/ },
  use: { label: 'Used some', re: /\b(used|use|ate|eaten|had|drank|took|cooked|opened|made|fed)\b/ },
};
const FILLER = new Set(['the', 'of', 'a', 'an', 'some', 'my', 'our', 'we', 'i', 'it', 'from', 'in', 'on', 'to', 'for', 'and', 'all', 'more', 'last', 'one', 'ones', 'just', 'up', 'out', 'off', 'that', 'this', 'those', 'these', 'there', 'is', 'are', 'was', 'were', 'have', 'has', 'any', 'left', 'today', 'yesterday', 'tonight', 'again', 'new',
  'sleeve', 'sleeves', 'box', 'boxes', 'bag', 'bags', 'can', 'cans', 'jar', 'jars', 'bottle', 'bottles', 'pack', 'packs', 'package', 'packet', 'packets', 'carton', 'cartons', 'loaf', 'loaves', 'piece', 'pieces', 'cup', 'cups', 'gallon', 'gallons', 'half', 'couple', 'dozen', 'bit', 'rest', 'whole', 'container', 'tub', 'tin', 'pound', 'pounds', 'lb', 'lbs']);
const stem = w => w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && /(ch|sh|x|s)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const toks = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(stem);

function rank(words) {
  if (!words.length) return [];
  const scored = [], meant = matchFood(words.join(' '))?.id, like = meant ? standIns(meant) : new Set();
  for (const it of state.items) {
    const food = FOOD_BY_ID[it.foodId];
    const name = new Set(toks(`${it.name} ${food?.name || ''}`)), extra = new Set(toks(`${it.brand || ''} ${it.kind || ''} ${(food?.aliases || []).join(' ')}`));
    let score = 0, hit = 0;
    for (const w of words) { if (name.has(w)) { score += 3; hit++; } else if (extra.has(w)) { score += 2; hit++; } }
    if (!hit) continue;
    score += hit === words.length ? 4 : 0;          // every word you said fits it
    const plain = toks(food?.name || ''), said = new Set(words);
    if (plain.length && plain.every(w => said.has(w))) score += 3;                   // "milk" is Milk, not Dry Milk
    if (like.has(it.foodId)) score += 4;                                              // the food you named, or one that stands in for it
    else if (plain.length && !plain.some(w => said.has(w))) score -= 2;              // Whole Milk *Ricotta* is ricotta
    score -= 0.5 * toks(it.name).filter(w => !said.has(w) && !FILLER.has(w)).length; // fewer extra words is closer
    score += Number(it.qty) > 0 ? 2 : 0;            // you can't use what's not there
    score += pullOf(it) === 'now' ? 1 : 0;          // the one you grab from
    scored.push({ it, score });
  }
  // one row per linked group: its grab-from spot
  const seen = new Set();
  return scored.sort((a, b) => b.score - a.score).filter(({ it }) => { const k = it.group || it.id; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5).map(x => x.it);
}
const spotFor = it => { const g = groupOf(it).filter(x => Number(x.qty) > 0); return g.find(x => pullOf(x) === 'now') || g[0] || it; };

export function parseQuick(text) {
  const parts = String(text).toLowerCase().split(/[,;\n]|\.(?!\d)|\band then\b|\bthen\b|\balso\b|\band (?=(?:we |i )?(?:used|ate|bought|got|finished|ran|threw|tossed|are out|took|opened|out of)\b)/).map(s => s?.trim()).filter(Boolean);
  let lastAct = 'use';
  return parts.map(p => {
    const act = Object.keys(ACTIONS).find(k => ACTIONS[k].re.test(p)) || lastAct; lastAct = act;
    const nm = p.match(/\b(\d+(?:\.\d+)?)\b/) || p.match(new RegExp(`\\b(${Object.keys(NUM).join('|')})\\b(?! of the)`));
    const qty = nm ? (NUM[nm[1]] ?? Number(nm[1])) : 1;
    let rest = p; for (const k of Object.keys(ACTIONS)) rest = rest.replace(ACTIONS[k].re, ' ');
    const words = toks(rest).filter(w => !FILLER.has(w) && !/^\d/.test(w) && !(w in NUM));
    const cands = rank(words);
    return { text: p, act, qty, cands, pick: cands[0] ? spotFor(cands[0]).id : null };
  }).filter(r => r.text.length > 1);
}

function apply(row) {
  const it = state.items.find(x => x.id === row.pick); if (!it) return false;
  const have = Number(it.qty) || 0;
  if (row.act === 'add') adjustQty(it.id, row.qty);
  else if (row.act === 'use') adjustQty(it.id, -Math.min(row.qty, have));
  else if (row.act === 'gone') adjustQty(it.id, -have);
  else if (row.act === 'toss') update(s => {
    const x = s.items.find(y => y.id === it.id); if (!x) return;
    s.history.push({ ts: Date.now(), by: who(), type: 'tossed', name: x.name, foodId: x.foodId, qty: x.qty, cat: x.cat });
    x.qty = 0; delete x.batches;
  }, 'item-qty');
  return true;
}

export function quickSheet(text) {
  const rows = parseQuick(text);
  if (!rows.length) return toast('Say what happened, like “used the last of the milk”', { icon: '💬' });
  openSheet({
    title: '💬 Got it?',
    html: `<p class="small muted" style="margin-top:0">Check each one, change it if I guessed wrong, then Apply.</p><div data-q></div>
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn btn-ghost grow" data-cancel>Cancel</button><button class="btn btn-brass grow" data-apply>Apply</button></div>`,
    onMount: (b, close) => {
      const host = $('[data-q]', b);
      host.innerHTML = rows.map((r, n) => `<div class="card pad" style="margin-bottom:8px;padding:10px">
          <label class="row" style="gap:8px;align-items:flex-start"><input type="checkbox" data-on="${n}" ${r.pick ? 'checked' : ''} style="margin-top:4px"><span class="grow">
            <small class="muted">“${esc(r.text)}”</small>
            ${r.cands.length ? `<select class="input" data-pick="${n}" style="margin:6px 0">${r.cands.map(c => { const s = spotFor(c); return `<option value="${attr(s.id)}" ${s.id === r.pick ? 'selected' : ''}>${esc(s.name)}${s.brand ? ` (${esc(s.brand)})` : ''} · ${fmtQty(s.qty)} ${esc(s.unit)} · ${esc(crumb(s))}</option>`; }).join('')}</select>` : '<div class="small" style="color:var(--tomato);margin:6px 0">Couldn’t find that in the house.</div>'}
            <div class="row" style="gap:6px"><select class="input" data-act="${n}" style="flex:1">${Object.entries(ACTIONS).map(([k, a]) => `<option value="${k}" ${k === r.act ? 'selected' : ''}>${a.label}</option>`).join('')}</select>
            <input class="input" data-qty="${n}" inputmode="decimal" value="${r.qty}" style="width:64px" aria-label="How many"></div>
          </span></label></div>`).join('');
      $('[data-cancel]', b).onclick = close;
      $('[data-apply]', b).onclick = () => {
        let done = 0;
        rows.forEach((r, n) => {
          if (!$(`[data-on="${n}"]`, host).checked) return;
          r.pick = $(`[data-pick="${n}"]`, host)?.value || null; r.act = $(`[data-act="${n}"]`, host).value; r.qty = Math.max(0, Number($(`[data-qty="${n}"]`, host).value) || 1);
          if (apply(r)) done++;
        });
        haptic(15); close(); toast(done ? `Updated ${done} thing${done > 1 ? 's' : ''}` : 'Nothing changed', { icon: '💬' });
      };
    },
  });
}
