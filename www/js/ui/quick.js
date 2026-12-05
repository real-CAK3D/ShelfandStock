// Understanding plain words: "used the last sleeve of crackers, need eggs and milk, we're not drinking coffee this week,
// what can I make with chicken?" This file only works out what was meant; ui/talk.js does it and answers.

import { state, pullOf, groupOf, allRecipes, recipeMatch, standIns, itemStatus, today, addDays, isLead, groupQty } from '../store.js';
import { FOOD_BY_ID, matchFood } from '../data/foods.js';
import { iso } from '../data/holidays.js';

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, couple: 2, few: 3 };
const NUMRE = Object.keys(NUM).join('|');
export const ACTIONS = {
  gone: { label: 'Used it up', re: /\b(all out of|out of|ran out of|ran out|run out|finished off|finished|finish|used up|all gone|gone|no more|don'?t have any(?: more)?|the last of|the last|last of|last one|empty|emptied|killed)\b/ },
  toss: { label: 'Tossed', re: /\b(threw away|threw out|threw|thrown|tossed|toss|throw out|throw away|throw|went bad|gone bad|spoiled|moldy|got moldy)\b/ },
  open: { label: 'Opened', re: /\b(opened|open|cracked open)\b/ },
  add: { label: 'Bought / added', re: /\b(bought|got|picked up|add|added|adding|restocked|stocked up on|brought home|put away|found)\b/ },
  use: { label: 'Used some', re: /\b(used|use|using|ate|eat|eaten|had|drank|drunk|took|cooked|made|fed|poured|finishing)\b/ },
};
const CONTAINERS = 'sleeve|box|boxes|bag|can|jar|bottle|pack|package|packet|carton|loaf|loaves|piece|gallon|container|tub|tin|jug|canister|roll|pouch|case|tube|stick|dozen|bunch|head';
const MEASURE = /\b(cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|slices?|handfuls?|scoops?|pinch|splash|glass(?:es)?|bowls?|servings?|spoonfuls?|grams?|bites?|some|little|bit|mugs?|drops?|squirt)\b/;
export const FILLER = new Set(['the', 'of', 'a', 'an', 'some', 'my', 'our', 'we', 'i', 'it', 'from', 'in', 'on', 'to', 'for', 'and', 'all', 'more', 'last', 'ones', 'just', 'up', 'out', 'off', 'that', 'this', 'those', 'these', 'there', 'is', 'are', 'was', 'were', 'have', 'has', 'any', 'left', 'today', 'yesterday', 'tonight', 'again', 'new', 'been', 'be', 'do', 'did', 'does', 'we\'re', 're', 've', 's', 'please', 'also', 'now', 'already', 'really', 'lot', 'lots', 'much', 'many', 'about', 'with', 'at', 'store', 'another', 'other', 'only', 'so', 'too', 'kind', 'stuff', 'morning', 'breakfast', 'lunch', 'dinner', 'night', 'week', 'she', 'he', 'they', 'us', 'me', 'you', 'get', 'need',
  'sleeve', 'box', 'bag', 'can', 'jar', 'bottle', 'pack', 'package', 'packet', 'carton', 'loaf', 'loave', 'piece', 'cup', 'gallon', 'half', 'couple', 'dozen', 'bit', 'rest', 'whole', 'container', 'tub', 'tin', 'pound', 'lb', 'canister', 'jug', 'roll', 'pouch', 'case', 'quarter', 'third', 'slice', 'handful', 'scoop', 'glass', 'glasse', 'bowl', 'serving', 'tablespoon', 'teaspoon', 'tbsp', 'tsp', 'ounce', 'oz', 'little', 'few', 'splash', 'pinch', 'mug', 'gram', 'bite', 'spoonful']);
const stem = w => w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && /(ch|sh|x|s|o)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const toks = s => String(s || '').toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(stem);
// "need rolls": a package word is the thing itself when nothing else was said
const PACKAGE = new Set(CONTAINERS.split('|').map(stem));
export const wordsOf = s => { const t = toks(s), w = t.filter(w => !FILLER.has(w) && !/^\d/.test(w) && !(w in NUM)); return w.length ? w : t.filter(w => PACKAGE.has(w)).slice(-1); };
export const spotFor = it => { const g = groupOf(it).filter(x => Number(x.qty) > 0); return g.find(x => pullOf(x) === 'now') || g[0] || it; };

// the things in the house those words could mean, best first. all = every word said fits it
export function rank(words) {
  if (!words.length) return [];
  const scored = [], meant = matchFood(words.join(' '))?.id, like = meant ? standIns(meant) : new Set(), said = new Set(words);
  for (const it of state.items) {
    const food = FOOD_BY_ID[it.foodId];
    const name = new Set(toks(`${it.name} ${food?.name || ''}`)), extra = new Set(toks(`${it.brand || ''} ${it.kind || ''} ${(food?.aliases || []).join(' ')}`));
    let score = 0, hit = 0;
    for (const w of words) { if (name.has(w)) { score += 3; hit++; } else if (extra.has(w)) { score += 2; hit++; } }
    if (!hit) continue;
    const all = hit === words.length;
    score += all ? 4 : 0;
    const own = new Set(toks(`${it.name} ${it.brand || ''}`)); if (words.every(w => own.has(w))) score += 2; // its own label says it all
    const exact = all && toks(it.name).every(w => said.has(w) || FILLER.has(w)); if (exact) score += 3; // its whole name, as written
    const plain = toks(food?.name || '');
    if (plain.length && plain.every(w => said.has(w))) score += 3;                   // "milk" is Milk, not Dry Milk
    if (like.has(it.foodId)) score += 4;                                              // the food you named, or one that stands in for it
    else if (plain.length && !plain.some(w => said.has(w))) score -= 2;              // Whole Milk *Ricotta* is ricotta
    score -= 0.5 * toks(it.name).filter(w => !said.has(w) && !FILLER.has(w)).length; // fewer extra words is closer
    score += Number(it.qty) > 0 ? 2 : 0;                                              // you can't use what's not there
    score += pullOf(it) === 'now' ? 1 : 0;                                            // the one you grab from
    scored.push({ it, score, all, same: like.has(it.foodId) || exact, meant: !!meant });
  }
  const seen = new Set(); // one row per linked group: its grab-from spot
  return scored.sort((a, b) => b.score - a.score).filter(({ it }) => { const k = it.group || it.id; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
}
// is there one clear answer?
const clear = c => c.length > 0 && c[0].all && fits(c[0]) && (c.length === 1 || c[0].score - c[1].score >= 2 || !c[1].all || (c[0].same && !c[1].same) || (Number(groupQty(c[0].it)) > 0 && c.slice(1).every(x => !x.all || Number(groupQty(x.it)) === 0)));
// close enough to be picked for you: every word fits, and it's the food you said (bananas aren't banana cookies)
const fits = c => !!c && (c.same || (c.all && !c.meant));
const near = (c, words) => fits(c) || (!!c?.all && words.length > 1); // worth offering first, but asked about

// ---------- dates ----------
const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const num = w => w in NUM ? NUM[w] : Number(w);
const DUR = new RegExp(`(?:(\\d+(?:\\.\\d+)?|${NUMRE})\\s+(?:of\\s+)?)?(day|week|month|year)s?\\b`);
const durDays = m => Math.round((m[1] ? num(m[1]) : 1) * { day: 1, week: 7, month: 30, year: 365 }[m[2]]);
const dateOf = s => {
  if (/\b(today|tonight)\b/.test(s)) return today();
  { const x = s.match(new RegExp(`\\bnext (${DOW.join('|')})\\b`)); if (x) { const now = new Date(today() + 'T12:00').getDay(), w = DOW.indexOf(x[1]); return addDays(today(), 7 - now + w); } }
  { const x = s.match(/\bin (\d+|a|two|three) (day|week)s?\b/); if (x) return addDays(today(), num(x[1]) * (x[2] === 'week' ? 7 : 1)); }
  { const x = s.match(/\bthe (\d{1,2})(?:st|nd|rd|th)\b/); if (x) { const t = today(), a = t.slice(0, 8) + x[1].padStart(2, '0'); return a >= t ? a : addDays(iso(new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)), Number(x[1]))), 0); } }
  let m = s.match(/(\d{1,2})\/(\d{1,2})/); const t = today(), y = Number(t.slice(0, 4)), mk = (mo, d) => { let x = iso(new Date(y, mo, d)); return x < t ? iso(new Date(y + 1, mo, d)) : x; };
  if (m) return mk(Number(m[1]) - 1, Number(m[2]));
  m = s.match(new RegExp(`\\b(${MON.map(x => x.slice(0, 3)).join('|')})[a-z]*\\.? (\\d{1,2})`)); if (m) return mk(MON.findIndex(x => x.startsWith(m[1])), Number(m[2]));
  m = s.match(new RegExp(`\\b(${DOW.join('|')})\\b`)); if (m) { const now = new Date(t + 'T12:00').getDay(), w = DOW.indexOf(m[1]); return addDays(t, ((w - now + 7) % 7) || 7); }
  if (/tomorrow/.test(s)) return addDays(t, 1);
  if (/next week/.test(s)) return addDays(t, 7);
  if (/next month/.test(s)) return addDays(t, 30);
  return null;
};
// the stretch of days a sentence talks about. past: "we didn't…" looks back
export function whenOf(s, past = false) {
  const t = today(), dow = new Date(t + 'T12:00').getDay();
  let m = s.match(/\b(?:until|till|til|through|before)\s+(.+)$/);
  if (m) { const d = dateOf(m[1]); if (d) return { from: t, to: /through/.test(m[0]) ? d : addDays(d, -1), text: m[0] }; if (/\b(i|we) (say|tell|start)|further notice/.test(m[1])) return { from: t, to: '', text: m[0] }; }
  if ((m = s.match(/\blast week\b/))) return { from: addDays(t, -dow - 7), to: addDays(t, -dow - 1), text: m[0] };
  if ((m = s.match(/\bnext week\b/))) return { from: addDays(t, 7 - dow), to: addDays(t, 13 - dow), text: m[0] };
  if ((m = s.match(/\b(?:this|that|all|the whole) (?:past )?week\b|\bfor the week\b/))) return past ? { from: addDays(t, -6), to: t, text: m[0] } : { from: t, to: addDays(t, 6), text: m[0] };
  if ((m = s.match(/\bthis month\b/))) return past ? { from: t.slice(0, 8) + '01', to: t, text: m[0] } : { from: t, to: addDays(t, 29), text: m[0] };
  if ((m = s.match(/\bthis weekend\b/))) return { from: dow === 0 ? t : addDays(t, 6 - dow), to: addDays(t, (7 - dow) % 7), text: m[0] };
  if ((m = s.match(/\byesterday\b/))) return { from: addDays(t, -1), to: addDays(t, -1), text: m[0] };
  if ((m = s.match(/\b(?:today|tonight)\b/))) return { from: t, to: t, text: m[0] };
  m = s.match(new RegExp(`\\b(?:for |in |over |during )?(?:the |these )?(?:(past|last|next|another|coming) )?${DUR.source}(?: or so)?`));
  if (m && (m[1] || m[2] || /\bfor\b/.test(m[0]))) { const n = durDays([0, m[2], m[3]]); return past || /past|last/.test(m[1] || '') ? { from: addDays(t, -n), to: addDays(t, -1), text: m[0] } : { from: t, to: addDays(t, n - 1), text: m[0] }; }
  return null;
}

// ---------- meal plans ----------
const WHEN = `(?:on |for |this |next |the )*(?:today|tonight|tomorrow(?: night)?|${DOW.join('|')}|(?:${MON.map(x => x.slice(0, 3)).join('|')})[a-z]* \\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}\\/\\d{1,2}|in (?:\\d+|a|two|three) (?:day|week)s?|the \\d{1,2}(?:st|nd|rd|th))(?:'s| night)?`;
const slotOf = s => { const m = s.match(/\b(breakfast|brunch|lunch|snack|dinner|supper|dessert)s?\b/); return m ? { brunch: 'Breakfast', supper: 'Dinner' }[m[1]] || m[1][0].toUpperCase() + m[1].slice(1) : ''; };
const unplan = s => s.replace(new RegExp(`\\b${WHEN}`, 'g'), ' ').replace(/\b(?:for|as|at|on)? ?(?:my |our |the )?(?:breakfast|brunch|lunch|snack|dinner|supper|dessert)\b/g, ' ').replace(/\b(?:to|on|for|from|in) (?:the |my |our )?(?:meal )?(?:plan|calendar|schedule|menu)\b/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:we'?re (?:having|making|cooking|eating)|we'?ll (?:have|make))\s+/, '').replace(/^(?:some|the|a|an|to have|having|to make)\s+/, '').replace(/^(?:something|anything|plan|meals?)$/, '').replace(/\s+(?:on|for|at|to)$/, '');
function spanOf(s) { // a stretch of days to plan
  const t = today(), dow = new Date(t + 'T12:00').getDay(); let m;
  if (/\bnext (?:two|2|couple(?: of)?) weeks\b|\b(?:two|2) weeks\b|fortnight/.test(s)) return { from: t, days: 14 };
  if (/\bnext week\b/.test(s)) return { from: addDays(t, 7 - dow), days: 7 };
  if (/\bweekend\b/.test(s)) return { from: dow === 0 ? t : addDays(t, 6 - dow), days: dow === 0 ? 1 : 2 };
  if (/\b(?:rest of the|this|the|our|a) week\b|\bweek\b/.test(s)) return { from: t, days: /rest of/.test(s) ? 7 - dow : 7 };
  if ((m = s.match(/\b(\d+|two|three|four|five|six|seven|ten) days\b/))) return { from: t, days: Math.min(21, num(m[1])) };
  return null;
}
function planTalk(s) {
  if (/^what (?:do|can) we have for (?:breakfast|lunch|dinner|supper)$/.test(s)) return { kind: 'recipes', foods: [], type: slotOf(s).toLowerCase() };
  const q = /^(what|when|which|do we|did we|show|any)/.test(s), date = new RegExp(`\\b${WHEN}`).test(s) ? dateOf(s) : null, slot = slotOf(s), span = spanOf(s); let m;
  if (/\b(shop|shopping|groceries|buy|get|need)\b.*\b(?:for )?(?:the |our |my )?(?:meal ?plan|planned meals|meals|plan)\b/.test(s) && !/^plan\b/.test(s)) return { kind: 'planshop', ...(span || { from: today(), days: 14 }) };
  if (/\b(?:what'?s|what is|what are|what do|show|anything|when)\b/.test(s) && (date || span || /\b(planned|meal plan|menu)\b/.test(s)) && /\b(plan|planned|menu|having|eating|cooking|making|dinners?|lunch(?:es)?|breakfasts?|supper|meals?|for)\b/.test(s) && !/\bwith\b|\b(buy|bad|expir|low|should|can)\b/.test(s)) return { kind: 'planq', from: date || span?.from || today(), days: date ? 1 : span?.days || 14, slot };
  if (q) return null;
  if (/^(?:plan|fill|make|auto ?plan|schedule|give me)\b/.test(s) && span && !date && /\b(meals?|dinners?|lunch(?:es)?|breakfasts?|week|days|plan)\b/.test(s)) return { kind: 'planweek', ...span, slot: slot || 'Dinner' };
  if (/^plan\b/.test(s) && /\b(meals?|dinners?)$/.test(s) && !date) return { kind: 'planweek', from: today(), days: 7, slot: slot || 'Dinner' };
  if ((m = s.match(new RegExp(`^(?:move|push|reschedule|switch|bump)\\s+(.+?)\\s+(?:to|until|till|back to|for)\\s+(${WHEN}.*)$`)))) { const to = dateOf(m[2]); if (to) return { kind: 'planmove', what: unplan(m[1]), fromDate: new RegExp(`\\b${WHEN}`).test(m[1]) ? dateOf(m[1]) : null, slot: slotOf(m[1]), date: to }; }
  if ((m = s.match(/^(?:swap|change|replace|pick something else for|something else for|different)\s+(.+)$/)) && date) { const x = m[1].match(/\b(?:with|for|to)\s+(.+)$/), w = x && unplan(x[1]); return { kind: 'planswap', date, slot, what: w && wordsOf(w).length ? w : '' }; }
  if ((m = s.match(/^(?:cancel|unplan|remove|delete|clear|take|scratch|skip)\s+(.+)$/)) && !/\blist\b/.test(s) && (date || /\b(plan|calendar|menu|schedule)\b/.test(s))) { if (/^skip/.test(s) && !slot) return null; return { kind: 'plandrop', date, slot, what: unplan(m[1].replace(/\b(?:off|from)\b.*$/, '')) }; }
  if (date && ((m = s.match(/^(?:plan|schedule|put|add|have|make|cook|pencil in|set)\s+(.+)$/)) || (m = s.match(/^(?:we'?re |we are |i'?m |we'?ll |we will |we can |we could |we should |we want to |i want to |we wanna |let'?s )?(?:be )?(?:having|have|eating|eat|making|make|cooking|cook|do|doing|going to have|going to make|gonna have|gonna make|do)\s+(.+)$/)) || (m = s.match(new RegExp(`^${WHEN}(?:'s)?(?: is| will be|,|:)?\\s+(.+)$`)))) && !/\blist\b|n't\b|\bnot\b/.test(s)) { const what = unplan(m[1]); if (wordsOf(what).length || recipeNamed(what)) return { kind: 'plan', date, slot: slot || 'Dinner', what }; if (/^(plan|schedule)/.test(s)) return { kind: 'planweek', from: date, days: 1, slot: slot || 'Dinner' }; }
  return null;
}
function cookTalk(s) {
  let m;
  if ((m = s.match(/^(?:find|get|look up|search|show)(?: me| us)?\s+(?:a |an |some )?(.+?)\s*(?:recipes?)?\s+(?:on|from|at|in)\s+(all ?recipes|budget ?bytes|simply ?recipes|food ?network|bbc(?: good ?food)?|serious ?eats|taste of home|king arthur|the web|the internet|online|google)(?:\.com)?$/)) || (m = s.match(/^(?:find|look up|search)(?: me| us)?\s+(?:for )?(?:a |an |some )?(.+?)\s+(?:recipes?\s*)?(online|on the web|on google)$/)) || (m = s.match(/^(?:search|open|go to)\s+(all ?recipes)(?:\.com)?(?: for (.+))?$/) ? [0, RegExp.$2, RegExp.$1] : null)) return { kind: 'findweb', what: (m[1] || '').replace(/\brecipes?\b/g, '').trim(), site: m[2].replace(/\s/g, '') };
  if (/^(?:keep cooking|continue cooking|resume cooking|back to cooking)$/.test(s)) return { kind: 'cook', what: '', resume: true };
  if (/^(?:let'?s |start |help me |time to )?(?:cook(?:ing)?|make|making)(?: (?:dinner|tonight'?s dinner|tonight|lunch|breakfast|supper|it))?$/.test(s)) return { kind: 'cook', what: '' };
  if ((m = s.match(/^(?:walk|talk|guide|take|lead)(?: me| us)? through (?:making |cooking |how to make )?(?:the |a )?(.+?)(?: recipe)?$/)) || (m = s.match(/^(?:let'?s |start |help me |i want to |we'?re ready to )?(?:cook|cooking|start making)\s+(?:the |a |some )?(.+?)(?: now| with me)?$/)) || (m = s.match(/^how (?:do|would|can) (?:i|we|you) (?:make|cook)\s+(?:the |a |some )?(.+)$/)) || (m = s.match(/^(?:teach|show)(?: me| us)? how to (?:make|cook)\s+(.+)$/))) return { kind: 'cook', what: m[1] };
  return null;
}

// ---------- sentences ----------
const lead = /^(?:(?:hey|hi|ok|okay|yo|um|so|well|and|oh)\b[ ,]*)*(?:tote\b[ ,!]*)?(?:(?:please|can you|could you|would you|will you|tell me|i want to|i'd like to|let'?s)\b\s*)*/;
// ---------- taking it back ----------
// People fix themselves mid-sentence: "8, no sorry, 9 eggs", "two milks no wait three", "bread, I mean rolls",
// "add chips, scratch that". The last thing said wins; whatever it replaced goes.
const NW = '(?:\\d+(?:\\.\\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|half)';
const CUE = "(?:no+|nope|nah|sorry|oops|wait|hold on|i mean|i meant|actually|make (?:it|that)|rather|correction|let me rephrase|or rather|er+|uh+|um+)";
const CUES = `(?:${CUE}(?:[\\s,.;:!-]+${CUE})*)`, SEP = '[\\s,.;:!-]+', NOTCUE = "(?!(?:no+|nope|nah|sorry|oops|wait|hold|i|actually|make|rather|correction|er+|uh+|um+)\\b)";
const STRONG = "(?:i mean|i meant|no sorry|sorry no|no wait|wait no|sorry|oops|actually|or rather|make (?:it|that)|correction|let me rephrase)";
export function selfFix(text) {
  let t = String(text || '').replace(/[’]/g, "'").replace(/\s+/g, ' ').trim(), was;
  let n = 0;
  do {
    was = t;
    // "8, no sorry, 9" → "9"
    t = t.replace(new RegExp(`\\b${NW}${SEP}${CUES}${SEP}(${NW})\\b`, 'i'), '$1');
    // "2 milks, no wait, 3" → "3 milks"
    t = t.replace(new RegExp(`\\b${NW}\\s+((?:${NOTCUE}[a-z'-]+\\s?){1,3}?)${SEP}${CUES}${SEP}(${NW})(?=\\s*(?:$|[,.;!?]|\\band\\b|\\bplease\\b))`, 'i'), '$2 $1');
    // "scratch that" / "never mind that": drop the bit before it
    t = t.replace(/(?:^|[,.;]\s*|\band\s+)[^,.;]*?[\s,]+(?:scratch that|never ?mind(?: that)?|forget that|cancel that)\b[\s,.;]*/i, m => /^[,.;]/.test(m) ? ', ' : ' ');
    // "bread, I mean rolls" → "rolls"; the thing replaced runs back to the last comma, "and", amount or verb
    t = t.replace(new RegExp(`((?:^|[,;]|\\band\\b|\\bthe\\b|\\bsome\\b|\\bneed\\b|\\bbought\\b|\\bused\\b|\\bgot\\b|\\badd\\b|\\bbuy\\b|\\bate\\b|\\bopened\\b|\\btossed\\b|${NW})\\s+)(?:(?!\\band\\b)${NOTCUE}[a-z'-]+\\s?){1,4}?${SEP}${STRONG}(?:${SEP}${STRONG})*${SEP}(?!(?:that|it|the|we|i|you)\\b)`, 'i'), '$1');
    t = t.replace(/\s+([,.;])/g, '$1').replace(/([,;])\s*([,;])/g, '$1').replace(/^[\s,;]+|[\s,;]+$/g, '').replace(/\s+/g, ' ');
  } while (t !== was && ++n < 6);
  return t;
}

const tidy = s => String(s).toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim().replace(lead, '').replace(/[.!]+$/, '').replace(/\bplease\b/g, '').trim();
const QSTART = /^(what|which|how|when|where|why|who|is there|are there|do we|do i|does|did we|have we|can (?:i|we)|could (?:i|we)|should (?:i|we)|any\b|anything|give me|show me|got any|suggest|recommend|find)/;

// "eggs and milk" is two things; "mac and cheese" is one
function things(rest) {
  const whole = wordsOf(rest);
  if (!whole.length) return [];
  const bits = rest.split(/\s*(?:,|\band\b|\bplus\b|&|\n)\s*/).map(x => x.trim()).filter(x => wordsOf(x).length);
  if (bits.length < 2) return [rest];
  const rk = rank(whole), food = matchFood(whole.join(' ')), fw = food ? new Set(toks(`${food.name} ${food.aliases.join(' ')}`)) : null;
  const joined = wordsOf(rest.replace(/,/g, ' '));
  if (!/,/.test(rest) && ((rk[0]?.all) || (fw && joined.every(w => fw.has(w))))) return [rest];
  // a piece left over from a name with "and" in it ("salt and vinegar chips, milk")
  const out = []; for (let i = 0; i < bits.length; i++) { const two = bits[i + 1] && `${bits[i]} and ${bits[i + 1]}`, fd = two && matchFood(two); if (two && rest.includes(two) && fd && [fd.name, ...fd.aliases].some(a => a.toLowerCase() === two.replace(/^(?:a|an|some|the|\d+) /, ''))) { out.push(two); i++; } else if (two && rest.includes(two) && rank(wordsOf(two))[0]?.all && !(rank(wordsOf(bits[i]))[0]?.all && rank(wordsOf(bits[i + 1]))[0]?.all)) { out.push(two); i++; } else out.push(bits[i]); }
  return out;
}
function amount(p) {
  let m = p.match(/\b(half|a quarter|quarter|a third|third)\b(?: of)?(?: (?:the|my|our|that|a|an))?/);
  const whole = p.match(/\b(\d+(?:\.\d+)?)\b(?!\s*%)/) || p.match(new RegExp(`\\b(${NUMRE})\\b(?! (?:of the|bit|little|few|lot))`));
  if (m && !/\d/.test(p)) return { frac: /half/.test(m[1]) ? 0.5 : /quarter/.test(m[1]) ? 0.25 : 1 / 3, said: true };
  if (!whole) return { qty: 1, said: false };
  const n = num(whole[1]), art = /^an?$/.test(whole[1]);
  return { qty: n, said: true, art };
}
const unitSaid = p => { const m = p.match(new RegExp(`\\b(${CONTAINERS})e?s?\\b`)); return m ? m[1] : ''; };

const strip = (p, re) => p.replace(re, ' ').replace(/\s+/g, ' ').trim();
const food = rest => { const words = wordsOf(rest), cands = rank(words); return { words, cands, pick: near(cands[0], words) ? spotFor(cands[0].it).id : null, sure: clear(cands) }; };
// a proper name for something that isn't in the house yet
const VERBS = new RegExp(Object.values(ACTIONS).map(a => a.re.source).join('|'), 'g');
const nameFrom = rest0 => { const rest = rest0.replace(/\b(?:(?:it|they|because|cause|since|that)\s+)+(?:was|were|is|went|got|had)?\s*(?:gone )?(?:bad|moldy|spoiled|expired|old).*$/, ' ').replace(VERBS, ' '), exact = matchFood(rest.replace(/\b(?:some|more|the|a|an|our)\b/g, ' ').trim()); if (exact && / and /.test(rest)) return exact.name; const w = wordsOf(rest.replace(/\b(?:to|in|on|into|from)\s+(?:the|my|our)\s+[\w ]+$/, '')), f = matchFood(w.join(' ')); if (f && toks(f.name).length >= w.length) return f.name; const raw = rest.toLowerCase().replace(/[^a-z0-9'& ]+/g, ' ').split(/\s+/).filter(x => x && !FILLER.has(stem(x)) && !/^\d/.test(x) && !(x in NUM) || x === '&').join(' ').trim(); return raw.replace(/\b\w/g, c => c.toUpperCase()).slice(0, 60); };

function stockStep(p, act, carried) {
  const a = amount(p), rest = strip(p, carried ? /$^/ : VERBS);
  const f = food(rest), it = state.items.find(x => x.id === f.pick), container = unitSaid(p);
  let qty = a.qty ?? 1, partial = false;
  if (a.frac && it) qty = Math.round((Number(it.qty) >= 1 ? Math.max(a.frac, Math.round(a.frac * (Number(it.qty) === 1 ? 1 : 1) * 100) / 100) : Number(it.qty) * a.frac) * 100) / 100;
  if (act === 'use' && it && !a.frac) {
    const bulk = !['ea', 'can', 'packet', 'cup', 'slice'].includes(it.unit);
    partial = MEASURE.test(p) ? it.unit !== 'cup' || !/cups?\b/.test(p) : bulk && (!a.said || a.art) && !container;
    if (container && it.unit && container !== it.unit && bulk && container.replace(/e?s$/, '') !== it.unit && ['sleeve', 'piece', 'stick', 'packet', 'slice', 'pouch'].includes(container)) partial = true; // a sleeve isn't the box
  }
  return { kind: 'stock', text: p, act, qty: qty || 1, frac: a.frac || 0, partial, cands: f.cands, pick: f.pick, sure: f.sure && !partial, words: f.words, name: nameFrom(rest), unit: container && container !== 'dozen' ? container.replace(/^loaves$/, 'loaf').replace(/^boxes$/, 'box') : '' };
}
const needStep = (p, rest) => { const a = amount(rest), f = food(rest); return { kind: 'need', text: p, name: nameFrom(rest), qty: a.qty || 1, unit: unitSaid(rest), item: f.cands[0]?.all && f.cands[0].same !== false ? spotFor(f.cands[0].it).id : null, words: f.words }; };

function question(t) {
  const ask = QSTART.test(t) || /\?$/.test(t), s = t.replace(/\?+$/, '').trim();
  let m;
  if ((m = s.match(/^(?:can|could|do|should) (?:i|we) (?:have (?:what|everything) (?:we|i) need (?:for|to make)|have enough (?:for|to make)|make|cook|bake)\s+(.+)/)) && !/\bwith\b/.test(m[1]) && !/^(something|anything|dinner|lunch|breakfast|a meal|dessert)/.test(m[1])) return { kind: 'canmake', what: m[1] };
  if ((m = s.match(/^what (?:do|would) (?:i|we) need (?:for|to make|to cook)\s+(.+)/))) return { kind: 'canmake', what: m[1] };
  if (/\b(recipes?|meal ideas?|(?:dinner|lunch|breakfast|dessert|snack|supper|meal|cooking) (?:ideas?|suggestions?)|(?:what|something|anything|ideas?)[\w' ]*\b(?:make|cook|bake|eat|have)\b(?! (?:left|we have))|what'?s for (?:dinner|lunch|breakfast|supper)|cook with|make with|do with)\b/.test(s) && !/\bhow (?:much|many)\b|do (?:we|i) have\b(?!.*\b(?:make|cook))|should (?:i|we) (?:buy|get)/.test(s) && (ask || /\b(?:recipes?|ideas?|suggestions?)$/.test(s) || /^(?:recipes?|dinner|lunch|breakfast|dessert|snack|supper|meal|something|ideas?|cook|make)/.test(s))) {
    const w = s.match(/\b(?:with|using|from|out of|for|that uses?)\s+(.+)$/), type = (s.match(/\b(breakfast|lunch|dinner|supper|dessert|snack|side|drink)\b/) || [])[1];
    let names = w && !/^(?:breakfast|lunch|dinner|supper|dessert|tonight)$/.test(w[1]) ? w[1].replace(/\b(?:what(?:ever)? (?:we|i)(?:'ve)? (?:have|got|suggest)|(?:the )?(?:stuff|things|food|ingredients) (?:we|i) have|dinner|lunch|breakfast|supper|dessert|tonight|today|tomorrow|snack)\b/g, ' ').trim().replace(/^(?:with|using|and|for)\s+/, '') : '';
    const pre = !names && s.match(/^(?:any |some |a |good |easy |find me |find |give me |show me |suggest |recommend )*([\w ]+?) recipes?$/); if (pre && !/^(any|some|good|easy|a|the|new|more|quick)?$/.test(pre[1])) names = pre[1].replace(/\b(?:dinner|lunch|breakfast|easy|quick|good|some|any)\b/g, '').trim();
    return { kind: 'recipes', foods: names ? things(names).filter(x => wordsOf(x).length) : [], type: type === 'supper' ? 'dinner' : type, expiring: /expir|going bad|use up|old/.test(s), quick: /\b(quick|fast|easy|short)\b/.test(s) };
  }
  if (ask && /\buse (?:it |them |things )?up\b/.test(s) && /\b(breakfast|lunch|dinner|supper|recipes?|cook|make)\b/.test(s)) return { kind: 'recipes', foods: [], expiring: true };
  if (ask && /\b(expir\w*|going bad|goes bad|go bad|spoil\w*|use (?:it |them )?(?:up|first|soon)|eat first|past (?:its|their|the) date)\b/.test(s)) return { kind: 'expiring' };
  if ((ask && /\b(should (?:i|we) (?:buy|get|pick up|restock)|(?:do|what) (?:i|we) need(?: to (?:buy|get))?$|(?:low|running low|running out|out of)(?: on)?(?: soon)?$|shopping (?:ideas|suggestions)|buy\b.*\b(?:store|week|list)|recommend\w*|suggest\w*)\b/.test(s)) || /^(recommend|suggest)/.test(s)) return { kind: 'recommend' };
  if (ask && /\bon hold|paused|skipping\b/.test(s)) return { kind: 'holds' };
  if ((m = s.match(/^(?:how (?:much|many)|do (?:we|i) (?:still )?have(?: any| some| enough)?|have (?:we|i) got(?: any)?|is there(?: any)?|are there(?: any)?|got any|any)\s+(.+?)(?:\s+(?:do (?:we|i) (?:still )?have|have (?:we|i) got|(?:is|are) (?:there|left)|left|in the house|did (?:we|i) use|have (?:we|i) used|on hand).*)?$/))) return { kind: /did (?:we|i) use|have (?:we|i) used/.test(s) ? 'usage' : 'have', what: m[1] };
  if ((m = s.match(/^where(?:'s| is| are|'re| did (?:we|i) put| do (?:we|i) keep)\s+(.+)/))) return { kind: 'where', what: m[1] };
  if ((m = s.match(/^(?:how (?:long|fast|quick(?:ly)?|often)|when)\s+(?:has|have|will|do|does|did|until|before|is|are)?\s*(?:we |i |the |our |my )*(?:usually |still )?(?:be(?:en)? |run(?:ning)? out of |go(?:ing)? through |use |using |had |have |keep |buy |finish )*(.+)/)) && ask) return { kind: 'usage', what: m[1].replace(/\b(been|last|lasts|lasted|run out|here|in the house|in our house|gone|usually|be|around|stay\w*|left)\b/g, ' ') };
  if (/\b(usage|time in the house|how fast (?:are )?(?:we|things))\b/.test(s)) { const w = wordsOf(s.replace(/\b(usage|show|our|time|house|how|fast|things|go\w*|through|of|for)\b/g, ' ')); return w.length ? { kind: 'usage', what: w.join(' ') } : { kind: 'usageall' }; }
  if ((m = s.match(/^(?:tell me about|what about|check)\s+(.+)/))) return { kind: 'usage', what: m[1] };
  return null;
}

function statement(p) {
  let m;
  if (/^(hi|hello|hey|yo|good (?:morning|afternoon|evening))$/.test(p) || !p) return { kind: 'hello' };
  if ((m = p.match(/^(?:tell|message|text|let|ask|remind) (everyone|everybody|the house|the family|\w+) (?:to |that |know (?:that )?)?(.+)$/)) && (/^(every|the )/.test(m[1]) || (state.members || []).some(x => x.name.toLowerCase() === m[1]))) return { kind: 'note', to: /^(every|the )/.test(m[1]) ? '' : m[1], msg: m[2].charAt(0).toUpperCase() + m[2].slice(1) };
  if (/^(thanks|thank you|thx|good job|nice|awesome|great)\b/.test(p)) return { kind: 'thanks' };
  if (/^(undo|take that back|never ?mind that|oops)\b/.test(p)) return { kind: 'undo' };
  // off the list
  if ((m = p.match(/^(?:take|remove|delete|scratch|cross|get)\s+(.+?)\s+(?:off|from|out of)\s+(?:of )?(?:the|my|our) (?:shopping |grocery )?list/)) || (m = p.match(/(?:don'?t|do not|no longer) need (?:to (?:buy|get) )?(?:any ?more |any |more )?(.+?)(?: any ?more)?$/)) && !/\b(until|for|this|week|month)\b/.test(p)) return { kind: 'unlist', what: m[1], text: p };
  // back to normal
  if ((m = p.match(/^(?:resume|unpause|un-pause)\s+(.+)/)) || (m = p.match(/\b(?:back (?:on|to)|start(?:ing|ed)?(?: (?:drinking|eating|using|having|buying))?|(?:drinking|eating|using|having|buying)|want)\s+(?:the |our |to (?:drink|eat|use|have) )?(.+?)\s+again\b/)) || (m = p.match(/\b(?:we'?re|i'?m|we are) back (?:on|to)\s+(.+)/))) return { kind: 'resume', text: p, ...food(m[1].replace(/\bagain\b/, '')) };
  // how long one lasts here
  if ((m = p.match(new RegExp(`^(?:a|an|one|the|each|our|1)?\\s*(.+?)\\s+(?:usually |normally |only |typically )*(?:lasts|(?:should|will|would) last|last(?= (?:us|me|about|around|for|another|until|\d))) (?:us |me )?(?:about |around |for |roughly )*(another |until .+|${DUR.source})`)))) {
    if (!/^another|^until/.test(m[2])) { const d = m[2].match(DUR); if (d) return { kind: 'pace', text: p, each: durDays(d), ...food(m[1]) }; }
    const w = whenOf(p.replace(/lasts?/, 'for')) || whenOf(p); if (w) return { kind: 'pause', text: p, when: w, why: 'Made it last longer', ...food(strip(m[1], /\b(make|should|will)\b/g)) };
  }
  const amt = `(?:(all(?: of)?|\\d+(?:\\.\\d+)?|${NUMRE})\\s+)`, per = `\\s+(?:every|in|per|a|an|each)\\s+(?:about )?(${DUR.source})`;
  if ((m = p.match(new RegExp(`(?:go|going|get|goes) through\\s+(?:about |around )?${amt}?(?:the |our )?(.+?)${per}`)) || p.match(new RegExp(`(?:we|i)(?: usually| normally)? (?:use|eat|drink)\\s+(?:about |around )?${amt}(?:the |our )?(.+?)${per}`)))) {
    const d = m[3].match(DUR), n = m[1] && !/^all/.test(m[1]) ? num(m[1]) : 1; if (d) return { kind: 'pace', text: p, each: Math.round(durDays(d) / n * 10) / 10, ...food(m[2]) };
  }
  // skipping it
  const strong = p.match(/(?:stop|don'?t|quit)\s+(?:telling|reminding|bugging|alerting|asking|notifying|suggesting|remind|tell|alert|bug|suggest)\s*(?:me|us)?\s*(?:to (?:buy|get)|about)?\s*(.+)/);
  if (strong) { const w = whenOf(strong[1]); return { kind: 'pause', text: p, when: w || { from: today(), to: '' }, guess: !w, why: 'No reminders', ...food(w?.text ? strong[1].replace(w.text, ' ') : strong[1]) }; }
  if ((m = p.match(/\b(?:have|got|still have) (?:plenty|enough|lots|tons)(?: of)?\s+(.+)/)) || (m = p.match(/\b(?:still )?(?:good|fine|set) on\s+(.+)/))) { const w = whenOf(m[1]); return { kind: 'pause', text: p, when: w || { from: today(), to: addDays(today(), 6) }, why: 'We have plenty', plenty: true, ...food(w?.text ? m[1].replace(w.text, ' ') : m[1]) }; }
  const skip = p.match(/^(?:we'?re |we are |i'?m |i am )?(?:gonna |going to )?(?:pause|pausing|skip|skipping|hold off on|holding off on|lay off|laying off|take a break from|taking a break from|cut out|cutting out|giving up|give up)\s+(?:on )?(?:the |our )?(.+)/)
    || p.match(/(?:\bnot|n't|\bnever|\bwithout|\bstopped|\bquit|\bstop)\s+(?:really |even |actually |been |be |going to |gonna |to )*(?:drink|drinking|drank|eat|eating|ate|use|using|used|having|make|making|brew|brewing|feed|feeding|want|buy|buying|touch|touched|touching|cook|cooking|have had|had)\s+(?:any |much |the |our |as much |a lot of )?(.+)/)
    || (/\b(week|month|days?|until|weekend)\b/.test(p) && (p.match(/\bno\s+(.+)/) || p.match(/(?:didn'?t|won'?t|not) (?:have|having)\s+(?:any |the )?(.+)/) || p.match(/(?:don'?t|do not|won'?t) need (?:any |more )?(.+)/)));
  if (skip) {
    const past = /\b(didn'?t|did not|haven'?t|have not|skipped|weren'?t|wasn'?t|never)\b/.test(p), w = whenOf(skip[1], past), open = /\b(stopped|quit|giving up|give up|cut out|cutting out|never)\b/.test(p);
    return { kind: 'pause', text: p, when: w || (open ? { from: today(), to: '' } : past ? { from: addDays(today(), -6), to: today() } : { from: today(), to: addDays(today(), 6) }), guess: !w, why: past ? 'Didn’t have it' : 'Skipping it', ...food(w?.text ? skip[1].replace(w.text, ' ') : skip[1]) };
  }
  // the list
  if ((m = p.match(/^(?:add|put|write|stick)\s+(.+?)\s+(?:to|on|onto)\s+(?:the|my|our) (?:shopping |grocery )?list/)) || (m = p.match(/\b(?:need|needs|gotta get|have to (?:get|buy)|running low on|run low on|getting low on|low on|want some|remind (?:me|us) to (?:get|buy)|could use)\s+(?:to (?:buy|get|pick up) )?(.+)/)) || (m = p.match(/^(?:buy|get|grab|order|pick up)\s+(.+)/))) return things(m[1]).map(x => needStep(p, x));
  if ((m = p.match(/^(?:i'?m |we'?re |we are |i am )?(?:making|cooking|baking|having) (.+)/)) && recipeNamed(m[1])) return { kind: 'canmake', what: m[1] };
  if (/^(?:we |i |just )*fed (?:the dog|clyde)/.test(p)) return { kind: 'clyde' };
  // cooked a whole recipe
  if ((m = p.match(/^(?:we |i |just )*(?:made|cooked|baked)\s+(.+)/))) { const r = recipeNamed(m[1]); if (r) return { kind: 'cooked', recipe: r, text: p }; }
  const act = Object.keys(ACTIONS).find(k => ACTIONS[k].re.test(p));
  if (!act) { const f = food(p); return f.pick && (amount(p).frac || /\d/.test(p) || unitSaid(p)) ? things(p).map(x => stockStep(x, 'use', true)) : null; }
  return things(strip(p, ACTIONS[act].re)).map((x, i) => stockStep(i === 0 && things(strip(p, ACTIONS[act].re)).length === 1 ? p : x, act, !(i === 0 && things(strip(p, ACTIONS[act].re)).length === 1)));
}

export function recipeNamed(text) {
  const w = wordsOf(text).filter(x => !['recipe', 'homemade'].includes(x)); if (!w.length) return null;
  let best = null, bs = 0;
  for (const r of allRecipes()) { const t = toks(r.title).filter(x => !FILLER.has(x)), hit = w.filter(x => t.includes(x)).length, s = hit / Math.max(w.length, 1) + hit / Math.max(t.length, 1); if (hit && s > bs) { bs = s; best = r; } }
  return bs >= 1.3 ? best : null;
}

const VERB = "plan|move|cancel|cook|used|use|ate|had|bought|got|finished|ran|threw|tossed|are out|took|opened|out of|drank|need|made|cooked|picked up|have plenty|have enough|still have|add|remove|running low|we're|we are|we|i|i'm|skip|pause|put|get|buy";
// Everything that was said, as steps to do or questions to answer
export function understand(text) {
  const t = tidy(selfFix(text)), bare = t.replace(/\?+$/, '');
  if (/^(?:tell|message|text|ask|remind|let) (?!me\b|us\b)/.test(bare)) { const n = statement(bare); if (n?.kind === 'note') return [n]; }
  const pl = planTalk(bare) || cookTalk(bare); if (pl) return [pl];
  const q = question(t);
  if (q) return [q];
  const parts = t.replace(/\?+$/, '').split(new RegExp(`[;\\n]|\\.(?!\\d)|\\band then\\b|\\bthen\\b|\\balso\\b|,\\s*(?:and |but )?(?=(?:${VERB})\\b)|\\b(?:and|but) (?=(?:we |i )?(?:${VERB})\\b)`)).map(s => s?.replace(/^[ ,]+|[ ,]+$/g, '')).filter(Boolean);
  const out = []; let carry = null;
  for (const p0 of parts) {
    const p = p0.replace(/^(?:and|but|so)\s+/, '');
    const r = planTalk(p) || cookTalk(p) || question(p) || statement(p);
    if (r) { const list = Array.isArray(r) ? r : [r]; out.push(...list); carry = list[0]; continue; }
    if (carry?.kind === 'stock') out.push(...things(p).map(x => stockStep(x, carry.act, true)));
    else if (carry?.kind === 'need') out.push(...things(p).map(x => needStep(p, x)));
    else out.push({ kind: 'unknown', text: p, ...food(p) });
  }
  return out;
}

// ---------- recipes ----------
// recipes for named foods and/or whatever's here, the ones you can mostly make first
export function recipeIdeas({ foods = [], type, expiring, quick } = {}, limit = 5) {
  const sets = foods.map(f => { const w = wordsOf(f), fd = matchFood(w.join(' ')), top = rank(w)[0]; const ids = new Set(); if (fd) standIns(fd.id).forEach(x => ids.add(x)); if (top?.all && top.it.foodId) ids.add(top.it.foodId); return { w, ids }; });
  const rows = [];
  for (const r of allRecipes()) {
    if (type && String(r.type).toLowerCase() !== type) continue;
    if (quick && Number(r.time) > 35) continue;
    const m = recipeMatch(r);
    const is = (s, x) => (x.food && (s.ids.has(x.food.id) || [...standIns(x.food.id)].some(i => s.ids.has(i)))) || s.w.every(w => toks(x.ing.name).includes(w));
    const named = sets.filter(s => m.rows.some(x => is(s, x))).length;
    if (sets.length && !named) continue;
    // what you named counts as on hand
    if (named) { m.missing = m.missing.filter(x => !sets.some(s => is(s, x))); m.have = m.total - m.missing.length; m.pct = m.total ? m.have / m.total : 1; }
    const exp = m.rows.filter(x => x.expiring && x.stock.some(i => itemStatus(i).key !== 'expired')).length;
    if (expiring && !exp) continue;
    rows.push({ r, m, named, exp, score: named * 5 + m.pct * 6 - m.missing.length * .5 + Math.min(2, exp) * (expiring ? 2 : .6) + (state.favorites.includes(r.id) ? .6 : 0) - (!type && !sets.length && ['Side', 'Drink'].includes(r.type) ? 1.5 : 0) });
  }
  return rows.sort((a, b) => b.score - a.score).slice(0, limit);
}
export const expiringItems = () => state.items.filter(i => Number(i.qty) > 0 && ['expired', 'today', 'soon'].includes(itemStatus(i).key)).sort((a, b) => itemStatus(a).days - itemStatus(b).days);
export const houseHas = words => { const c = rank(words).filter(x => x.all && Number(groupQty(x.it)) > 0); return c.map(x => x.it); };
export { isLead };
