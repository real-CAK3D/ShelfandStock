// Recipes from other sites. You browse the site in the app; when the page has a recipe, "Save this recipe" hands over the
// recipe card the site itself publishes for search engines (schema.org). Kept with a link back to where it came from.
import { matchFood } from '../data/foods.js';
import { parseLine } from '../views/recipes.js';

export const SITES = [
  ['Allrecipes', '🍳', 'https://www.allrecipes.com/', q => `https://www.allrecipes.com/search?q=${q}`],
  ['Budget Bytes', '💰', 'https://www.budgetbytes.com/', q => `https://www.budgetbytes.com/?s=${q}`],
  ['Simply Recipes', '🥗', 'https://www.simplyrecipes.com/', q => `https://www.simplyrecipes.com/search?q=${q}`],
  ['Food Network', '📺', 'https://www.foodnetwork.com/recipes', q => `https://www.foodnetwork.com/search/${q}-`],
  ['BBC Good Food', '🇬🇧', 'https://www.bbcgoodfood.com/recipes', q => `https://www.bbcgoodfood.com/search?q=${q}`],
  ['Serious Eats', '🔬', 'https://www.seriouseats.com/', q => `https://www.seriouseats.com/search?q=${q}`],
  ['Taste of Home', '🏡', 'https://www.tasteofhome.com/recipes/', q => `https://www.tasteofhome.com/search/?q=${q}`],
  ['King Arthur', '🍞', 'https://www.kingarthurbaking.com/recipes', q => `https://www.kingarthurbaking.com/search?query=${q}`],
  ['Search everywhere', '🔎', 'https://www.google.com/', q => `https://www.google.com/search?q=${q}+recipe`],
];
export const canBrowse = () => !!window.LarderNative?.openRecipePage;
export const browse = url => new Promise(res => { window.__recipeGot = json => { window.__recipeGot = null; let d = null; try { d = JSON.parse(json || 'null'); } catch { } res(d); }; window.LarderNative.openRecipePage(url); });

const txt = v => { const d = document.createElement('textarea'); d.innerHTML = String(v ?? '').replace(/<[^>]*>/g, ' '); return d.value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/ ([,.;:])/g, '$1').trim(); };
const first = v => Array.isArray(v) ? v[0] : v;
const minutes = iso => { const m = String(first(iso) || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/); return m && (m[1] || m[2] || m[3]) ? Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : null; };
function steps(v) {
  if (!v) return [];
  if (typeof v === 'string') return txt(v.replace(/<\/(p|li)>|<br\s*\/?>/gi, ' \n ')) && v.replace(/<\/(p|li)>|<br\s*\/?>/gi, '\n').split(/\n+/).map(txt).filter(s => s.length > 3);
  if (Array.isArray(v)) return v.flatMap(steps);
  if (v.itemListElement) return steps(v.itemListElement);
  return steps(v.text || v.name || '');
}
const TYPE = [[/dessert|cake|cookie|pie\b|brownie|sweet/i, 'Dessert'], [/breakfast|brunch/i, 'Breakfast'], [/drink|beverage|cocktail|smoothie/i, 'Drink'], [/side|salad|appetizer|starter|sauce|bread/i, 'Side'], [/snack/i, 'Snack'], [/lunch|sandwich/i, 'Lunch']];
const hash = s => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x.toString(36); };
// the site's recipe card → a recipe here. null when it isn't one.
export function fromCard(d, pageUrl) {
  if (!d || typeof d !== 'object') return null;
  const title = txt(first(d.name)).slice(0, 120), lines = [].concat(d.recipeIngredient || d.ingredients || []).map(txt).filter(Boolean).slice(0, 60), how = steps(d.recipeInstructions).map(s => s.slice(0, 1200)).slice(0, 60);
  if (!title || !lines.length) return null;
  let url = ''; try { const u = new URL(pageUrl); if (u.protocol === 'https:') url = u.origin + u.pathname; } catch { }
  const im = first(d.image), image = typeof im === 'string' ? im : im?.url ? first(im.url) : '';
  const what = [].concat(d.recipeCategory || [], d.keywords || []).map(txt).join(' ') + ' ' + title;
  const n = String(first(d.recipeYield) ?? '').match(/\d+/);
  const food = matchFood(title);
  return {
    id: 'web-' + hash(url || title), source: 'web', title, emoji: food?.emoji || '🍲', type: (TYPE.find(([re]) => re.test([].concat(d.recipeCategory || []).map(txt).join(' '))) || TYPE.find(([re]) => re.test(what)) || [0, 'Dinner'])[1],
    cuisine: txt(first(d.recipeCuisine)).slice(0, 40), time: minutes(d.totalTime) || ((minutes(d.prepTime) || 0) + (minutes(d.cookTime) || 0)) || null, servings: n ? Math.max(1, Math.min(60, Number(n[0]))) : 4,
    tags: [], image: /^https:\/\/[^"'<>\s`]+$/.test(image) ? image : '', url, site: url ? new URL(url).hostname.replace(/^www\./, '') : '', by: txt(first(d.author)?.name || first(d.author) || '').slice(0, 60),
    ingredients: lines.map(l => ({ ...parseLine(l.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()), note: l.slice(0, 120) })), steps: how,
  };
}
