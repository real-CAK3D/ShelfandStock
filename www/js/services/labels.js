// What a package's own printing says: the Nutrition Facts panel and the ingredients, read from the text of a
// photo. The text reader gets some letters wrong (O for 0, l for 1), so numbers are read loosely and every
// field can be fixed by hand before it's saved.

const num = s => { const x = Number(String(s).replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(',', '.')); return isFinite(x) ? x : null; };
// "Total Fat 8g", "Sodium 470mg", "Calories 250"; the label word, then the first number after it
const grab = (t, re, unit = '(?:m?g)?') => { const m = t.match(new RegExp(`(?:${re})[^0-9OolI|<]{0,12}<?\\s*([0-9OolI|]+(?:[.,][0-9]+)?)\\s*${unit}`, 'i')); return m ? num(m[1]) : null; };

export function parseNutrition(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const per = (t.match(/serving size\s*:?\s*([^%]{1,40}?)(?=\s*(?:amount|calories|servings|\d+\s*servings|$))/i) || [])[1]?.trim() || '';
  const servings = (t.match(/([0-9.]+|about\s+[0-9.]+)\s*servings? per container/i) || t.match(/servings? per container\s*:?\s*(about\s+)?([0-9.]+)/i) || [])[1] || '';
  const n = {
    // the reader often takes a small "g" for a 9: "1 cup (559)" is 55g
    per: per.replace(/\s+/g, ' ').replace(/\((\d+)9\)/, '($1g)').slice(0, 40), servings: servings.trim(),
    kcal: grab(t, 'calories', ''),
    fat: grab(t, 'total\\s*fat'), satFat: grab(t, 'saturated\\s*fat|sat\\.?\\s*fat'), transFat: grab(t, 'trans\\s*fat'),
    chol: grab(t, 'cholesterol'), sodium: grab(t, 'sodium'),
    carbs: grab(t, 'total\\s*carb(?:ohydrate|\\.)?s?'), fiber: grab(t, 'dietary\\s*fiber|fiber'),
    sugars: grab(t, 'total\\s*sugars|sugars'), protein: grab(t, 'protein'),
  };
  // a panel with nothing readable isn't worth keeping
  return ['kcal', 'fat', 'carbs', 'protein', 'sodium'].some(k => n[k] != null) ? n : null;
}

const ALLERGENS = ['milk', 'egg', 'eggs', 'fish', 'shellfish', 'tree nuts', 'peanuts', 'peanut', 'wheat', 'soy', 'sesame', 'almonds', 'pecans', 'walnuts', 'cashews', 'coconut'];

export function parseIngredients(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const at = t.search(/ingredients?\s*:/i);
  let body = at >= 0 ? t.slice(at).replace(/^ingredients?\s*:\s*/i, '') : t;
  // the list ends where the allergy line or the maker's address starts
  const end = body.search(/\b(contains\s*:|allergen|may contain|manufactured (?:in|on|by|for)|distributed by|produced in|made in a facility|nutrition facts|keep refrigerated|\d{5}(?:-\d{4})?\b)/i);
  const contains = (t.match(/contains\s*:?\s*([^.]{3,120})/i) || [])[1] || '';
  if (end > 0) body = body.slice(0, end);
  body = body.replace(/\s*[.;]\s*$/, '').trim();
  const allergens = [...new Set(ALLERGENS.filter(a => new RegExp(`\\b${a}\\b`, 'i').test(contains)).map(a => a.replace(/^eggs$/, 'egg').replace(/^peanut$/, 'peanuts')))];
  return { ingredients: body.slice(0, 3000), allergens };
}
