// Food catalog. Shelf lives are approximate storage times adapted from the USDA FoodKeeper
// guidance (days; 0 = not recommended / not applicable for that storage).
// Row: [name, emoji, category, home zone, fridge days, freezer days, pantry days, default unit, aliases]

import { GROCERY_ROWS } from './groceries.js';

export const CATEGORIES = [
  { id: 'produce', name: 'Produce', emoji: '🥬', color: '#6f9a4a' },
  { id: 'dairy', name: 'Dairy & Eggs', emoji: '🥛', color: '#d9c58f' },
  { id: 'meat', name: 'Meat & Seafood', emoji: '🥩', color: '#b4523f' },
  { id: 'bakery', name: 'Bakery', emoji: '🥖', color: '#c7924d' },
  { id: 'grains', name: 'Grains & Pasta', emoji: '🍝', color: '#d6a95c' },
  { id: 'canned', name: 'Canned & Jarred', emoji: '🥫', color: '#a0523b' },
  { id: 'baking', name: 'Baking', emoji: '🧁', color: '#e2b8a0' },
  { id: 'spices', name: 'Spices & Herbs', emoji: '🌿', color: '#8a7a3a' },
  { id: 'condiments', name: 'Condiments & Sauces', emoji: '🍯', color: '#c98a2e' },
  { id: 'snacks', name: 'Snacks', emoji: '🍿', color: '#e0a64a' },
  { id: 'beverages', name: 'Beverages', emoji: '🧃', color: '#5b8fa8' },
  { id: 'frozen', name: 'Frozen', emoji: '🧊', color: '#7fb0c9' },
  { id: 'deli', name: 'Deli & Prepared', emoji: '🥪', color: '#b07a52' },
  { id: 'leftovers', name: 'Leftovers', emoji: '🍱', color: '#9c6b8e' },
  { id: 'kitchenware', name: 'Cookware, Dishes & Holiday', emoji: '🍳', color: '#7a5a3a' },
  { id: 'household', name: 'Household', emoji: '🧻', color: '#8b8b8b' },
  { id: 'pet', name: 'Pet (Clyde)', emoji: '🐾', color: '#a0703e' },
  { id: 'bath', name: 'Bath & Toiletries', emoji: '🧴', color: '#6fa8b8' },
  { id: 'medicine', name: 'Medicine & First Aid', emoji: '💊', color: '#c0605a' },
  { id: 'linens', name: 'Towels & Linens', emoji: '🧺', color: '#b48fb0' },
  { id: 'tools', name: 'Tools & Hardware', emoji: '🧰', color: '#5f6b73' },
  { id: 'auto', name: 'Automotive', emoji: '🚗', color: '#7b5a4a' },
  { id: 'outdoor', name: 'Camping & Fishing', emoji: '🏕️', color: '#5f7d4a' },
  { id: 'sports', name: 'Bikes, Skis & Winter', emoji: '🚲', color: '#4f7aa0' },
  { id: 'storage', name: 'Stored Things', emoji: '📦', color: '#a08060' },
];

// Things that never expire and don't get "used up": counted, moved and removed (pans, tools, tents…)
export const GEAR_CATS = new Set(['kitchenware', 'tools', 'outdoor', 'sports', 'linens', 'storage']);
// Things that get used up but have no date (foil, detergent, motor oil…)
export const SUPPLY_CATS = new Set(['household', 'auto']);
// Not food: kept out of recipes and the "things in your kitchen" food counts
export const NONFOOD_CATS = new Set([...GEAR_CATS, ...SUPPLY_CATS, 'bath', 'medicine', 'pet']);

const F = 'fridge', Z = 'freezer', P = 'pantry', C = 'cabinet';

const ROWS = [
  // Produce
  ['Apples', '🍎', 'produce', F, 42, 240, 21, 'ea', 'apple,gala,fuji,honeycrisp,granny smith'],
  ['Bananas', '🍌', 'produce', P, 5, 90, 5, 'ea', 'banana'],
  ['Oranges', '🍊', 'produce', F, 28, 0, 10, 'ea', 'orange,navel'],
  ['Lemons', '🍋', 'produce', F, 28, 120, 7, 'ea', 'lemon'],
  ['Limes', '🍋‍🟩', 'produce', F, 28, 120, 7, 'ea', 'lime'],
  ['Strawberries', '🍓', 'produce', F, 5, 240, 1, 'lb', 'strawberry'],
  ['Blueberries', '🫐', 'produce', F, 10, 240, 1, 'pint', 'blueberry'],
  ['Grapes', '🍇', 'produce', F, 10, 90, 2, 'lb', 'grape'],
  ['Avocados', '🥑', 'produce', P, 5, 120, 4, 'ea', 'avocado'],
  ['Tomatoes', '🍅', 'produce', P, 7, 60, 5, 'ea', 'tomato,roma,cherry tomatoes'],
  ['Potatoes', '🥔', 'produce', P, 0, 300, 30, 'lb', 'potato,russet,yukon'],
  ['Sweet Potatoes', '🍠', 'produce', P, 0, 300, 21, 'lb', 'sweet potato,yam'],
  ['Onions', '🧅', 'produce', P, 60, 240, 30, 'ea', 'onion,yellow onion,red onion,white onion'],
  ['Garlic', '🧄', 'produce', P, 14, 300, 90, 'head', 'garlic cloves,clove garlic'],
  ['Carrots', '🥕', 'produce', F, 21, 300, 0, 'lb', 'carrot,baby carrots'],
  ['Celery', '🥬', 'produce', F, 14, 300, 0, 'bunch', 'celery stalks'],
  ['Lettuce', '🥬', 'produce', F, 7, 0, 0, 'head', 'romaine,iceberg,salad greens,mixed greens'],
  ['Spinach', '🥬', 'produce', F, 5, 300, 0, 'bag', 'baby spinach'],
  ['Broccoli', '🥦', 'produce', F, 5, 300, 0, 'head', 'broccoli florets'],
  ['Cauliflower', '🥦', 'produce', F, 7, 300, 0, 'head', ''],
  ['Bell Peppers', '🫑', 'produce', F, 10, 240, 0, 'ea', 'bell pepper,red pepper,green pepper'],
  ['Jalapeños', '🌶️', 'produce', F, 10, 240, 0, 'ea', 'jalapeno,chili pepper'],
  ['Cucumbers', '🥒', 'produce', F, 7, 0, 0, 'ea', 'cucumber'],
  ['Zucchini', '🥒', 'produce', F, 7, 240, 0, 'ea', 'squash,yellow squash'],
  ['Mushrooms', '🍄', 'produce', F, 7, 240, 0, 'oz', 'mushroom,cremini,button mushrooms'],
  ['Corn', '🌽', 'produce', F, 3, 240, 0, 'ear', 'corn on the cob,sweet corn'],
  ['Green Onions', '🧅', 'produce', F, 7, 0, 0, 'bunch', 'scallions,green onion'],
  ['Cilantro', '🌿', 'produce', F, 7, 0, 0, 'bunch', 'coriander leaves'],
  ['Parsley', '🌿', 'produce', F, 10, 0, 0, 'bunch', 'fresh parsley'],
  ['Basil', '🌿', 'produce', P, 5, 0, 5, 'bunch', 'fresh basil'],
  ['Ginger', '🫚', 'produce', F, 21, 180, 7, 'oz', 'ginger root,fresh ginger'],
  ['Cranberries', '🍒', 'produce', F, 28, 365, 0, 'bag', 'fresh cranberries'],
  ['Pumpkin', '🎃', 'produce', P, 0, 0, 60, 'ea', 'pie pumpkin'],
  ['Watermelon', '🍉', 'produce', P, 5, 0, 10, 'ea', ''],
  ['Pineapple', '🍍', 'produce', P, 5, 180, 2, 'ea', ''],
  // Dairy & eggs
  ['Milk', '🥛', 'dairy', F, 7, 90, 0, 'gal', 'whole milk,2% milk,skim milk'],
  ['Eggs', '🥚', 'dairy', F, 35, 0, 0, 'dozen', 'egg,large eggs'],
  ['Butter', '🧈', 'dairy', F, 60, 270, 0, 'lb', 'unsalted butter,salted butter'],
  ['Cheddar Cheese', '🧀', 'dairy', F, 42, 180, 0, 'oz', 'cheddar,shredded cheddar,cheese'],
  ['Mozzarella', '🧀', 'dairy', F, 21, 180, 0, 'oz', 'mozzarella cheese,shredded mozzarella'],
  ['Parmesan', '🧀', 'dairy', F, 120, 240, 0, 'oz', 'parmigiano,parmesan cheese,grated parmesan'],
  ['Cream Cheese', '🧀', 'dairy', F, 14, 60, 0, 'oz', 'philadelphia'],
  ['Sour Cream', '🥣', 'dairy', F, 14, 0, 0, 'oz', ''],
  ['Greek Yogurt', '🥣', 'dairy', F, 14, 60, 0, 'oz', 'yogurt,plain yogurt'],
  ['Heavy Cream', '🥛', 'dairy', F, 21, 90, 0, 'pint', 'whipping cream,heavy whipping cream'],
  ['Half and Half', '🥛', 'dairy', F, 10, 90, 0, 'pint', 'creamer'],
  ['Buttermilk', '🥛', 'dairy', F, 14, 90, 0, 'qt', ''],
  ['Cottage Cheese', '🥣', 'dairy', F, 7, 0, 0, 'oz', ''],
  ['Feta', '🧀', 'dairy', F, 30, 90, 0, 'oz', 'feta cheese'],
  // Meat & seafood
  ['Chicken Breast', '🍗', 'meat', F, 2, 270, 0, 'lb', 'chicken breasts,boneless chicken,chicken'],
  ['Chicken Thighs', '🍗', 'meat', F, 2, 270, 0, 'lb', 'chicken thigh'],
  ['Whole Turkey', '🦃', 'meat', Z, 2, 365, 0, 'lb', 'turkey'],
  ['Stew Meat', '🥩', 'meat', F, 2, 120, 0, 'lb', 'beef stew meat,stew beef,beef chunks,chuck roast,beef cubes'],
  ['Ground Beef', '🥩', 'meat', F, 2, 120, 0, 'lb', 'hamburger,minced beef,beef mince'],
  ['Steak', '🥩', 'meat', F, 4, 270, 0, 'lb', 'ribeye,sirloin,new york strip'],
  ['Pork Chops', '🥩', 'meat', F, 4, 180, 0, 'lb', 'pork chop'],
  ['Pork Shoulder', '🥩', 'meat', F, 4, 180, 0, 'lb', 'pork butt'],
  ['Ham', '🍖', 'meat', F, 7, 60, 0, 'lb', 'spiral ham,holiday ham'],
  ['Bacon', '🥓', 'meat', F, 7, 30, 0, 'lb', ''],
  ['Sausage', '🌭', 'meat', F, 2, 60, 0, 'lb', 'italian sausage,breakfast sausage'],
  ['Hot Dogs', '🌭', 'meat', F, 14, 60, 0, 'pack', 'franks'],
  ['Salmon', '🐟', 'meat', F, 2, 90, 0, 'lb', 'salmon fillet'],
  ['Shrimp', '🦐', 'meat', Z, 2, 180, 0, 'lb', 'prawns'],
  ['Ground Turkey', '🥩', 'meat', F, 2, 120, 0, 'lb', ''],
  // Deli
  ['Sliced Turkey', '🥪', 'deli', F, 5, 60, 0, 'lb', 'deli turkey,lunch meat'],
  ['Sliced Ham', '🥪', 'deli', F, 5, 60, 0, 'lb', 'deli ham'],
  ['Pepperoni', '🍕', 'deli', F, 21, 60, 0, 'oz', ''],
  ['Hummus', '🥣', 'deli', F, 7, 120, 0, 'oz', ''],
  ['Salsa', '🍅', 'deli', F, 14, 60, 0, 'jar', 'pico de gallo'],
  ['Tortillas', '🫓', 'bakery', P, 21, 180, 7, 'pack', 'flour tortillas,corn tortillas,tortilla'],
  // Bakery
  ['Bread', '🍞', 'bakery', P, 10, 90, 5, 'loaf', 'sandwich bread,white bread,wheat bread,sliced bread'],
  ['Bagels', '🥯', 'bakery', P, 7, 90, 5, 'pack', 'bagel'],
  ['Hamburger Buns', '🍔', 'bakery', P, 7, 90, 5, 'pack', 'buns,hot dog buns'],
  ['Dinner Rolls', '🥐', 'bakery', P, 7, 90, 4, 'pack', 'rolls'],
  ['Pie Crust', '🥧', 'bakery', F, 14, 60, 0, 'ea', 'pastry crust,refrigerated pie crust'],
  // Grains & pasta
  ['Spaghetti', '🍝', 'grains', C, 0, 0, 730, 'lb', 'pasta,linguine,noodles'],
  ['Penne', '🍝', 'grains', C, 0, 0, 730, 'lb', 'rigatoni,ziti,short pasta'],
  ['Elbow Macaroni', '🍝', 'grains', C, 0, 0, 730, 'lb', 'macaroni'],
  ['Lasagna Noodles', '🍝', 'grains', C, 0, 0, 730, 'box', 'lasagna sheets'],
  ['Egg Noodles', '🍜', 'grains', C, 0, 0, 730, 'bag', ''],
  ['White Rice', '🍚', 'grains', C, 0, 0, 1460, 'lb', 'rice,long grain rice,jasmine rice,basmati'],
  ['Brown Rice', '🍚', 'grains', C, 0, 0, 180, 'lb', ''],
  ['Rolled Oats', '🥣', 'grains', C, 0, 0, 365, 'canister', 'oats,oatmeal,old fashioned oats'],
  ['Quinoa', '🌾', 'grains', C, 0, 0, 730, 'lb', ''],
  ['Breadcrumbs', '🍞', 'grains', C, 0, 0, 180, 'canister', 'panko,bread crumbs'],
  ['Cereal', '🥣', 'grains', C, 0, 0, 180, 'box', 'cheerios,corn flakes'],
  ['Ramen', '🍜', 'grains', C, 0, 0, 365, 'pack', 'instant noodles,ramen noodles,instant ramen,top ramen,cup noodles,cup of noodles,maruchan,ramen noodle soup'],
  ['Stuffing Mix', '🍞', 'grains', C, 0, 0, 180, 'box', 'stuffing,stove top'],
  ['Crackers', '🧇', 'snacks', C, 0, 0, 180, 'box', 'saltines,ritz'],
  // Canned & jarred
  ['Diced Tomatoes', '🥫', 'canned', C, 7, 60, 545, 'can', 'canned tomatoes,crushed tomatoes'],
  ['Tomato Sauce', '🥫', 'canned', C, 7, 60, 545, 'can', ''],
  ['Tomato Paste', '🥫', 'canned', C, 7, 90, 545, 'can', ''],
  ['Marinara Sauce', '🫙', 'canned', C, 10, 90, 365, 'jar', 'pasta sauce,spaghetti sauce'],
  ['Black Beans', '🥫', 'canned', C, 4, 60, 730, 'can', 'beans'],
  ['Kidney Beans', '🥫', 'canned', C, 4, 60, 730, 'can', 'red beans'],
  ['Chickpeas', '🥫', 'canned', C, 4, 60, 730, 'can', 'garbanzo beans'],
  ['Chicken Broth', '🥫', 'canned', C, 5, 90, 365, 'carton', 'chicken stock,broth,stock'],
  ['Beef Broth', '🥫', 'canned', C, 5, 90, 365, 'carton', 'beef stock'],
  ['Cream of Mushroom Soup', '🥫', 'canned', C, 4, 60, 545, 'can', 'condensed soup'],
  ['Tuna', '🐟', 'canned', C, 4, 60, 1095, 'can', 'canned tuna'],
  ['Corn (canned)', '🥫', 'canned', C, 4, 60, 730, 'can', 'canned corn,whole kernel corn'],
  ['Green Beans (canned)', '🥫', 'canned', C, 4, 60, 730, 'can', 'green beans'],
  ['Pumpkin Purée', '🥫', 'canned', C, 7, 90, 545, 'can', 'canned pumpkin,pumpkin puree'],
  ['Cranberry Sauce', '🥫', 'canned', C, 10, 60, 545, 'can', ''],
  ['Crispy Fried Onions', '🧅', 'canned', C, 0, 0, 180, 'can', 'fried onions,french fried onions'],
  ['Coconut Milk', '🥥', 'canned', C, 7, 60, 545, 'can', ''],
  ['Peanut Butter', '🥜', 'canned', C, 180, 0, 180, 'jar', ''],
  ['Jam', '🍓', 'canned', C, 180, 0, 365, 'jar', 'jelly,preserves'],
  ['Pickles', '🥒', 'canned', F, 90, 0, 365, 'jar', 'dill pickles'],
  ['Evaporated Milk', '🥫', 'canned', C, 5, 0, 365, 'can', ''],
  ['Sweetened Condensed Milk', '🥫', 'canned', C, 7, 0, 365, 'can', 'condensed milk'],
  // Baking
  ['All-Purpose Flour', '🌾', 'baking', C, 0, 730, 365, 'lb', 'flour,ap flour'],
  ['Granulated Sugar', '🍬', 'baking', C, 0, 0, 730, 'lb', 'sugar,white sugar'],
  ['Brown Sugar', '🍬', 'baking', C, 0, 0, 730, 'lb', 'light brown sugar,dark brown sugar'],
  ['Powdered Sugar', '🍬', 'baking', C, 0, 0, 730, 'lb', 'confectioners sugar,icing sugar'],
  ['Baking Soda', '🧂', 'baking', C, 0, 0, 545, 'box', 'bicarbonate of soda'],
  ['Baking Powder', '🧂', 'baking', C, 0, 0, 270, 'can', ''],
  ['Vanilla Extract', '🫙', 'baking', C, 0, 0, 1460, 'bottle', 'vanilla'],
  ['Chocolate Chips', '🍫', 'baking', C, 0, 365, 365, 'bag', 'semi-sweet chocolate chips'],
  ['Cocoa Powder', '🍫', 'baking', C, 0, 0, 730, 'can', 'cocoa,unsweetened cocoa'],
  ['Yeast', '🧫', 'baking', F, 120, 180, 120, 'packet', 'active dry yeast,instant yeast'],
  ['Cornstarch', '🧂', 'baking', C, 0, 0, 1095, 'box', 'corn starch'],
  ['Honey', '🍯', 'baking', C, 0, 0, 3650, 'bottle', ''],
  ['Maple Syrup', '🍁', 'baking', F, 365, 0, 365, 'bottle', 'syrup,pancake syrup'],
  ['Pecans', '🌰', 'baking', C, 180, 730, 120, 'bag', 'walnuts,nuts'],
  ['Marshmallows', '☁️', 'baking', C, 0, 0, 180, 'bag', 'mini marshmallows'],
  ['Pancake Mix', '🥞', 'baking', C, 0, 0, 365, 'box', 'bisquick'],
  ['Cornmeal', '🌽', 'baking', C, 0, 730, 365, 'lb', 'corn meal'],
  // Spices
  ['Salt', '🧂', 'spices', C, 0, 0, 3650, 'canister', 'kosher salt,sea salt,table salt'],
  ['Black Pepper', '🧂', 'spices', C, 0, 0, 1095, 'jar', 'pepper,ground pepper,peppercorns'],
  ['Garlic Powder', '🧂', 'spices', C, 0, 0, 1095, 'jar', ''],
  ['Onion Powder', '🧂', 'spices', C, 0, 0, 1095, 'jar', ''],
  ['Paprika', '🌶️', 'spices', C, 0, 0, 1095, 'jar', 'smoked paprika'],
  ['Chili Powder', '🌶️', 'spices', C, 0, 0, 1095, 'jar', ''],
  ['Cumin', '🧂', 'spices', C, 0, 0, 1095, 'jar', 'ground cumin'],
  ['Oregano', '🌿', 'spices', C, 0, 0, 1095, 'jar', 'dried oregano'],
  ['Italian Seasoning', '🌿', 'spices', C, 0, 0, 1095, 'jar', ''],
  ['Cinnamon', '🧂', 'spices', C, 0, 0, 1095, 'jar', 'ground cinnamon'],
  ['Nutmeg', '🧂', 'spices', C, 0, 0, 1095, 'jar', ''],
  ['Pumpkin Pie Spice', '🧂', 'spices', C, 0, 0, 1095, 'jar', ''],
  ['Thyme', '🌿', 'spices', C, 0, 0, 1095, 'jar', 'dried thyme'],
  ['Rosemary', '🌿', 'spices', C, 0, 0, 1095, 'jar', ''],
  ['Sage', '🌿', 'spices', C, 0, 0, 1095, 'jar', 'rubbed sage,poultry seasoning'],
  ['Bay Leaves', '🍃', 'spices', C, 0, 0, 1095, 'jar', 'bay leaf'],
  ['Red Pepper Flakes', '🌶️', 'spices', C, 0, 0, 1095, 'jar', 'crushed red pepper'],
  ['Cayenne', '🌶️', 'spices', C, 0, 0, 1095, 'jar', 'cayenne pepper'],
  ['Basil (dried)', '🌿', 'spices', C, 0, 0, 1095, 'jar', 'dried basil'],
  ['Taco Seasoning', '🌮', 'spices', C, 0, 0, 730, 'packet', ''],
  // Condiments & oils
  ['Olive Oil', '🫒', 'condiments', C, 0, 0, 540, 'bottle', 'extra virgin olive oil,evoo'],
  ['Vegetable Oil', '🫗', 'condiments', C, 0, 0, 365, 'bottle', 'canola oil,cooking oil'],
  ['Cooking Spray', '🫗', 'condiments', C, 0, 0, 730, 'can', 'pam'],
  ['Ketchup', '🍅', 'condiments', F, 180, 0, 30, 'bottle', ''],
  ['Mustard', '🌭', 'condiments', F, 365, 0, 30, 'bottle', 'dijon,yellow mustard'],
  ['Mayonnaise', '🥚', 'condiments', F, 60, 0, 0, 'jar', 'mayo'],
  ['Soy Sauce', '🫙', 'condiments', C, 730, 0, 730, 'bottle', 'tamari'],
  ['Hot Sauce', '🌶️', 'condiments', C, 1095, 0, 180, 'bottle', 'sriracha,tabasco'],
  ['BBQ Sauce', '🍖', 'condiments', F, 120, 0, 30, 'bottle', 'barbecue sauce'],
  ['Ranch Dressing', '🥗', 'condiments', F, 60, 0, 0, 'bottle', 'ranch,salad dressing'],
  ['Worcestershire Sauce', '🫙', 'condiments', C, 0, 0, 730, 'bottle', ''],
  ['White Vinegar', '🫙', 'condiments', C, 0, 0, 3650, 'bottle', 'vinegar,apple cider vinegar'],
  ['Balsamic Vinegar', '🫙', 'condiments', C, 0, 0, 1095, 'bottle', ''],
  ['Salsa Verde', '🫙', 'condiments', F, 14, 0, 365, 'jar', ''],
  ['Gravy Mix', '🥣', 'condiments', C, 0, 0, 730, 'packet', 'gravy,turkey gravy'],
  // Snacks
  ['Tortilla Chips', '🌽', 'snacks', C, 0, 0, 60, 'bag', 'chips'],
  ['Potato Chips', '🥔', 'snacks', C, 0, 0, 60, 'bag', ''],
  ['Pretzels', '🥨', 'snacks', C, 0, 0, 180, 'bag', ''],
  ['Popcorn', '🍿', 'snacks', C, 0, 0, 240, 'box', 'microwave popcorn'],
  ['Fruit Snacks', '🍓', 'snacks', C, 0, 0, 270, 'box', 'gummies,fruit gummies,ultimate fruit snacks'],
  ['Granola Bars', '🍫', 'snacks', C, 0, 0, 180, 'box', ''],
  ['Cookies', '🍪', 'snacks', C, 0, 240, 60, 'pack', 'oreos,lofthouse,sugar cookies,frosted sugar cookies,chips ahoy,cookie'],
  ['Almonds', '🌰', 'snacks', C, 365, 730, 180, 'bag', 'mixed nuts,cashews,peanuts'],
  // Beverages
  ['Orange Juice', '🧃', 'beverages', F, 10, 90, 0, 'carton', 'oj,juice'],
  ['Apple Juice', '🧃', 'beverages', P, 10, 0, 365, 'bottle', 'apple cider'],
  ['Coffee', '☕', 'beverages', C, 0, 365, 120, 'bag', 'ground coffee,coffee beans,k-cups'],
  ['Tea', '🍵', 'beverages', C, 0, 0, 730, 'box', 'tea bags,green tea'],
  ['Soda', '🥤', 'beverages', P, 0, 0, 270, 'pack', 'coke,pepsi,sprite,pop'],
  ['Sparkling Water', '🫧', 'beverages', P, 0, 0, 365, 'pack', 'seltzer,la croix'],
  ['Bottled Water', '💧', 'beverages', P, 0, 0, 730, 'pack', 'water'],
  ['Wine', '🍷', 'beverages', P, 5, 0, 1095, 'bottle', 'red wine,white wine,cooking wine'],
  ['Beer', '🍺', 'beverages', F, 180, 0, 180, 'pack', ''],
  ['Eggnog', '🥛', 'beverages', F, 5, 180, 0, 'qt', ''],
  // Frozen
  ['Frozen Peas', '🟢', 'frozen', Z, 0, 240, 0, 'bag', 'peas'],
  ['Frozen Mixed Vegetables', '🥦', 'frozen', Z, 0, 240, 0, 'bag', 'mixed vegetables,frozen veggies'],
  ['Frozen Berries', '🫐', 'frozen', Z, 0, 240, 0, 'bag', 'frozen fruit'],
  ['Frozen Pizza', '🍕', 'frozen', Z, 0, 120, 0, 'ea', 'pizza'],
  ['Ice Cream', '🍨', 'frozen', Z, 0, 60, 0, 'pint', 'gelato'],
  ['Frozen Waffles', '🧇', 'frozen', Z, 0, 120, 0, 'box', 'waffles,eggo'],
  ['Mozzarella Sticks', '🧀', 'frozen', Z, 0, 180, 0, 'box', 'breaded mozzarella sticks,cheese sticks'],
  ['Chicken Nuggets', '🍗', 'frozen', Z, 0, 120, 0, 'bag', 'chicken tenders'],
  ['French Fries', '🍟', 'frozen', Z, 0, 240, 0, 'bag', 'fries,tater tots'],
  ['Ice', '🧊', 'frozen', Z, 0, 120, 0, 'bag', 'ice cubes'],
  ['Frozen Pie Shells', '🥧', 'frozen', Z, 0, 180, 0, 'pack', ''],
  ['Cool Whip', '☁️', 'frozen', Z, 14, 180, 0, 'tub', 'whipped topping,whipped cream'],
  // Leftovers
  ['Leftovers', '🍱', 'leftovers', F, 4, 90, 0, 'container', 'leftover'],
  // Kitchenware & holiday
  ['Roasting Pan', '🍳', 'kitchenware', 'holiday', 0, 0, 0, 'ea', 'roaster'],
  ['Turkey Baster', '💉', 'kitchenware', 'holiday', 0, 0, 0, 'ea', 'baster'],
  ['Meat Thermometer', '🌡️', 'kitchenware', C, 0, 0, 0, 'ea', 'thermometer'],
  ['Cookie Cutters', '⭐', 'kitchenware', 'holiday', 0, 0, 0, 'set', ''],
  ['Pie Dish', '🥧', 'kitchenware', C, 0, 0, 0, 'ea', 'pie plate'],
  ['Gravy Boat', '🫖', 'kitchenware', 'holiday', 0, 0, 0, 'ea', ''],
  ['Serving Platter', '🍽️', 'kitchenware', 'holiday', 0, 0, 0, 'ea', 'platter'],
  ['Punch Bowl', '🥣', 'kitchenware', 'holiday', 0, 0, 0, 'ea', ''],
  ['Holiday Napkins', '🎄', 'kitchenware', 'holiday', 0, 0, 0, 'pack', 'napkins,festive napkins'],
  ['Cake Stand', '🎂', 'kitchenware', 'holiday', 0, 0, 0, 'ea', ''],
  ['Slow Cooker', '🍲', 'kitchenware', C, 0, 0, 0, 'ea', 'crock pot,crockpot'],
  ['Stand Mixer', '🌀', 'kitchenware', C, 0, 0, 0, 'ea', 'mixer,kitchenaid'],
  ['Disposable Foil Pans', '🥘', 'kitchenware', 'holiday', 0, 0, 0, 'pack', 'foil pans'],
  ['Birthday Candles', '🕯️', 'kitchenware', 'holiday', 0, 0, 0, 'pack', 'candles'],
  // cookware & bakeware
  ['Frying Pan', '🍳', 'kitchenware', C, 0, 0, 0, 'ea', 'skillet,fry pan,nonstick pan,frypan,saute pan,pans,pots and pans'],
  ['Cast Iron Skillet', '🍳', 'kitchenware', C, 0, 0, 0, 'ea', 'cast iron,iron skillet'],
  ['Saucepan', '🥘', 'kitchenware', C, 0, 0, 0, 'ea', 'sauce pan,small pot,pot with lid,pots,pans'],
  ['Stock Pot', '🍲', 'kitchenware', C, 0, 0, 0, 'ea', 'stockpot,big pot,soup pot,pasta pot,pot,pots,pots and pans'],
  ['Dutch Oven', '🍲', 'kitchenware', C, 0, 0, 0, 'ea', 'le creuset,enameled pot'],
  ['Griddle', '🥞', 'kitchenware', C, 0, 0, 0, 'ea', 'griddle pan,flat top'],
  ['Wok', '🥘', 'kitchenware', C, 0, 0, 0, 'ea', 'stir fry pan'],
  ['Baking Sheet', '🍪', 'kitchenware', C, 0, 0, 0, 'ea', 'baking tray,cookie sheet,sheet pan,cookie tray,baking pan,baking trays,sheet pans'],
  ['Muffin Tin', '🧁', 'kitchenware', C, 0, 0, 0, 'ea', 'muffin pan,cupcake pan'],
  ['Cake Pan', '🎂', 'kitchenware', C, 0, 0, 0, 'ea', 'round cake pan,bundt pan,springform'],
  ['Casserole Dish', '🥘', 'kitchenware', C, 0, 0, 0, 'ea', 'baking dish,9x13,pyrex,lasagna pan,glass dish'],
  ['Loaf Pan', '🍞', 'kitchenware', C, 0, 0, 0, 'ea', 'bread pan'],
  ['Cooling Rack', '🍪', 'kitchenware', C, 0, 0, 0, 'ea', 'wire rack'],
  ['Mixing Bowls', '🥣', 'kitchenware', C, 0, 0, 0, 'set', 'mixing bowl'],
  ['Colander', '🥣', 'kitchenware', C, 0, 0, 0, 'ea', 'strainer,pasta strainer'],
  ['Rolling Pin', '🥖', 'kitchenware', C, 0, 0, 0, 'ea', ''],
  ['Measuring Cups', '🥄', 'kitchenware', C, 0, 0, 0, 'set', 'measuring spoons,measuring cup'],
  // utensils & gadgets
  ['Spatula', '🥄', 'kitchenware', C, 0, 0, 0, 'ea', 'turner,flipper,rubber spatula,cooking spatula'],
  ['Wooden Spoons', '🥄', 'kitchenware', C, 0, 0, 0, 'set', 'wooden spoon,cooking spoons,stirring spoon'],
  ['Ladle', '🥄', 'kitchenware', C, 0, 0, 0, 'ea', 'soup ladle'],
  ['Whisk', '🥄', 'kitchenware', C, 0, 0, 0, 'ea', 'wisk'],
  ['Tongs', '🥄', 'kitchenware', C, 0, 0, 0, 'ea', 'kitchen tongs'],
  ['Can Opener', '🥫', 'kitchenware', C, 0, 0, 0, 'ea', 'tin opener'],
  ['Vegetable Peeler', '🥕', 'kitchenware', C, 0, 0, 0, 'ea', 'peeler,potato peeler'],
  ['Cheese Grater', '🧀', 'kitchenware', C, 0, 0, 0, 'ea', 'grater,box grater'],
  ['Oven Mitts', '🧤', 'kitchenware', C, 0, 0, 0, 'pair', 'pot holders,oven mitt,potholder'],
  // knives & boards
  ["Chef's Knife", '🔪', 'kitchenware', C, 0, 0, 0, 'ea', 'chef knife,kitchen knife,knife,santoku,paring knife'],
  ['Knife Block', '🔪', 'kitchenware', C, 0, 0, 0, 'set', 'knife set,knives'],
  ['Steak Knives', '🔪', 'kitchenware', C, 0, 0, 0, 'set', 'steak knife'],
  ['Cutting Board', '🪵', 'kitchenware', C, 0, 0, 0, 'ea', 'chopping board,cutting boards,carving board'],
  // tableware & storage
  ['Silverware', '🍴', 'kitchenware', C, 0, 0, 0, 'set', 'forks,spoons,butter knives,flatware,cutlery,utensils'],
  ['Dinner Plates', '🍽️', 'kitchenware', C, 0, 0, 0, 'set', 'plates,dishes,salad plates,dinnerware'],
  ['Bowls', '🥣', 'kitchenware', C, 0, 0, 0, 'set', 'cereal bowls,soup bowls'],
  ['Mugs', '☕', 'kitchenware', C, 0, 0, 0, 'set', 'coffee mugs,mug,coffee cups'],
  ['Drinking Glasses', '🥛', 'kitchenware', C, 0, 0, 0, 'set', 'glasses,tumblers,cups,wine glasses'],
  ['Food Storage Containers', '🥡', 'kitchenware', C, 0, 0, 0, 'set', 'tupperware,leftover containers,rubbermaid,storage containers,meal prep containers'],
  ['Dish Towels', '🧺', 'household', C, 0, 0, 0, 'pack', 'tea towels,kitchen towels,dish cloths'],
  // seasonal tableware
  ['Seasonal Tableware', '🎃', 'kitchenware', 'holiday', 0, 0, 0, 'set', 'seasonal dishes,halloween plates,themed plates,festive tableware'],
  ['Holiday Plates', '🎄', 'kitchenware', 'holiday', 0, 0, 0, 'set', 'christmas plates,christmas dishes,holiday dishes'],
  ['Holiday Mugs', '☕', 'kitchenware', 'holiday', 0, 0, 0, 'set', 'christmas mugs,santa mugs'],
  ['Tablecloth', '🍂', 'kitchenware', 'holiday', 0, 0, 0, 'ea', 'table runner,thanksgiving tablecloth,placemats,table linens'],
  // Pet (Clyde)
  ['Dog Food', '🐕', 'pet', 'pet', 0, 0, 180, 'bag', 'kibble,dry dog food,dog chow'],
  ['Wet Dog Food', '🥫', 'pet', 'pet', 3, 0, 730, 'can', 'canned dog food'],
  ['Dog Treats', '🦴', 'pet', 'pet', 0, 0, 365, 'bag', 'milk-bone,dog biscuits,treats,dog treats,health bars,greenies,beggin strips'],
  ['Dog Bones', '🦴', 'pet', 'pet', 0, 0, 365, 'pack', 'chew,rawhide,dental chews,bully stick'],
  ['Pig Ears', '🐷', 'pet', 'pet', 0, 0, 540, 'bag', 'pig ear,pig ears dog chew,natural pig ears,pork ears'],
  ['Bully Sticks', '🦴', 'pet', 'pet', 0, 0, 730, 'bag', 'bully stick,pizzle sticks'],
  ['Dog Chews', '🦴', 'pet', 'pet', 0, 0, 540, 'bag', 'dog chew,natural dog chew,all american dog chews,dental chew,yak chew,antler chew'],
  ['Dog Shampoo', '🧴', 'pet', 'pet', 0, 0, 1095, 'bottle', 'dog shampoo,pet shampoo,oatmeal shampoo,dog conditioner'],
  ['Paw Balm', '🐾', 'pet', 'pet', 0, 0, 1095, 'tin', 'bag balm,paw balm,paw wax,mushers secret,nose balm'],
  ['Dog Brush', '🪮', 'pet', 'pet', 0, 0, 0, 'ea', 'dog brush,slicker brush,deshedding tool,furminator,dog comb'],
  // Household
  ['Aluminum Foil', '🧻', 'household', C, 0, 0, 0, 'roll', 'foil,tin foil'],
  ['Plastic Wrap', '🧻', 'household', C, 0, 0, 0, 'roll', 'cling wrap,saran wrap'],
  ['Parchment Paper', '📜', 'household', C, 0, 0, 0, 'roll', ''],
  ['Zip Bags', '🛍️', 'household', C, 0, 0, 0, 'box', 'ziploc,storage bags,freezer bags'],
  ['Paper Towels', '🧻', 'household', C, 0, 0, 0, 'pack', ''],
  ['Dish Soap', '🧼', 'household', C, 0, 0, 0, 'bottle', 'dawn'],
  ['Trash Bags', '🗑️', 'household', C, 0, 0, 0, 'box', 'garbage bags'],
  ['Laundry Detergent', '🧴', 'household', C, 0, 0, 0, 'jug', 'detergent,gain,tide,all free clear,persil,laundry soap,arm and hammer detergent'],
  ['Fabric Softener', '🧴', 'household', C, 0, 0, 0, 'bottle', 'snuggle,downy,softener'],
  ['Bleach', '🧴', 'household', C, 0, 0, 0, 'jug', 'clorox,color safe bleach'],
  ['Dryer Sheets', '🧺', 'household', C, 0, 0, 0, 'box', 'bounce,dryer sheet'],
  ['Stain Remover', '🧴', 'household', C, 0, 0, 0, 'bottle', 'oxiclean,shout,spray n wash'],
  ['Toilet Paper', '🧻', 'household', 'bath', 0, 0, 0, 'roll', 'tp,bath tissue,charmin,angel soft,cottonelle,quilted northern'],
  ['Tissues', '🤧', 'household', 'bath', 0, 0, 0, 'box', 'kleenex,facial tissue,puffs'],
  ['Disinfecting Wipes', '🧽', 'household', 'bath', 0, 0, 0, 'canister', 'clorox wipes,lysol wipes,wipes'],
  ['Bathroom Cleaner', '🧴', 'household', 'bath', 0, 0, 0, 'bottle', 'clorox spray,scrubbing bubbles,tub and tile,toilet cleaner,toilet bowl cleaner,lysol'],
  ['Air Freshener', '🌸', 'household', 'bath', 0, 0, 0, 'can', 'febreze,glade,odor spray,poo-pourri'],
  // Bath & toiletries (keep for years; the date is a "best by" for most)
  ['Hand Soap', '🧼', 'bath', 'bath', 0, 0, 1095, 'bottle', 'soap,mrs meyers,softsoap,liquid soap,antibacterial soap'],
  ['Body Wash', '🧴', 'bath', 'bath', 0, 0, 1095, 'bottle', 'shower gel,dove,old spice body wash,bar soap'],
  ['Shampoo', '🧴', 'bath', 'bath', 0, 0, 1095, 'bottle', 'conditioner,2 in 1'],
  ['Toothpaste', '🪥', 'bath', 'bath', 0, 0, 730, 'tube', 'crest,colgate,sensodyne'],
  ['Toothbrush', '🪥', 'bath', 'bath', 0, 0, 90, 'ea', 'electric toothbrush,toothbrush heads,brush heads'],
  ['Floss', '🦷', 'bath', 'bath', 0, 0, 1095, 'pack', 'dental floss,floss picks,glide,flossers'],
  ['Mouthwash', '🫧', 'bath', 'bath', 0, 0, 730, 'bottle', 'listerine,crest pro-health,mouth rinse'],
  ['Deodorant', '🧴', 'bath', 'bath', 0, 0, 1095, 'stick', 'antiperspirant,old spice,axe,degree,secret,dove deodorant'],
  ['Body Spray', '🧴', 'bath', 'bath', 0, 0, 1095, 'can', 'axe spray,cologne,perfume,fragrance'],
  ['Lotion', '🧴', 'bath', 'bath', 0, 0, 1095, 'bottle', 'nivea,moisturizer,hand cream,face cream,body lotion,cerave'],
  ['Shave Cream', '🪒', 'bath', 'bath', 0, 0, 1095, 'tube', 'shaving cream,shave gel,cremo'],
  ['Razors', '🪒', 'bath', 'bath', 0, 0, 0, 'pack', 'razor blades,disposable razors,cartridges'],
  ['Beard Oil', '🧔', 'bath', 'bath', 0, 0, 730, 'bottle', 'beard balm'],
  ['Hair Gel', '💈', 'bath', 'bath', 0, 0, 1095, 'jar', 'hair paste,pomade,styling paste,hair wax,hair spray'],
  ['Face Mask', '🧖', 'bath', 'bath', 0, 0, 730, 'ea', 'peel off mask,charcoal mask,sheet mask'],
  ['Cotton Swabs', '🦻', 'bath', 'bath', 0, 0, 0, 'box', 'q-tips,qtips,cotton balls'],
  ['Hair Clippers', '💇', 'bath', 'bath', 0, 0, 0, 'ea', 'clippers,trimmer,beard trimmer,shaver'],
  ['Nail Clippers', '💅', 'bath', 'bath', 0, 0, 0, 'ea', 'manicure kit,nail file,tweezers'],
  ['Hairbrush', '🪮', 'bath', 'bath', 0, 0, 0, 'ea', 'comb,brush'],
  ['Sunscreen', '🧴', 'bath', 'bath', 0, 0, 1095, 'bottle', 'sunblock,spf'],
  // Medicine & first aid
  ['Pain Reliever', '💊', 'medicine', 'med', 0, 0, 730, 'bottle', 'ibuprofen,advil,motrin,tylenol,acetaminophen,aspirin,aleve,naproxen'],
  ['Cold Medicine', '🤒', 'medicine', 'med', 0, 0, 730, 'box', 'dayquil,nyquil,cough syrup,mucinex,sudafed,theraflu'],
  ['Allergy Medicine', '🤧', 'medicine', 'med', 0, 0, 730, 'box', 'zyrtec,claritin,allegra,benadryl,antihistamine'],
  ['Antacid', '🫃', 'medicine', 'med', 0, 0, 730, 'bottle', 'tums,pepto,pepto bismol,rolaids,heartburn'],
  ['Bandages', '🩹', 'medicine', 'med', 0, 0, 1825, 'box', 'band-aids,band aids,gauze,first aid tape'],
  ['First Aid Ointment', '🩹', 'medicine', 'med', 0, 0, 730, 'tube', 'neosporin,antibiotic ointment,hydrocortisone,anasept,wound gel'],
  ['Rubbing Alcohol', '🧪', 'medicine', 'med', 0, 0, 1095, 'bottle', 'isopropyl alcohol,hydrogen peroxide,peroxide'],
  ['Sunburn Relief', '🧴', 'medicine', 'med', 0, 0, 730, 'bottle', 'aloe,aloe vera gel,after sun'],
  ['Vitamins', '💊', 'medicine', 'med', 0, 0, 730, 'bottle', 'multivitamin,vitamin d,vitamin c,gummies'],
  ['Thermometer', '🌡️', 'medicine', 'med', 0, 0, 0, 'ea', 'fever thermometer'],
  ['First Aid Kit', '🧰', 'medicine', 'med', 0, 0, 0, 'ea', 'first aid box'],
  // Towels & linens
  ['Bath Towels', '🛁', 'linens', 'bath', 0, 0, 0, 'ea', 'bath towel,beach towel,towel'],
  ['Hand Towels', '🧺', 'linens', 'bath', 0, 0, 0, 'ea', 'hand towel,washcloths,washcloth,face cloth'],
  ['Rags', '🧽', 'linens', 'bath', 0, 0, 0, 'ea', 'cleaning rags,old towels,shop towels'],
  ['Sheets', '🛏️', 'linens', 'bath', 0, 0, 0, 'set', 'bed sheets,pillowcases,fitted sheet'],
  ['Blankets', '🛌', 'linens', 'bath', 0, 0, 0, 'ea', 'blanket,throw,comforter,quilt'],
  // Automotive (used up, no date)
  ['Motor Oil', '🛢️', 'auto', 'garage', 0, 0, 0, 'qt', '5w-30,5w-20,10w-30,synthetic oil,engine oil'],
  ['Windshield Washer Fluid', '🧴', 'auto', 'garage', 0, 0, 0, 'gal', 'washer fluid,wiper fluid'],
  ['Antifreeze', '🧪', 'auto', 'garage', 0, 0, 0, 'gal', 'coolant'],
  ['Brake Fluid', '🧪', 'auto', 'garage', 0, 0, 0, 'bottle', 'dot 3,power steering fluid,transmission fluid,atf'],
  ['Car Wash Soap', '🫧', 'auto', 'garage', 0, 0, 0, 'bottle', 'car wash,car shampoo,meguiars,chemical guys'],
  ['Car Wax', '✨', 'auto', 'garage', 0, 0, 0, 'bottle', 'wax,polish,spray wax,ceramic spray,detailer,quick detailer'],
  ['Tire Shine', '🛞', 'auto', 'garage', 0, 0, 0, 'bottle', 'tire dressing,wheel cleaner'],
  ['Microfiber Towels', '🧽', 'auto', 'garage', 0, 0, 0, 'pack', 'microfiber,detailing towels'],
  ['WD-40', '🛢️', 'auto', 'garage', 0, 0, 0, 'can', 'wd40,lubricant,penetrating oil,grease'],
  ['Funnel', '🔻', 'auto', 'garage', 0, 0, 0, 'ea', 'oil funnel'],
  ['Jumper Cables', '🔋', 'auto', 'garage', 0, 0, 0, 'ea', 'jump starter,booster cables'],
  ['Tire Gauge', '🛞', 'auto', 'garage', 0, 0, 0, 'ea', 'pressure gauge,air compressor,tire inflator'],
  // Tools & hardware
  ['Drill', '🔩', 'tools', 'garage', 0, 0, 0, 'ea', 'cordless drill,impact driver,drill driver,dewalt,milwaukee,ryobi'],
  ['Drill Bits', '🔩', 'tools', 'garage', 0, 0, 0, 'set', 'bits,driver bits'],
  ['Circular Saw', '🪚', 'tools', 'garage', 0, 0, 0, 'ea', 'saw,miter saw,jigsaw,sawzall,reciprocating saw,table saw'],
  ['Hand Saw', '🪚', 'tools', 'garage', 0, 0, 0, 'ea', 'hacksaw'],
  ['Hammer', '🔨', 'tools', 'garage', 0, 0, 0, 'ea', 'mallet'],
  ['Screwdrivers', '🪛', 'tools', 'garage', 0, 0, 0, 'set', 'screwdriver'],
  ['Wrenches', '🔧', 'tools', 'garage', 0, 0, 0, 'set', 'wrench,socket set,sockets,ratchet,adjustable wrench'],
  ['Pliers', '🔧', 'tools', 'garage', 0, 0, 0, 'set', 'vise grips,channel locks'],
  ['Tape Measure', '📏', 'tools', 'garage', 0, 0, 0, 'ea', 'measuring tape,level,square,speed square'],
  ['Screws & Nails', '🔩', 'tools', 'garage', 0, 0, 0, 'box', 'screws,nails,bolts,nuts,washers,anchors'],
  ['Duct Tape', '🩶', 'tools', 'garage', 0, 0, 0, 'roll', 'tape,electrical tape,painters tape'],
  ['Utility Knife', '🔪', 'tools', 'garage', 0, 0, 0, 'ea', 'box cutter'],
  ['Clamps', '🗜️', 'tools', 'garage', 0, 0, 0, 'set', 'c-clamp,bar clamps'],
  ['Sandpaper', '📄', 'tools', 'garage', 0, 0, 0, 'pack', 'sanding,sander,orbital sander'],
  ['Wood Glue', '🧴', 'tools', 'garage', 0, 0, 0, 'bottle', 'glue,gorilla glue,epoxy,caulk'],
  ['Lumber', '🪵', 'tools', 'garage', 0, 0, 0, 'ea', 'boards,2x4,plywood,wood'],
  ['Paint', '🎨', 'tools', 'garage', 0, 0, 0, 'gal', 'interior paint,exterior paint,primer,stain,spray paint'],
  ['Paint Brushes', '🖌️', 'tools', 'garage', 0, 0, 0, 'set', 'paint roller,roller,brush,paint tray,drop cloth'],
  ['Ladder', '🪜', 'tools', 'garage', 0, 0, 0, 'ea', 'step ladder,extension ladder,step stool'],
  ['Saw Horses', '🪵', 'tools', 'garage', 0, 0, 0, 'ea', 'sawhorse,sawhorses'],
  ['Extension Cord', '🔌', 'tools', 'garage', 0, 0, 0, 'ea', 'power strip,cord'],
  ['Work Gloves', '🧤', 'tools', 'garage', 0, 0, 0, 'pair', 'gloves,safety glasses,ear protection'],
  ['Flashlight', '🔦', 'tools', 'garage', 0, 0, 0, 'ea', 'headlamp,lantern,batteries'],
  // Camping & fishing
  ['Tent', '⛺', 'outdoor', 'garage', 0, 0, 0, 'ea', 'tents,canopy,tarp'],
  ['Sleeping Bag', '🛌', 'outdoor', 'garage', 0, 0, 0, 'ea', 'sleeping pad,air mattress'],
  ['Camp Chairs', '🪑', 'outdoor', 'garage', 0, 0, 0, 'ea', 'camping chair,folding chair'],
  ['Cooler', '🧊', 'outdoor', 'garage', 0, 0, 0, 'ea', 'yeti,ice chest'],
  ['Camp Stove', '🔥', 'outdoor', 'garage', 0, 0, 0, 'ea', 'propane,coleman stove,camp grill'],
  ['Fishing Rod', '🎣', 'outdoor', 'garage', 0, 0, 0, 'ea', 'fishing pole,rod and reel,reel'],
  ['Tackle Box', '🧰', 'outdoor', 'garage', 0, 0, 0, 'ea', 'lures,hooks,bobbers,sinkers,tackle'],
  ['Fishing Line', '🧵', 'outdoor', 'garage', 0, 0, 0, 'spool', 'braided line,monofilament'],
  ['Life Jackets', '🦺', 'outdoor', 'garage', 0, 0, 0, 'ea', 'life vest,pfd'],
  ['Bug Spray', '🦟', 'outdoor', 'garage', 0, 0, 0, 'can', 'deet,off,insect repellent,citronella'],
  ['Hatchet', '🪓', 'outdoor', 'garage', 0, 0, 0, 'ea', 'axe,camp axe'],
  // Bikes, skis & winter
  ['Bike', '🚲', 'sports', 'garage', 0, 0, 0, 'ea', 'bicycle,bikes,mountain bike'],
  ['Bike Helmet', '⛑️', 'sports', 'garage', 0, 0, 0, 'ea', 'helmet'],
  ['Bike Pump', '🚲', 'sports', 'garage', 0, 0, 0, 'ea', 'tire pump,inner tube'],
  ['Skis', '🎿', 'sports', 'garage', 0, 0, 0, 'pair', 'ski,ski poles,ski boots'],
  ['Snowboard', '🏂', 'sports', 'garage', 0, 0, 0, 'ea', 'snowboard boots'],
  ['Sled', '🛷', 'sports', 'garage', 0, 0, 0, 'ea', 'toboggan'],
  ['Snow Shovel', '❄️', 'sports', 'garage', 0, 0, 0, 'ea', 'shovel,ice scraper,snow brush,ice melt,rock salt'],
  ['Winter Coats', '🧥', 'sports', 'garage', 0, 0, 0, 'ea', 'coat,jacket,snow pants,snowsuit'],
  ['Winter Gloves', '🧤', 'sports', 'garage', 0, 0, 0, 'pair', 'mittens,hats,beanies,scarves'],
  ['Snow Boots', '🥾', 'sports', 'garage', 0, 0, 0, 'pair', 'winter boots,boots'],
  // Stored things (boxes in the basement and the shed)
  ['Clothes', '👕', 'storage', 'storage', 0, 0, 0, 'box', 'clothing,old clothes,kids clothes,shirts,pants'],
  ['Books', '📚', 'storage', 'storage', 0, 0, 0, 'box', 'papers,paperwork,documents,records,magazines'],
  ['Photos & Keepsakes', '🖼️', 'storage', 'storage', 0, 0, 0, 'box', 'photos,albums,keepsakes,memorabilia,yearbooks'],
  ['Christmas Decorations', '🎄', 'storage', 'storage', 0, 0, 0, 'box', 'ornaments,christmas lights,tree,wreath,christmas decor'],
  ['Halloween Decorations', '🎃', 'storage', 'storage', 0, 0, 0, 'box', 'halloween decor,costumes'],
  ['Holiday Decorations', '🎉', 'storage', 'storage', 0, 0, 0, 'box', 'easter decorations,decor,seasonal decor'],
  ['Toys', '🧸', 'storage', 'storage', 0, 0, 0, 'box', 'lego,legos,stuffed animals,games,board games,puzzles'],
  ['Electronics', '🔌', 'storage', 'storage', 0, 0, 0, 'box', 'cables,chargers,old phones,controllers,video games,consoles'],
  ['Bedding', '🛏️', 'storage', 'storage', 0, 0, 0, 'box', 'spare bedding,pillows,comforters'],
  ['Shoes', '👟', 'storage', 'storage', 0, 0, 0, 'box', 'sneakers,old shoes'],
  ['Sports Gear', '⚾', 'storage', 'storage', 0, 0, 0, 'box', 'baseball,football,soccer,basketball,golf clubs'],
];

const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const seenSlugs = new Set(ROWS.map(r => slug(r[0])));
const MORE_ROWS = GROCERY_ROWS.filter(r => !seenSlugs.has(slug(r[0])) && seenSlugs.add(slug(r[0])));

export const FOODS = [...ROWS, ...MORE_ROWS].map(([name, emoji, cat, zone, fridge, freezer, pantry, unit, aliases]) => ({
  id: slug(name), name, emoji, cat, zone,
  life: { fridge, freezer, pantry },
  unit,
  aliases: aliases ? aliases.split(',').map(a => a.trim().toLowerCase()) : [],
}));

export const FOOD_BY_ID = Object.fromEntries(FOODS.map(f => [f.id, f]));
export const CAT_BY_ID = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

export const UNITS = ['ea', 'lb', 'oz', 'g', 'kg', 'cup', 'tbsp', 'tsp', 'gal', 'qt', 'pint', 'L', 'ml', 'dozen', 'can', 'jar', 'box', 'bag', 'bottle', 'carton', 'pack', 'packet', 'loaf', 'bunch', 'head', 'canister', 'roll', 'set', 'tub', 'container', 'ear', 'clove'];

// Ingredients nobody needs on a shopping list to call a recipe "makeable".
export const ALWAYS_HAVE = new Set(['water', 'ice-water', 'hot-water']);

const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const singular = w => w.replace(/(ies)$/, 'y').replace(/(oes)$/, 'o').replace(/([^s])s$/, '$1');

// Resolve free text ("2 large yellow onions, diced") to a catalog food.
export function matchFood(text) {
  if (!text) return null;
  const t = norm(text);
  if (FOOD_BY_ID[slug(text)]) return FOOD_BY_ID[slug(text)];
  const words = new Set(t.split(' ').map(singular));
  let best = null, bestScore = 0;
  for (const f of FOODS) {
    for (const cand of [f.name.toLowerCase(), ...f.aliases]) {
      const c = norm(cand);
      if (!c) continue;
      let score = 0;
      if (t === c) score = 100;
      else if (words.size > 1 && t.split(' ').map(singular).join(' ') === c.split(' ').map(singular).join(' ')) score = 99; // "paper towel" is Paper Towels
      else if (` ${t} `.includes(` ${c} `)) score = 50 + c.length;
      else {
        const cw = c.split(' ').map(singular);
        if (cw.every(w => words.has(w))) score = 40 + c.length;
      }
      if (score > bestScore) { bestScore = score; best = f; }
    }
  }
  return bestScore >= 42 ? best : null;
}

// one slip in a word ("tomatos", "bananna"), for words long enough that it isn't a different word
const oneOff = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, slips = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++slips > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return slips + (a.length - i) + (b.length - j) <= 1;
};

export function searchFoods(q, limit = 12) {
  const t = norm(q);
  if (!t) return [];
  const words = t.split(' ').map(singular);
  const out = [];
  for (const f of FOODS) {
    const hay = [f.name.toLowerCase(), ...f.aliases].map(norm);
    const idx = Math.min(...hay.map((h, n) => {
      const extra = n === 0 ? 0 : 5, i = h.indexOf(t);
      if (i === 0 || (i > 0 && h[i - 1] === ' ')) return i + extra; // starts a word
      if (i > 0) return 40 + extra;
      const hw = h.split(' ');
      if (words.every(w => hw.some(x => x.includes(w)))) return 60 + extra; // every word, in any order
      if (t.length >= 4 && words.every(w => hw.some(x => oneOff(singular(x), w)))) return 80 + extra;
      return 999;
    }));
    if (idx < 999) out.push([idx + (f.cat === 'kitchenware' || f.cat === 'household' ? 3 : 0), f]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, limit).map(x => x[1]);
}

export { slug };
