// This week's store sales around Lewiston, whether or not the house has the thing. Read twice a day from the public flyer
// search at Flipp (the same flyers the stores hand out) and posted to the household's sales feed. Hannaford isn't in
// there and its site turns automated readers away, so people add Hannaford sales by hand in the app.
// `node tote-sales.mjs --dry` prints what it would send.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const house = () => JSON.parse(fs.readFileSync(path.join(HERE, 'house.json'), 'utf8'));
const URL_ = 'https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU', EVERY = 12 * 36e5;
const ZIP = () => String(house().zip || '04240');
const CHAINS = [[/^shaw/i, "Shaw's"], [/^walmart/i, 'Walmart'], [/^family dollar/i, 'Family Dollar'], [/^dollar general/i, 'Dollar General'], [/^dollar tree/i, 'Dollar Tree'], [/^save.?a.?lot/i, 'Save-A-Lot'], [/^hannaford/i, 'Hannaford']];
const ASK = ["Shaw's", 'Walmart', 'Family Dollar', 'Dollar General', 'Save A Lot', 'beef', 'roast', 'steak', 'pork', 'ham', 'chicken', 'turkey', 'bacon', 'sausage', 'shrimp', 'salmon', 'fruit', 'berries', 'apples', 'potatoes', 'salad', 'vegetables', 'milk', 'cheese', 'yogurt', 'eggs', 'butter', 'bread', 'cereal', 'pasta', 'soup', 'snacks', 'chips', 'cookies', 'candy', 'ice cream', 'pizza', 'frozen', 'coffee', 'soda', 'juice', 'water', 'baking', 'dog food', 'detergent', 'paper towels'];
// first match wins
const CATS = [
  ['pet', /\b(dog|cat|pet|puppy|kitten|purina|pedigree|milk-?bone|friskies|meow)\b/i],
  ['home', /\b(detergent|paper towels?|bath tissue|toilet|tissues?|dish soap|cleaner|bleach|trash bags?|foil|wipes|napkins|tide|gain|downy|clorox|lysol|dawn|bounty|charmin|batter(y|ies))\b/i],
  ['frozen', /\b(frozen|ice cream|pizza|popsicles?|novelties|entrees?|hot pockets|waffles|sherbet|gelato)\b/i],
  ['drinks', /\b(soda|cola|coke|pepsi|juice|coffee|k-?cups?|tea|water|seltzer|energy|gatorade|drinks?|beer|wine|prosecco|lemonade|creamer)\b/i],
  ['snacks', /\b(chips?|cookies?|crackers?|candy|chocolates?|snacks?|popcorn|pretzels?|nuts|granola|bars?|bites|doritos|lay'?s|m&m'?s|hershey'?s|reese'?s|nerds|goldfish|peanuts|almonds|cashews|ghirardelli|snak-?saks|kisses)\b/i],
  ['pantry', /\b(soup|broth|stock|stuffing|gravy|pasta|sauce|rice|beans|cereal|oats|oatmeal|flour|sugar|baking|mix|oil|canned|peanut butter|jelly|dressing|mayo|ketchup|seasoning|spices?|pumpkin|syrup)\b/i],
  ['dairy', /\b(milk|cheese|yogurts?|eggs?|butter|margarine|cheddar|mozzarella|cream|sour cream|cottage)\b/i],
  ['meat', /\b(beef|steaks?|roasts?|ribs?|pork|ham|chicken|turkey|bacon|sausages?|lamb|veal|brisket|loin|hot dogs?|franks|meatballs?|shrimp|salmon|fish|haddock|cod|lobster|crab|scallops?|seafood|tilapia|clams?)\b/i],
  ['produce', /\b(apples?|oranges?|clementines?|bananas?|grapes?|\w*berr(y|ies)|melons?|pineapples?|mangoe?s?|pears?|avocados?|potato(es)?|onions?|carrots?|lettuce|salads?|broccoli|squash|peppers?|tomato(es)?|celery|mushrooms?|cabbage|corn|beans|asparagus|lemons?|limes?|fruit|grapefruit|guacamole|hummus|hommus|vegetables?)\b/i],
  ['bakery', /\b(bread|rolls?|bagels?|buns?|muffins?|cakes?|pies?|donuts?|croissants?|bakery|biscuits|tortillas?)\b/i],
];
const str = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
const num = v => v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v) * 100) / 100 : null;
const dayOf = v => { const t = Date.parse(v); return Number.isFinite(t) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t) : null; };
// the plain flyer picture (the search's own links are signed and stop working)
function picture(u) {
  try { let raw = String(u || '').replace(/^http:/, 'https:'); if (!/^https:\/\/f\.wishabi\.net\//.test(raw)) raw = Buffer.from(new URL(raw).pathname.split('/').pop(), 'base64').toString('utf8').replace(/^http:/, 'https:'); raw = raw.replace('/extra_large.jpg', '/large.jpg'); return /^https:\/\/f\.wishabi\.net\/[\w./-]+$/.test(raw) ? raw : ''; } catch { return ''; }
}
export function cleanSale(x) {
  const store = CHAINS.find(([re]) => re.test(String(x.merchant_name || '')))?.[1], name = str(x.name, 160);
  if (!store || !name || !/^\d+$/.test(String(x.flyer_item_id || x.id))) return null;
  const cat = CATS.find(([, re]) => re.test(name))?.[0] || 'other', food = /food/i.test(x._L1 || '');
  if (!food && cat !== 'pet' && cat !== 'home') return null;             // toys and TVs aren't for a kitchen app
  if (!food && !/animals|home|health/i.test(x._L1 || '')) return null;
  const price = num(x.current_price), was = num(x.original_price), pre = str(x.pre_price_text, 40), post = str(x.post_price_text, 60), story = str(x.sale_story, 80);
  // "2/ 5" is two for $5; "INSTANTLY SAVE 2" is money off, not a price
  const cash = n => '$' + n.toFixed(2), off = /\bsave\b/i.test(pre), n = Math.max(1, Math.min(20, Number(pre.match(/(\d+)\s*(?:\/|for\b)/i)?.[1]) || 1));
  const after = post.replace(/\*|†/g, '').replace(/^-\$.*$/, '').trim(), unit = after.match(/^(lb|ea)\b\.?/i)?.[1].toLowerCase() || '';
  const label = price == null ? story : off ? `Save ${cash(price)}` : `${/starting/i.test(pre) ? 'From ' : ''}${n > 1 ? `${n} for ` : ''}${cash(price)}${unit ? (unit === 'lb' ? '/lb' : ' each') : ''}`;
  const terms = [/for u/i.test(pre) ? 'for U members' : '', unit ? after.replace(/^(lb|ea)\b\.?/i, '').trim() : after, price != null && !/^(sale|save)$/i.test(story) ? story : ''].filter(Boolean).map(t => /[a-z]/.test(t) ? t : t.charAt(0) + t.slice(1).toLowerCase()).join(' · ').slice(0, 160);
  if (!label) return null;                                                // a picture with no offer on it
  return { id: 'fl-' + (x.flyer_item_id || x.id), store, item: name, cat, label, terms, price: off ? null : price, n, unit, off: off ? price : null, was: was && price && !off && n === 1 && was > price ? was : null, start: dayOf(x.valid_from), end: dayOf(x.valid_to), img: picture(x.clean_image_url || x.clipping_image_url) };
}
async function ask(q) {
  const r = await fetch(`https://backflipp.wishabi.com/flipp/items/search?locale=en-us&postal_code=${encodeURIComponent(ZIP())}&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'household-kitchen-app' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`flyers HTTP ${r.status}`);
  return (await r.json()).items || [];
}
export async function readSales() {
  const all = new Map(); let bad = 0;
  for (const q of ASK) {
    try { for (const x of await ask(q)) { const s = cleanSale(x); if (s) all.set(s.id, s); } }
    catch (e) { if (++bad >= 4) throw e; }                                // they're down or don't want us: stop asking
    await new Promise(r => setTimeout(r, 700));
  }
  const today = dayOf(new Date().toISOString()), seen = new Set();
  return [...all.values()].filter(s => !s.end || s.end >= today).sort((a, b) => a.store.localeCompare(b.store) || a.item.localeCompare(b.item))
    .filter(s => { const k = `${s.store}|${s.item}|${s.label}|${s.end}`.toLowerCase(); return !seen.has(k) && seen.add(k); }).slice(0, 1200);
}
let running = null;
export const refreshSales = code => running ||= (async () => {
  const sales = await readSales();
  if (!sales.length) throw new Error('no sales came back; keeping the last ones');
  const r = await fetch(URL_ + 'shelfstock_sales_put', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code, p_sales: sales }), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`sales_put HTTP ${r.status} ${await r.text()}`);
  return { sales: await r.json() };
})().finally(() => { running = null; });
export function salesEvery(code, log = console.log) {
  const go = async () => { try { log(new Date().toISOString(), 'sales', JSON.stringify(await refreshSales(code))); } catch (e) { log(new Date().toISOString(), 'sales failed:', e.message); } };
  setTimeout(go, 40000); setInterval(go, EVERY).unref?.();
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--dry')) { const s = await readSales(); fs.writeFileSync(process.argv[process.argv.indexOf('--dry') + 1] || 'sales.json', JSON.stringify(s)); console.log(s.length, 'sales'); }
  else console.log(await refreshSales(house().code));
}
