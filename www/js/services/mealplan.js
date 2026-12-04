// Meal plans, up to two weeks (or further) out: what's planned, filling empty days, swapping, moving and shopping for them.
import { state, update, uid, today, addDays, daysBetween, saveEvent, recipeById, recipeMatch, allRecipes, addToList, fmtDate } from '../store.js';

export const SLOTS = ['Breakfast', 'Lunch', 'Snack', 'Dinner', 'Dessert'];
export const mealsBetween = (a, b, slot) => state.events.filter(e => e.kind !== 'reminder' && e.date >= a && e.date <= b && (!slot || e.slot === slot)).sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : SLOTS.indexOf(x.slot) - SLOTS.indexOf(y.slot));
export function planMeal({ date, slot = 'Dinner', recipe = null, title = '', guests }) {
  const ev = { id: uid(), date, kind: 'meal', slot, title: recipe?.title || title, emoji: recipe?.emoji || '🍽️', recipeIds: recipe ? [recipe.id] : [], guests: guests || state.settings.household || 2, notes: '' };
  if (recipe && !recipeById(recipe.id)) update(s => { s.recipes.unshift({ ...recipe, partial: undefined }); }, 'recipe-save');
  saveEvent(ev);
  return ev;
}
// the best recipes for a meal: what you have, what's going bad first, nothing you're already having soon
export function ranked(slot, around = today()) {
  const type = slot === 'Breakfast' ? ['Breakfast'] : slot === 'Lunch' ? ['Lunch', 'Dinner'] : slot === 'Dessert' ? ['Dessert'] : slot === 'Snack' ? ['Snack'] : ['Dinner'];
  const taken = new Set(state.events.filter(e => Math.abs(daysBetween(e.date, around)) <= 10).flatMap(e => e.recipeIds || []));
  return allRecipes().filter(r => type.includes(r.type) && !taken.has(r.id)).map(r => ({ r, m: recipeMatch(r) })).sort((a, b) => score(b) - score(a));
}
const score = ({ r, m }) => m.pct * 2 - m.missing.length * .15 + (m.usesExpiring ? .4 : 0) + (state.favorites.includes(r.id) ? .3 : 0) + (r.type === 'Lunch' ? .2 : 0);
// suggestions for the empty days, different each day
export function suggestDays({ from = today(), days = 7, slot = 'Dinner' } = {}) {
  const list = ranked(slot, addDays(from, Math.floor(days / 2))), out = []; let i = 0;
  for (let n = 0; n < days; n++) { const d = addDays(from, n); if (state.events.some(e => e.date === d && e.slot === slot)) continue; const x = list[i++]; if (!x) break; out.push({ date: d, slot, ...x }); }
  return out;
}
export const missingFor = evs => { const out = []; for (const e of evs) for (const r of (e.recipeIds || []).map(recipeById).filter(Boolean)) for (const x of recipeMatch(r, e.guests || r.servings).missing) out.push({ e, r, x }); return out; };
export function shopFor(evs) {
  let n = 0;
  for (const { e, r, x } of missingFor(evs)) if (addToList({ name: x.food?.name || x.ing.name, foodId: x.food?.id, qty: x.short || x.need, unit: x.ing.unit, reason: `${r.title} · ${fmtDate(e.date)}` })) n++;
  return n;
}
export const moveMeal = (id, date) => update(s => { const e = s.events.find(x => x.id === id); if (e) e.date = date; }, 'event-save');
export function swapMeal(id) {
  const e = state.events.find(x => x.id === id); if (!e) return null;
  const pick = ranked(e.slot, e.date).filter(x => !(e.recipeIds || []).includes(x.r.id))[Math.floor(Math.random() * 4)];
  if (!pick) return null;
  saveEvent({ ...e, title: pick.r.title, emoji: pick.r.emoji, recipeIds: [pick.r.id] });
  return pick;
}
// things in the freezer that a meal tomorrow needs out today
export function thawFor(date = addDays(today(), 1)) {
  const out = [];
  for (const e of mealsBetween(date, date)) for (const r of (e.recipeIds || []).map(recipeById).filter(Boolean)) for (const x of recipeMatch(r).rows) { const it = x.stock[0]; if (it && ['meat', 'seafood', 'poultry'].includes(it.cat) && state.zones.find(z => z.kind === 'freezer' && z.sections.some(s => s.id === it.sectionId))) out.push({ it, e }); }
  return out.filter((x, i) => out.findIndex(y => y.it.id === x.it.id) === i);
}
