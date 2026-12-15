// What kind of thing a sale is, from its words. Shared by the flyer reader and the Hannaford one.
// first match wins
const CATS = [
  ['home', /\b(deodorant|antiperspirant|shampoo|conditioner|hair|body (wash|spray|cream)|lotions?|toothpaste|toothbrush|mouthwash|floss|bar soap|hand wash|dish liquid|diapers?|tampons?|pads|laundry|dryer|sheets|litter|old spice|gold bond|olay|crest|oral-b|colgate|kitchen bags|plates|cups and lids|wrapping paper)\b/i],
  ['pet', /\b(dog|cat|pet|puppy|kitten|purina|pedigree|milk-?bone|friskies|meow)\b/i],
  ['home', /\b(detergent|paper towels?|bath tissue|toilet|tissues?|dish soap|cleaner|bleach|trash bags?|foil|wipes|napkins|tide|gain|downy|clorox|lysol|dawn|bounty|charmin|batter(y|ies))\b/i],
  ['frozen', /\b(frozen|ice cream|pizza|popsicles?|novelties|entrees?|hot pockets|waffles|sherbet|gelato)\b/i],
  ['drinks', /\b(soda|cola|coke|pepsi|juice|coffee|k-?cups?|tea|water|seltzer|energy|gatorade|drinks?|beer|wine|prosecco|lemonade|creamer)\b/i],
  ['snacks', /\b(chips?|cookies?|crackers?|candy|chocolates?|snacks?|popcorn|pretzels?|nuts|granola|bars?|bites|doritos|lay'?s|m&m'?s|hershey'?s|reese'?s|nerds|goldfish|peanuts|almonds|cashews|ghirardelli|snak-?saks|kisses)\b/i],
  ['pantry', /\b(soup|broth|stock|stuffing|gravy|pasta|sauce|rice|beans|cereal|oats|oatmeal|flour|sugar|baking|mix|oil|canned|peanut butter|jelly|dressing|mayo|ketchup|seasoning|spices?|pumpkin|syrup)\b/i],
  ['dairy', /\b(milk|cheese|yogurts?|eggs?|butter|margarine|cheddar|mozzarella|cream|sour cream|cottage)\b/i],
  ['meat', /\b(beef|steaks?|roasts?|ribs?|pork|ham|chicken|turkey|bacon|sausages?|lamb|veal|brisket|loin|hot dogs?|franks|meatballs?|shrimp|salmon|fish|sole|catfish|pancetta|salami|ribeye|haddock|cod|lobster|crab|scallops?|seafood|tilapia|clams?)\b/i],
  ['produce', /\b(apples?|oranges?|clementines?|bananas?|grapes?|\w*berr(y|ies)|melons?|pineapples?|mangoe?s?|pears?|avocados?|potato(es)?|onions?|carrots?|lettuce|salads?|broccoli|squash|peppers?|tomato(es)?|celery|mushrooms?|cabbage|corn|beans|asparagus|lemons?|limes?|fruit|grapefruit|guacamole|mandarins?|cucumbers?|eggplant|pomegranates?|sprouts|rosemary|hummus|hommus|vegetables?)\b/i],
  ['bakery', /\b(bread|rolls?|bagels?|buns?|muffins?|cakes?|pies?|donuts?|croissants?|bakery|biscuits|tortillas?)\b/i],
];
export const catOf = t => CATS.find(([, re]) => re.test(t))?.[0] || 'other';
export const dayOf = v => { const t = Date.parse(v); return Number.isFinite(t) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t) : null; };
