// Turns pasted or fetched recipe text into a Tallypot recipe. Pure: no DOM, no storage, no clock, no randomness.
//
// Matching rule: a line matches an ingredient only when, after removing words known to be harmless ("large", "chopped",
// "organic"), what is left is EXACTLY a known name. One unknown word ("vegan butter", "almond milk") means no match.
// Prices, diet and allergy filters rely on this, so a missed match (the line goes to `extras`) beats a wrong one.

/* ---------- vocabulary ---------- */

// id -> names. "~name" marks an acceptable stand-in (same allergens and price class); the original wording goes in the note.
const NAMES = {
  onion: 'onion, brown onion, yellow onion, white onion, sweet onion, cooking onion, spanish onion',
  'red-onion': 'red onion, purple onion',
  garlic: 'garlic, garlic clove, garlic bulb',
  ginger: 'ginger, ginger root, root ginger',
  'spring-onion': 'spring onion, scallion, green onion, salad onion',
  leek: 'leek', shallot: 'shallot',
  carrot: 'carrot', celery: 'celery, celery stick, celery stalk, celery rib, celery heart',
  potato: 'potato, white potato, maris piper potato, maris piper, king edward potato, yukon gold potato, russet potato, red potato, ' +
    'floury potato, waxy potato, baking potato, baby potato, new potato, baby new potato, charlotte potato',
  'sweet-potato': 'sweet potato',
  butternut: 'butternut squash, butternut',
  'bell-pepper': 'bell pepper, red bell pepper, green bell pepper, yellow bell pepper, orange bell pepper, red pepper, green pepper, ' +
    'yellow pepper, orange pepper, sweet pepper, capsicum, red capsicum, green capsicum, mixed pepper, romano pepper',
  broccoli: 'broccoli, broccoli floret, broccoli head, broccoli crown', cauliflower: 'cauliflower, cauliflower floret, cauliflower head',
  cabbage: 'cabbage, white cabbage, green cabbage', 'red-cabbage': 'red cabbage, purple cabbage',
  kale: 'kale, curly kale, lacinato kale, tuscan kale, kale leaf', spinach: 'spinach, baby spinach, spinach leaf, baby spinach leaf, leaf spinach',
  lettuce: 'romaine lettuce, romaine, cos lettuce, romaine heart, ~lettuce, ~lettuce leaf',
  rocket: 'rocket, arugula, rocket leaf, wild rocket, baby arugula, baby rocket, rocket salad',
  'bok-choy': 'bok choy, pak choi, pak choy, bok choi, baby bok choy, baby pak choi',
  zucchini: 'zucchini, courgette', eggplant: 'eggplant, aubergine, italian eggplant', cucumber: 'cucumber, english cucumber',
  tomato: 'tomato, vine tomato, plum tomato, roma tomato, beef tomato, beefsteak tomato, salad tomato, tomato on the vine',
  'cherry-tomato': 'cherry tomato, grape tomato, baby plum tomato, cherry vine tomato, cherry tomato on the vine',
  mushroom: 'mushroom, button mushroom, chestnut mushroom, cremini mushroom, crimini mushroom, baby bella mushroom, white mushroom, ' +
    'closed cup mushroom, white button mushroom, baby button mushroom',
  'green-beans': 'green bean, fine green bean, french bean, fine bean, haricot vert', asparagus: 'asparagus, asparagus spear, asparagus tip',
  corn: 'corn kernel, sweetcorn, sweetcorn kernel, sweet corn, sweet corn kernel, corn', peas: 'pea, garden pea, petit pois, green pea, sweet pea',
  edamame: 'edamame, edamame bean, shelled edamame, podded edamame, shelled edamame bean', avocado: 'avocado, hass avocado',
  lemon: 'lemon, lemon wedge, lemon slice', lime: 'lime, lime wedge, lime slice',
  apple: 'apple, eating apple, green apple, red apple, granny smith apple, granny smith, gala apple, braeburn apple, ~cooking apple, ~bramley apple',
  chilli: 'chilli, red chilli, green chilli, chilli pepper, red chilli pepper, green chilli pepper, long red chilli',
  cilantro: 'cilantro, coriander, cilantro leaf, coriander leaf',
  parsley: 'parsley, flat leaf parsley, flat parsley, italian parsley, italian flat leaf parsley, curly parsley, parsley leaf, flat leaf parsley leaf',
  basil: 'basil, basil leaf, sweet basil', mint: 'mint, mint leaf', dill: 'dill, dill frond, dill weed',
  beansprouts: 'bean sprout, beansprout, mung bean sprout',
  'chicken-breast': 'chicken breast, chicken breast fillet, chicken breast half, chicken fillet, chicken breast meat',
  'chicken-thigh': 'chicken thigh, chicken thigh fillet, chicken thigh meat', 'chicken-drumstick': 'chicken drumstick, drumstick',
  'ground-turkey': 'ground turkey, turkey mince, minced turkey, turkey breast mince, turkey thigh mince',
  'ground-beef': 'ground beef, beef mince, minced beef, mince beef, steak mince, minced steak, ground chuck, ground sirloin',
  'beef-stew': 'stewing beef, diced stewing beef, diced beef, beef stew meat, stew meat beef, stewing steak, braising steak, diced braising steak, ' +
    'braising beef, casserole beef, beef for stewing, cubed beef, beef chuck, chuck steak, beef chuck steak, beef stewing meat, beef stewing steak, chuck beef',
  steak: 'sirloin steak, beef sirloin steak, sirloin, beef sirloin, ~steak, ~beef steak',
  'pork-chop': 'pork chop, pork loin chop, loin pork chop', 'ground-pork': 'ground pork, pork mince, minced pork',
  sausage: 'pork sausage, ~sausage, cumberland sausage, lincolnshire sausage, pork sausage link',
  bacon: 'bacon, smoked bacon, streaky bacon, smoked streaky bacon, back bacon, smoked back bacon, bacon rasher, streaky bacon rasher, back bacon rasher, ' +
    'smoked bacon rasher, unsmoked bacon, unsmoked back bacon, bacon slice, bacon strip, ~bacon lardon, ~smoked bacon lardon',
  chorizo: 'chorizo, cooking chorizo, chorizo sausage, chorizo ring, spanish chorizo',
  salmon: 'salmon, salmon fillet, atlantic salmon fillet, salmon filet, wild salmon fillet',
  'white-fish': 'cod, cod fillet, cod loin, haddock, haddock fillet, haddock loin, white fish, white fish fillet, firm white fish, firm white fish fillet, cod filet',
  shrimp: 'shrimp, prawn, king prawn, tiger prawn, peeled shrimp, jumbo shrimp, raw shrimp, raw prawn, shrimp tail off, tiger shrimp',
  'canned-tuna': 'tuna, tuna chunk, tuna in water, tuna in brine, tuna in spring water, tuna chunk in water, tuna chunk in brine, tuna chunk in spring water, ' +
    'chunk light tuna, light tuna, albacore tuna, tuna fish, chunk light tuna in water, albacore tuna in water, white tuna in water, light tuna in water',
  tofu: 'tofu, firm tofu, extra firm tofu, block tofu, firm tofu block, super firm tofu', tempeh: 'tempeh',
  halloumi: 'halloumi, halloumi cheese', paneer: 'paneer, paneer cheese, indian paneer',
  egg: 'egg, hen egg, hard boiled egg, boiled egg, whole egg, ~egg yolk, ~egg white',
  milk: 'milk, whole milk, semi skimmed milk, skimmed milk, skim milk, 2% milk, 1% milk, low fat milk, full fat milk, cow milk, full cream milk, dairy milk, whole dairy milk',
  butter: 'butter, unsalted butter, salted butter, dairy butter, stick butter',
  'greek-yogurt': 'greek yogurt, greek style yogurt, plain greek yogurt, natural greek yogurt, low fat greek yogurt, full fat greek yogurt, nonfat greek yogurt, ' +
    'fat free greek yogurt, 0% greek yogurt, 0% fat greek yogurt, 2% greek yogurt, whole milk greek yogurt, plain nonfat greek yogurt, plain whole milk greek yogurt',
  'sour-cream': 'sour cream, soured cream, low fat sour cream, reduced fat sour cream, light sour cream, full fat sour cream',
  'heavy-cream': 'heavy cream, double cream, heavy whipping cream, whipping cream',
  'cream-cheese': 'cream cheese, full fat cream cheese, low fat cream cheese, reduced fat cream cheese, light cream cheese, plain cream cheese, block cream cheese',
  cheddar: 'cheddar, cheddar cheese, mature cheddar, mature cheddar cheese, extra mature cheddar, sharp cheddar, sharp cheddar cheese, extra sharp cheddar cheese, ' +
    'mild cheddar, mild cheddar cheese, white cheddar, strong cheddar, medium cheddar cheese',
  parmesan: 'parmesan, parmesan cheese, parmigiano reggiano, parmigiano reggiano cheese, parmigiano, parmesan shaving',
  mozzarella: 'mozzarella, mozzarella cheese, mozzarella ball, low moisture mozzarella, part skim mozzarella, part skim mozzarella cheese, whole milk mozzarella',
  feta: 'feta, feta cheese, greek feta', 'fresh-pasta-gnocchi': 'gnocchi, potato gnocchi',
  spaghetti: 'spaghetti, spaghetti pasta, ~linguine',
  penne: 'penne, penne pasta, penne rigate, ~pasta, ~pasta shape, ~short pasta, ~fusilli, ~fusilli pasta, ~rigatoni, ~rigatoni pasta, ~macaroni, ~elbow macaroni, ' +
    '~elbow pasta, ~macaroni pasta, ~farfalle, ~conchiglie, ~rotini, ~ziti, ~pasta shell',
  orzo: 'orzo, orzo pasta', 'gf-pasta': 'gluten free pasta, gluten free penne, gluten free spaghetti, gluten free fusilli, gluten free penne pasta, gluten free macaroni',
  'egg-noodles': 'egg noodle, medium egg noodle, fine egg noodle, wide egg noodle, thick egg noodle, thin egg noodle, medium egg noodle nest, egg noodle nest, chinese egg noodle',
  'rice-noodles': 'rice noodle, flat rice noodle, rice vermicelli, rice vermicelli noodle, vermicelli rice noodle, rice stick noodle, thin rice noodle, wide rice noodle, thick rice noodle',
  rice: 'rice, long grain rice, long grain white rice, white rice, white long grain rice, basmati rice, white basmati rice, basmati, jasmine rice, easy cook rice, easy cook long grain rice, thai jasmine rice',
  'brown-rice': 'brown rice, long grain brown rice, brown basmati rice, brown long grain rice', 'risotto-rice': 'arborio rice, risotto rice, arborio, carnaroli rice, arborio risotto rice',
  quinoa: 'quinoa, white quinoa', couscous: 'couscous, plain couscous', bulgur: 'bulgur, bulgur wheat, bulghur wheat, bulgar wheat, bulghur',
  'red-lentils': 'red lentil, split red lentil, red split lentil', 'green-lentils': 'green lentil',
  'canned-chickpeas': 'chickpea, chick pea, garbanzo bean, garbanzo, cooked chickpea, chickpea in water',
  'canned-black-beans': 'black bean, cooked black bean, black bean in water', 'canned-kidney-beans': 'kidney bean, red kidney bean, cooked kidney bean, dark red kidney bean, light red kidney bean, kidney bean in water',
  'canned-white-beans': 'cannellini bean, white bean, cooked cannellini bean, white kidney bean, cannellini bean in water',
  'canned-tomatoes': 'crushed tomato, peeled plum tomato, whole peeled tomato, whole peeled plum tomato, whole plum tomato, san marzano tomato, whole san marzano tomato, ' +
    'fire roasted tomato, fire roasted diced tomato, fire roasted crushed tomato, tomato in juice, chopped tomato in juice, chopped tomato in tomato juice, whole tomato, petite diced tomato, diced tomato in juice, plum tomato in juice',
  passata: 'passata, tomato passata, sieved tomato, passata sauce', 'tomato-paste': 'tomato paste, tomato puree, tomato concentrate, double concentrated tomato paste, double concentrate tomato puree, sun ripened tomato paste',
  'coconut-milk': 'coconut milk, full fat coconut milk, light coconut milk, lite coconut milk, low fat coconut milk, reduced fat coconut milk, half fat coconut milk',
  'peanut-butter': 'peanut butter, smooth peanut butter, crunchy peanut butter, creamy peanut butter, natural peanut butter, chunky peanut butter, creamy natural peanut butter, natural creamy peanut butter',
  cashews: 'cashew, cashew nut, roasted cashew, roasted cashew nut', peanuts: 'peanut, roasted peanut, dry roasted peanut',
  almonds: 'flaked almond, sliced almond, slivered almond, almond flake, ~almond, ~whole almond, ~blanched almond',
  tortilla: 'flour tortilla, tortilla wrap, flour tortilla wrap, soft flour tortilla, plain tortilla wrap, wheat tortilla, white flour tortilla, 8 inch flour tortilla, 10 inch flour tortilla, 6 inch flour tortilla',
  'corn-tortilla': 'corn tortilla, yellow corn tortilla, white corn tortilla, soft corn tortilla, 6 inch corn tortilla', pitta: 'pitta, pita, pitta bread, pita bread, white pitta bread, pita round, pita pocket',
  naan: 'naan, naan bread, plain naan bread, plain naan, nan bread', 'burger-bun': 'burger bun, hamburger bun, white burger bun',
  'crusty-bread': 'crusty bread, crusty white bread, crusty loaf, crusty white loaf', breadcrumbs: 'breadcrumb, bread crumb, panko, panko breadcrumb, panko bread crumb, white breadcrumb, plain breadcrumb, plain bread crumb',
  flour: 'flour, plain flour, all purpose flour, ap flour, white flour, plain white flour, unbleached all purpose flour, plain all purpose flour, unbleached flour, wheat flour',
  cornstarch: 'cornstarch, corn starch, cornflour', sugar: 'sugar, white sugar, caster sugar, castor sugar, granulated sugar, white granulated sugar, golden caster sugar, superfine sugar, white caster sugar, cane sugar',
  honey: 'honey, runny honey, clear honey, liquid honey', 'maple-syrup': 'maple syrup',
  'olive-oil': 'olive oil, extra virgin olive oil, virgin olive oil, light olive oil, evoo, mild olive oil',
  'vegetable-oil': 'vegetable oil, sunflower oil, canola oil, rapeseed oil, neutral oil, neutral cooking oil, cooking oil, flavourless oil, flavorless oil, neutral flavored oil, ~oil, ~grapeseed oil, light vegetable oil',
  'sesame-oil': 'sesame oil, toasted sesame oil, dark sesame oil, asian sesame oil, asian toasted sesame oil, roasted sesame oil', 'soy-sauce': 'soy sauce, light soy sauce, dark soy sauce, soya sauce',
  tamari: 'tamari, tamari sauce, tamari soy sauce, gluten free soy sauce, gluten free tamari', 'fish-sauce': 'fish sauce, thai fish sauce, nam pla, asian fish sauce',
  vinegar: 'white wine vinegar, cider vinegar, apple cider vinegar', balsamic: 'balsamic vinegar, balsamic',
  mustard: 'dijon mustard, dijon, smooth dijon mustard, ~mustard', mayo: 'mayonnaise, mayo, light mayonnaise, light mayo, full fat mayonnaise',
  worcestershire: 'worcestershire sauce, worcester sauce, worcestershire', 'hot-sauce': 'hot sauce, ~tabasco, ~tabasco sauce, hot pepper sauce',
  'curry-paste': 'curry paste, medium curry paste', 'thai-paste': 'thai red curry paste, red curry paste, red thai curry paste, thai red paste',
  harissa: 'harissa, harissa paste, rose harissa, rose harissa paste', pesto: 'pesto, basil pesto, green pesto, pesto sauce, basil pesto sauce, pesto genovese',
  tahini: 'tahini, tahini paste, light tahini', miso: 'miso, miso paste, white miso, white miso paste', gochujang: 'gochujang, gochujang paste, korean chilli paste gochujang',
  salsa: 'salsa, tomato salsa, red salsa, mild salsa, medium salsa, chunky salsa', olives: 'olive, black olive, green olive, kalamata olive, mixed olive, pitted olive', capers: 'caper, caper in brine, baby caper, nonpareil caper',
  'sundried-tomato': 'sundried tomato, sundried tomato in oil, sundried tomato in olive oil, oil packed sundried tomato',
  'stock-veg': 'vegetable stock, vegetable broth, vegetable stock cube, vegetable bouillon cube, vegetable bouillon, vegetable bouillon powder, vegetable stock powder, veg stock, veg stock cube, veggie stock, veggie broth, vegetable stock pot',
  'stock-chicken': 'chicken stock, chicken broth, chicken stock cube, chicken bouillon cube, chicken bouillon, chicken bouillon powder, chicken stock powder, chicken stock pot, chicken bouillon granule',
  'stock-beef': 'beef stock, beef broth, beef stock cube, beef bouillon cube, beef bouillon, beef bouillon powder, beef stock pot, beef bouillon granule',
  salt: 'salt, sea salt, kosher salt, table salt, flaky sea salt, sea salt flake, fine sea salt, fine salt, coarse salt, coarse sea salt, flaky salt, coarse kosher salt, maldon salt, maldon sea salt',
  'black-pepper': 'black pepper, pepper, ground black pepper, ground pepper, black peppercorn, whole black peppercorn, coarse black pepper, coarse ground black pepper, cracked black pepper',
  cumin: 'cumin, ground cumin, cumin powder', 'coriander-ground': 'ground coriander, coriander powder, ground coriander seed',
  paprika: 'smoked paprika, sweet smoked paprika, ~paprika, ~sweet paprika, ~paprika powder, spanish smoked paprika, ~hungarian paprika', 'chili-powder': 'chilli powder, mild chilli powder, ground chilli powder',
  'chili-flakes': 'chilli flake, red chilli flake, red pepper flake, crushed red pepper, crushed red pepper flake, crushed chilli flake, crushed chilli, hot pepper flake',
  oregano: 'oregano', thyme: 'thyme', rosemary: 'rosemary', turmeric: 'turmeric, ground turmeric, turmeric powder', 'garam-masala': 'garam masala, garam masala powder',
  cinnamon: 'cinnamon, ground cinnamon, cinnamon powder', bay: 'bay leaf, bay', 'sesame-seeds': 'sesame seed, white sesame seed, black sesame seed',
  water: 'water, tap water, ice water, iced water, lukewarm water, ice cold water, pasta water, pasta cooking water, reserved pasta water, cooking water',
};
// The catalogue's own names that are too loose to use as a synonym (tin or fresh cannot be told apart).
const NOT_A_NAME = new Set(['chopped tomato']);

const words = (s) => new Set(s.split(/\s+/));
// Never change what the thing is, so they can be ignored.
const NEUTRAL = words(`large small medium big xl jumbo lean organic ripe good quality best boneless skinless trimmed peeled unpeeled deseeded seeded
  deveined pitted stoned cored raw uncooked washed rinsed drained unsalted salted reduced low sodium salt-reduced heaped heaping level rounded packed loosely tightly
  freshly finely roughly coarsely thinly thickly lightly very cold warm chilled softened melted optional homemade shopbought storebought of the a an
  some more extra additional real pure free-range freerange cleaned long thick thin nice your favourite favorite generous scant approximately about approx rindless british plump scrubbed squeezed`);
// How it is cut. Ignored too, but remembered, because "minced beef" and "chopped tomatoes" mean something specific.
const PREP = words('chopped sliced diced minced grated shredded crushed cubed halved quartered torn crumbled julienned beaten toasted sifted shaved cracked picked separated cut bashed whisked');
const STATE = { fresh: 'fresh', dried: 'dried', dry: 'dried', frozen: 'frozen', thawed: 'frozen', defrosted: 'frozen', canned: 'canned', tinned: 'canned', jarred: 'jarred' };
// In a remark ("milk (almond)", "chickpeas, soaked overnight") these mean the item is not the plain thing we know.
const ALERT = new RegExp('\\b(vegan|vegetarian|veggie|meat ?free|meatless|plant ?based|non ?dairy|(dairy|gluten|wheat|egg|nut|lactose|soy|soya|sugar) free|free from|substitute|alternative|' +
  'imitation|mock|soaked|powder|powdered|pickled|preserved|candied|smoked|almond|oat|soy|soya|coconut|cashew|hazelnut|hemp|peanut|sesame|goat|sheep|buttermilk|' +
  'wholemeal|whole ?wheat|wholegrain|whole ?grain|spelt|buckwheat|rye|chickpea|self ?raising|self ?rising|ground|mince|sweetened|flavou?red|bone in|yolks?|whites?|lamb|venison|quorn|seitan|jackfruit)\\b');

const HERBS = new Set(['cilantro', 'parsley', 'basil', 'mint', 'dill']);
const STOCK = new Set(['stock-veg', 'stock-chicken', 'stock-beef']);
const BEANS = new Set(['canned-chickpeas', 'canned-black-beans', 'canned-kidney-beans', 'canned-white-beans']);
const CAN_OK = new Set([...BEANS, 'canned-tuna', 'canned-tomatoes', 'coconut-milk', 'tomato-paste', 'olives', ...STOCK]);
const DRIED_OK = new Set(['spaghetti', 'penne', 'orzo', 'gf-pasta', 'egg-noodles', 'rice-noodles', 'rice', 'brown-rice', 'risotto-rice', 'quinoa', 'red-lentils', 'green-lentils', 'breadcrumbs']);
const FRESH_OK = new Set(['mozzarella', 'feta', 'paneer', 'halloumi', 'parmesan', 'tofu', 'tempeh', 'fresh-pasta-gnocchi', 'egg', 'milk', 'heavy-cream', 'butter', 'greek-yogurt', 'pesto', 'salsa', 'black-pepper', 'water']);
const GRAINS = new Set(['rice', 'brown-rice', 'risotto-rice', 'quinoa', 'couscous', 'bulgur', 'red-lentils', 'green-lentils']);
const HOT_OK = new Set(['water', 'milk', ...STOCK]);

// Rough cup and piece weights (g) for items whose catalogue entry has none.
const CUP = { onion: 150, 'red-onion': 150, garlic: 192, ginger: 96, 'spring-onion': 60, leek: 90, shallot: 160, potato: 150, 'sweet-potato': 133, avocado: 150, apple: 120, chilli: 144,
  'canned-chickpeas': 165, 'canned-black-beans': 175, 'canned-kidney-beans': 177, 'canned-white-beans': 180, tofu: 250, paneer: 130, halloumi: 130, penne: 100, 'gf-pasta': 100, orzo: 190,
  'fresh-pasta-gnocchi': 150, asparagus: 135, shrimp: 150, 'ground-beef': 225, 'ground-pork': 225, 'ground-turkey': 225, 'canned-tuna': 150, 'crusty-bread': 40, chorizo: 130, bacon: 130 };
const EACH = { 'egg-noodles': 60, 'rice-noodles': 50, mushroom: 18, 'cherry-tomato': 15, shrimp: 15, 'green-beans': 6, olives: 4, 'sundried-tomato': 8, chorizo: 225 };
const LEAF = { bay: 0.2, basil: 0.5, mint: 0.3, cilantro: 0.2, parsley: 0.2, lettuce: 20, spinach: 2, kale: 20 };
const SLICE = { 'crusty-bread': 40, bacon: 25, cheddar: 20, mozzarella: 20, halloumi: 25, ginger: 3, lemon: 8, lime: 7, tomato: 20, cucumber: 8, onion: 15, 'red-onion': 15 };

/* ---------- text ---------- */

const FRACTIONS = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅐': '1/7', '⅑': '1/9', '⅒': '1/10', '⅓': '1/3', '⅔': '2/3', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' };

const str = (v) => (v === null || v === undefined ? '' : String(v)).replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();
const stripBullet = (s) => s.replace(/^\s*(?:\[[ xX]?\]|[•·●○▪▫■□▢☐☑✓✔◦‣⁃∙*]|[-–—](?=\s|\D))+\s*/, '');

function clean(line) {
  let s = stripBullet(str(line)).replace(/\*\*|__/g, '');
  s = s.replace(/(\d+(?:[-\s]*\d+\/\d+)?)\s*T(?=[\s.]|$)/g, '$1 tbsp').replace(/(\d+(?:[-\s]*\d+\/\d+)?)\s*t(?=[\s.])/g, '$1 tsp');
  s = s.replace(/[¼½¾⅐-⅞]/g, (ch) => (FRACTIONS[ch] ? ` ${FRACTIONS[ch]} ` : ch)).replace(/[\u2044\u2215]/g, '/');
  s = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[’‘`´']/g, '').replace(/[″“”"]/g, ' inch ').replace(/×/g, ' x ').replace(/[[{]/g, '(').replace(/[\]}]/g, ')');
  s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d{1,2})(?=\s*(?:kg|l|g|ml|lit|cup)\b)/g, '$1.$2').replace(/[®™]/g, '');
  s = s.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').replace(/ ,/g, ',');
  return s.trim();
}

const KEEP_S = words('couscous asparagus hummus molasses swiss citrus haas hass watercress pois maldives');
function singular(w) {
  if (w.length < 4 || KEEP_S.has(w) || /(ss|us|is)$/.test(w)) return w;
  if (w === 'leaves' || w === 'loaves' || w === 'halves') return w.slice(0, -3) + 'f';
  if (/(chill?ies|chill?is|chiles)$/.test(w)) return 'chilli';
  if (/(to|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (/(rr|nch)ies$/.test(w)) return w.slice(0, -3) + 'y';
  return w.endsWith('s') ? w.slice(0, -1) : w;
}
function tokens(phrase) {
  return phrase.replace(/\bsun[- ]?dried\b/g, 'sundried').replace(/\bfree[- ]range\b/g, 'freerange').replace(/\b(shop|store)[- ]bought\b/g, 'shopbought')
    .replace(/\bbread crumbs?\b/g, 'breadcrumb').replace(/\b(low|reduced)[- ](salt|sodium)\b|\bno added salt\b|\bno salt added\b/g, ' ')
    .replace(/\b\d{1,2}\s?%\s(?:lean|fat)(?!\s*(?:greek|yog|milk))\b/g, ' ').replace(/\b(\d{2})\/(\d{1,2})\b/g, (m, a, b) => (+a + +b === 100 ? ' ' : m))
    .replace(/[^a-z0-9%/ ]+/g, ' ').split(/[\s]+/).filter(Boolean)
    .map((w) => singular(w)).map((w) => ({ chili: 'chilli', chile: 'chilli', chilly: 'chilli', half: 'half', yoghurt: 'yogurt', yoghourt: 'yogurt', leave: 'leaf', filet: 'fillet' }[w] || w));
}

/* ---------- index ---------- */

const cache = new WeakMap();
const getIng = (cat, id) => (cat.ingredients instanceof Map ? cat.ingredients.get(id) : cat.ingredients[id]);
function indexFor(cat) {
  if (cache.has(cat.ingredients)) return cache.get(cat.ingredients);
  const map = new Map();
  const add = (name, id, approx) => {
    const all = tokens(name).filter((t) => !STATE[t]);
    for (const list of [all, all.filter((t) => !NEUTRAL.has(t))]) {
      const key = list.join(' ');
      if (key && !map.has(key) && !NOT_A_NAME.has(key)) map.set(key, { id, approx });
    }
  };
  for (const [id, names] of Object.entries(NAMES)) {
    if (getIng(cat, id)) for (const n of names.split(',')) add(n.replace('~', '').trim(), id, n.includes('~'));
  }
  const all = cat.ingredients instanceof Map ? [...cat.ingredients.values()] : Object.values(cat.ingredients);
  for (const ing of all) if (!NAMES[ing.id]) add(clean(ing.name.replace(/\([^)]*\)/g, ' ')), ing.id, false); // ingredients added to the catalogue later
  cache.set(cat.ingredients, map);
  return map;
}

// Exact lookup of a phrase after dropping harmless words. Returns null when anything unexplained is left over.
function lookup(ix, phrase) {
  const states = new Set(), prep = new Set();
  const toks = tokens(phrase).filter((t) => (STATE[t] ? (states.add(STATE[t]), false) : true));
  const heat = toks.some((t) => t === 'hot' || t === 'boiling');
  const done = (hit, conf) => ({ ...hit, conf: hit.approx ? 0.65 : conf, states, prep, toks });
  const passes = [[toks, 1], [toks.filter((t) => !NEUTRAL.has(t)), 0.95]];
  for (const [list, conf] of passes) { const hit = map1(ix, list); if (hit) return done(hit, conf); }
  const core = toks.filter((t) => !NEUTRAL.has(t) && (PREP.has(t) ? (prep.add(t), false) : true));
  let hit = map1(ix, core);
  if (hit) return done(hit, 0.9);
  if (heat) {
    hit = map1(ix, core.filter((t) => t !== 'hot' && t !== 'boiling'));
    if (hit && HOT_OK.has(hit.id)) return done(hit, 0.9);
  }
  return null;
}
const map1 = (ix, list) => (list.length ? ix.get(list.join(' ')) || null : null);

/* ---------- amounts ---------- */

const NUM = '\\d+\\s*(?:and|&)?\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\.\\d+|\\d+';
const NUM_RE = new RegExp(`^(?:${NUM})`);
const WORD_NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const toNum = (s) => s.replace(/and|&/g, ' ').trim().split(/\s+/).reduce((sum, p) => { const [a, b] = p.split('/'); return sum + (b ? (+b ? a / b : 0) : +a); }, 0);

// name -> [kind, value]. kind: ml, g, cm, or u (a counted thing such as a can or a clove)
const UNITS = {};
for (const [kind, value, names] of [
  ['ml', 240, 'cup cups c'], ['ml', 15, 'tablespoon tablespoons tablespoonful tbsp tbsps tbs tbl tblsp tbsps'], ['ml', 5, 'teaspoon teaspoons teaspoonful tsp tsps'], ['ml', 10, 'dessertspoon dessertspoons dsp'],
  ['ml', 1, 'ml mls millilitre millilitres milliliter milliliters'], ['ml', 10, 'cl'], ['ml', 100, 'dl'], ['ml', 1000, 'l litre litres liter liters ltr'],
  ['ml', 473, 'pint pints pt'], ['ml', 946, 'quart quarts qt qts'], ['ml', 3785, 'gallon gallons'],
  ['g', 1, 'g gr gram grams gramme grammes gm gms'], ['g', 1000, 'kg kgs kilo kilos kilogram kilograms'], ['g', 28.35, 'oz ounce ounces ozs'], ['g', 453.6, 'lb lbs pound pounds'],
  ['cm', 1, 'cm cms centimetre centimetres centimeter centimeters'], ['cm', 2.5, 'inch inches'],
]) for (const n of names.split(' ')) UNITS[n] = [kind, value, n];
for (const [unit, names] of Object.entries({
  can: 'can cans tin tins', jar: 'jar jars', pack: 'pack packs packet packets package packages pkg pkt bag bags box boxes pouch pouches tub tubs pot pots punnet punnets container containers bottle bottles tube tubes block blocks ball balls loaf loaves',
  carton: 'carton cartons', clove: 'clove cloves', head: 'head heads bulb bulbs', bunch: 'bunch bunches', sprig: 'sprig sprigs stem stems', handful: 'handful handfuls', pinch: 'pinch pinches', dash: 'dash dashes', splash: 'splash splashes',
  drizzle: 'drizzle', glug: 'glug glugs', knob: 'knob knobs pat', slice: 'slice slices rasher rashers strip strips', leaf: 'leaf leaves', piece: 'piece pieces fillet fillets filet filets spear spears nest nests', stick: 'stick sticks stalk stalks rib ribs',
  cube: 'cube cubes', wedge: 'wedge wedges', ear: 'ear ears cob cobs', squeeze: 'squeeze', grind: 'grind grinds grinding twist twists', thumb: 'thumb thumbs',
})) for (const n of names.split(' ')) UNITS[n] = ['u', unit, n];
const CONTAINERS = new Set(['can', 'jar', 'pack', 'carton']);
const SIZE_WORDS = /^(?:(?:about|approximately|approx\.?|around|roughly|circa|heaped|heaping|level|rounded|scant|generous|good|big|large|small|medium|extra|very|fat|thumb-?sized?|thumb sized?|standard|regular|full|of|or so|~)\s+|~|whole\s+(?=heads?\b|bulbs?\b))/;

function readQty(s) {
  let m = s.match(/^(\d+)-(\d+\/\d+)/); // "1-1/2 cups" is one and a half, not a range
  if (m && +m[1] > toNum(m[2])) return { n: +m[1] + toNum(m[2]), rest: s.slice(m[0].length) };
  m = s.match(NUM_RE);
  if (m) {
    let n = toNum(m[0]), rest = s.slice(m[0].length);
    const dozen = rest.match(/^\s*dozen\b(?: of)?/);
    if (dozen) return { n: n * 12, rest: rest.slice(dozen[0].length) };
    const r = rest.match(new RegExp(`^\\s*(?:-|to|or)\\s*(${NUM})`));
    if (r && toNum(r[1]) > n) {
      const after = rest.slice(r[0].length);
      if (n <= 6 && toNum(r[1]) >= 5 && /^[\s-]*(?:oz|ounce|g|gram|ml)s?\b[\s.)-]*(?:can|tin|jar|pack|bag|carton)/.test(after)) return { n, rest: ' ' + r[1] + after }; // "1 - 14 oz can"
      n = toNum(r[1]); rest = after; // ranges use the larger amount, so the shopping list never runs short
    }
    return n > 0 ? { n, rest } : null;
  }
  m = s.match(/^(?:(half|quarter)(?: of)?(?: an?)?|(an?|one)? ?half(?: an?)?|(an?)? ?couple(?: of)?|(an?)? ?few|(an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve)(?: (dozen))?|dozen)\s+/);
  if (!m) return null;
  let n = m[1] === 'quarter' ? 0.25 : m[5] ? WORD_NUM[m[5]] * (m[6] ? 12 : 1) : /half/.test(m[0]) ? 0.5 : /couple/.test(m[0]) ? 2 : /few/.test(m[0]) ? 3 : 12;
  const r = m[5] && s.slice(m[0].length).match(/^(?:to|or) (two|three|four|five|six|seven|eight|nine|ten|twelve)\s+/);
  if (r) return { n: WORD_NUM[r[1]], rest: s.slice(m[0].length + r[0].length) };
  return { n, rest: s.slice(m[0].length) };
}
function readUnit(s) {
  const t = s.replace(/^[\s-]+/, '');
  let m = t.match(/^(?:fl\.?|fluid)\s*(?:oz|ounces?)\b\.?/);
  if (m) return { kind: 'ml', v: 29.57, word: 'floz', rest: t.slice(m[0].length) };
  m = t.match(/^([a-z]+)\b\.?/);
  const u = m && Object.prototype.hasOwnProperty.call(UNITS, m[1]) ? UNITS[m[1]] : null;
  return u ? { kind: u[0], v: u[1], word: u[2], rest: t.slice(m[0].length) } : null;
}
// "400g", "14.5 oz", "about 6 oz each" -> grams or ml. Used for sizes in brackets and remarks; must be the whole text.
function wholeAmount(text) {
  let s = text.trim().replace(/^(?:about|approximately|approx\.?|around|roughly|~|or|total(?: weight)?|weighing|each)\s*/g, '').replace(/^(?:about|approximately|approx\.?|~)\s*/, '');
  const q = readQty(s); if (!q) return null;
  const u = readUnit(q.rest); if (!u || (u.kind !== 'g' && u.kind !== 'ml' && u.kind !== 'cm')) return null;
  const rest = u.rest.trim().replace(/^[/,;]\s*[\d. ]+\s*(?:lb|oz|g|ml|fl oz|cups?|pounds?|ounces?)s?\b/, '').trim();
  if (!/^(?:each|per \w+|apiece|in total|total|altogether|drained(?: weight)?|net|size|total weight)?$/.test(rest)) return null;
  return { kind: u.kind, v: q.n * u.v, each: /^(each|per |apiece)/.test(rest) || /\beach\b/.test(text), total: /total|altogether/.test(text), drained: /drained/.test(rest) };
}

// Reads the amount at the start of a line: {n, kind, v, unit, size, override, factor, rest}
function readAmount(text) {
  let s = text, factor = 1;
  const a = { n: null, kind: null, v: 0, unit: null, word: null, size: null, override: null, factor: 1, sized: '', rest: text };
  const skip = () => { let m; while ((m = s.match(SIZE_WORDS))) { const w = m[0].trim(); if (/large|big|generous/.test(w)) { factor = 1.25; a.sized = 'large'; } if (w === 'small') { factor = 0.7; a.sized = 'small'; } if (/^thumb/.test(w)) a.thumb = true; s = s.slice(m[0].length); } };
  const lead = s.replace(/^(?:about|approximately|approx\.?|around|roughly|~)\s*/, '');
  const q = readQty(lead);
  if (!q) {
    skip();
    const u = readUnit(s); // "handful of spinach", "pinch salt"
    if (u && u.kind === 'u' && /^\s+\S/.test(u.rest) && !['clove', 'leaf', 'cube', 'stick', 'piece', 'thumb', 'ear', 'head'].includes(u.v)) {
      Object.assign(a, { n: 1, kind: 'u', unit: u.v, word: u.word, factor, rest: u.rest.replace(/^\s+of\b/, '').trim() });
    }
    return a;
  }
  a.n = q.n; s = q.rest.trim();
  const times = s.match(/^x\s*(?=[\d.])/) || (new RegExp(`^(?:${NUM})[\\s-]*(?:oz|ounces?|g|grams?|kg|ml|lbs?|pounds?|l|fl oz|inch|cm)\\b`).test(s) ? [''] : null);
  if (times) { // "2 x 400g tins", "1 14-oz can"
    const q2 = readQty(s.slice(times[0].length)), u2 = q2 && readUnit(q2.rest);
    if (u2 && u2.kind !== 'u') { a.size = { kind: u2.kind, v: q2.n * u2.v }; s = u2.rest.trim().replace(new RegExp(`^/\\s*(?:${NUM})[\\s-]*(?:oz|g|lb|ml|fl oz)\\b\\.?\\s*`), ''); }
  } else s = s.replace(/^x\s+/, '');
  let m = s.match(/^\(([^)]*)\)\s*/); // "2 (14 oz) cans"
  if (m) { const w = wholeAmount(m[1].replace(/-/g, ' ')); if (w) { a.size = w; s = s.slice(m[0].length); } }
  skip();
  const u = readUnit(s);
  if (u && !(u.word === 'c' && !/^\s/.test(u.rest) && u.rest)) {
    a.kind = u.kind; a.v = u.v; a.word = u.word; if (u.kind === 'u') a.unit = u.v;
    s = u.rest.trim();
    if (u.kind !== 'u') {
      const r = s.match(new RegExp(`^(?:-|to)\\s*(${NUM})\\s*${u.word}\\b\\.?`)); // "500g-600g"
      if (r) { a.n = Math.max(a.n, toNum(r[1])); s = s.slice(r[0].length).trim(); }
      for (let again = true; again;) { // "/1lb", "1 lb 4 oz", "1 cup plus 2 tbsp"
        again = false;
        const alt = s.match(new RegExp(`^[/|]\\s*(?:about\\s*)?((?:${NUM})[\\s-]*(?:fl oz|[a-z]+))\\b\\.?(?:\\s*\\d+\\s*oz\\b)?`)), aw = alt && wholeAmount(alt[1]);
        if (aw) { if (a.kind === 'ml' && aw.kind === 'g') a.override = aw.v; s = s.slice(alt[0].length).trim(); again = true; continue; }
        const plus = s.match(new RegExp(`^(?:(?:\\+|plus|and|&)\\s*)?(?=${NUM})`)), q3 = plus && readQty(s.slice(plus[0].length)), u3 = q3 && readUnit(q3.rest);
        if (u3 && u3.kind === a.kind && (plus[0] || u3.v < a.v)) { a.n = (a.n * a.v + q3.n * u3.v) / a.v; s = u3.rest.trim(); again = true; }
      }
    }
    m = s.match(/^\(([^)]*)\)\s*/); // "1 can (14 oz)", "1 cup (125g)"
    const w = m && wholeAmount(m[1].replace(/-/g, ' '));
    if (w) {
      s = s.slice(m[0].length);
      if (a.kind === 'u' && !w.total) a.size = a.size || w; else if (w.kind === 'g' && a.kind !== 'g') a.override = w.v;
    }
    skip();
    if (a.kind === 'cm') { // "2-inch piece of ginger"
      m = s.match(/^(?:long\s+)?(?:piece|knob|chunk|thumb|slice|length)s?\b/);
      if (m) s = s.slice(m[0].length).trim();
    } else if (a.kind === 'g' || a.kind === 'ml') { // "400g tin", "250g pack"
      const c = readUnit(s);
      if (c && c.kind === 'u' && CONTAINERS.has(c.v)) { a.size = { kind: a.kind, v: a.n * a.v }; a.n = 1; a.kind = 'u'; a.unit = c.v; a.word = c.word; s = c.rest.trim(); }
    } else if (a.unit === 'thumb') s = s.replace(/^-?sized?\s*/, '').replace(/^(?:piece|knob|chunk)\b\s*/, '');
  }
  if (a.thumb) a.unit = 'thumb';
  a.factor = factor;
  a.rest = s.replace(/^[\s.,:;-]*(?:of\b)?\s*/, '');
  return a;
}

function gramsOf(cat, id, a, look) {
  const ing = getIng(cat, id), pack = ing.pack.g;
  if (a.n === null) return null;
  const spoon = a.kind === 'ml' && a.v !== 1 && a.v !== 10 && a.v !== 100 && a.v !== 1000;
  const cup = ing.cupG || CUP[id];
  const ml = (v, metric) => {
    if (STOCK.has(id)) return look.toks.some((t) => /^(cube|powder|granule|bouillon)$/.test(t)) && v < 60 ? v : v * 0.02; // one 10 g cube makes 500 ml
    if (id === 'lemon') return look.juice === 'zest' ? v * 4 : v * 4 / 3; // a 60 g lemon gives about 45 ml juice or 15 ml zest
    if (id === 'lime') return look.juice === 'zest' ? v * 5 : v * 5 / 3;
    if (!cup) return ['tomato', 'cherry-tomato'].includes(id) ? v * 0.75 : null;
    return metric && cup >= 230 && cup <= 262 ? v : v * cup / 240;
  };
  const sizeG = (z) => (z.kind === 'g' ? z.v : z.kind === 'ml' ? ml(z.v, true) : null);
  if (STOCK.has(id) && a.unit !== 'cube') {
    const z = a.size ? a.size.v : a.kind === 'g' ? a.v : 0;
    if (a.unit === 'can' || a.unit === 'carton' || (a.size && z >= 100)) return a.n * (z || (a.unit === 'can' ? 430 : 950)) * 0.02;
    if (a.kind === 'g') return a.n * a.v >= 100 ? a.n * a.v * 0.02 : a.n * a.v;
    if (a.unit && a.unit !== 'piece') return a.unit === 'pack' ? (/pot/.test(a.word) ? a.n * 10 : a.n * pack) : null;
  }
  if (a.unit === 'can' || (CAN_OK.has(id) && a.size && CONTAINERS.has(a.unit))) { // stated can sizes are snapped to ours so 15 oz does not become two cans
    const z = a.size ? a.size.v : a.sized === 'large' && id === 'canned-tomatoes' ? 800 : 0;
    if (!z) return a.n * pack;
    if (BEANS.has(id)) return a.n * (a.size.drained ? z : z >= 370 && z <= 445 ? pack : z * 0.6);
    if (id === 'canned-tuna') return a.n * (z < 165 ? pack : z * 0.7);
    const cans = z / pack;
    return a.n * (Math.round(cans) >= 1 && Math.abs(cans - Math.round(cans)) < 0.08 * Math.round(cans) ? Math.round(cans) * pack : z);
  }
  if (a.override) return a.override;
  if (a.size && a.size.kind !== 'cm') { const g = sizeG(a.size); return g ? a.n * g : null; }
  if (a.kind === 'g') {
    const g = a.n * a.v;
    return BEANS.has(id) && g % 400 === 0 && !look.toks.includes('cooked') ? g * 0.6 : g; // "400g chickpeas" is a tin's label weight
  }
  if (a.word === 'pint' || a.word === 'pints') if (ing.aisle === 'produce') return a.n * 300;
  if (a.kind === 'ml') return ml(a.n * a.v, !spoon);
  if (a.kind === 'cm') return id === 'ginger' ? a.n * a.v * 6 : null;
  const piece = ing.piece ? ing.piece.g : EACH[id];
  const f = (id === 'egg' || ing.aisle !== 'produce') ? 1 : a.factor;
  switch (a.unit) {
    case null: case 'piece': case 'cube':
      if (id === 'potato' && look.toks.some((t) => t === 'baby' || t === 'new')) return a.n * 45;
      if (a.unit === 'piece' && id === 'ginger') return a.n * 20;
      if (piece) {
        if (look.juice === 'wedge') return a.n * 10;
        return a.n * piece * f;
      }
      return /^(block|ball|wedge|bulb|ring)$/.test(ing.pack.label) ? a.n * pack : null;
    case 'pack': case 'jar': case 'carton': return a.n * pack;
    case 'clove': return id === 'garlic' ? a.n * 4 : null;
    case 'head': return a.n * (id === 'garlic' ? 50 : id === 'celery' ? 400 : piece || pack);
    case 'bunch': return a.n * (HERBS.has(id) || id === 'spring-onion' || id === 'asparagus' ? pack : ing.aisle === 'produce' ? Math.min(pack, 200) : NaN) * f || null;
    case 'sprig': return a.n * 1;
    case 'handful': return a.n * (HERBS.has(id) ? 10 : 30) * f;
    case 'pinch': case 'grind': return a.n * Math.max(0.2, (cup || 100) / 768);
    case 'dash': return ml(a.n * 0.6);
    case 'splash': case 'glug': case 'drizzle': return ml(a.n * 15);
    case 'knob': return a.n * 15;
    case 'thumb': return id === 'ginger' ? a.n * 20 : null;
    case 'slice': return SLICE[id] ? a.n * SLICE[id] : null;
    case 'leaf': return LEAF[id] ? a.n * LEAF[id] : null;
    case 'stick': return id === 'butter' ? a.n * 113 : id === 'celery' ? a.n * 45 : null;
    case 'wedge': return id === 'lemon' || id === 'lime' ? a.n * 10 : id === 'parmesan' ? a.n * pack : piece ? a.n * piece / 6 : null;
    case 'squeeze': return id === 'lemon' || id === 'lime' ? a.n * 15 : null;
    default: return null;
  }
}

/* ---------- one line ---------- */

const CUT = /\s(?=(?:for (?!stewing)|to (?:serve|garnish|taste|finish|top|decorate|drizzle|sprinkle|fry|cook|grease|coat|season|dust|brush)|plus |\+ |at room|cut |as needed|as required|if |such as|like |from |per |about |approx|each\b|split |juice only|juiced|zested|drained|rinsed|roughly |finely (?:chopped|sliced|diced|grated)\b|thinly sliced|coarsely |peeled and|peeled,|deseeded and|stems |stalks |leaves (?:only|picked|torn)|skin (?:on|removed)|in (?:water|brine|salted water|juice)\b))/;
const TINY = new Set(['pinch', 'grind', 'dash']);
const FRESH_UNITS = new Set(['sprig', 'bunch', 'handful', 'leaf', 'stick', 'head', 'ear', 'knob', 'thumb']);

const COUNT_REMARK = /^(?:juic|zest|cut|slic|chop|dic|halv|quarter|grat|minc|crush|peel|left|whole|for|to|more|extra|reserved|finely|roughly|thinly|each|of|half|in)/;
const ONE_WORD_OK = words('optional each separately divided whole total juice zest garnish rinse left torn beaten overnight inside skin');

const none = (line) => ({ id: null, g: null, line, confidence: 0 });
const tidyG = (g) => (g === null || !Number.isFinite(g) || g <= 0 ? null : g < 10 ? Math.max(0.1, Math.round(g * 10) / 10) : Math.round(g));

function splitTop(s) { // brackets and commas -> {head, remarks[]}
  const remarks = [];
  let head = s.replace(/\(([^)]*)\)?/g, (_, inner) => { remarks.push({ text: inner.trim(), paren: true }); return ' '; });
  const parts = head.split(/\s*[,;]\s*|\s+-\s+|:\s+/);
  head = parts.shift();
  for (const p of parts) if (p.trim()) remarks.push({ text: p.trim() });
  const cut = ` ${head.trim()}`.match(CUT);
  if (cut && cut.index > 0) { const h = ` ${head.trim()}`; remarks.unshift({ text: h.slice(cut.index).trim() }); head = h.slice(0, cut.index); }
  return { head: head.replace(/\s+/g, ' ').replace(/[\s.]+$/, '').trim(), remarks };
}

// The sense check: right word, but does the amount, tin or state fit this product? Returns an id, or null when unsure.
function sensible(cat, look, a, remarks) {
  let { id } = look;
  const { states, prep, toks } = look, ing = getIng(cat, id), aisle = ing.aisle;
  const canned = a.unit === 'can' || states.has('canned');
  const spoon = a.kind === 'ml' && (a.v === 5 || a.v === 15 || a.v === 10), counted = a.n !== null && (a.kind === null || a.unit === 'piece');
  const said = remarks.map((r) => r.text).join(' ; ');
  if (a.kind === 'cm' && id !== 'ginger') return null; // "1-inch thick chops" is not an amount
  if (id === 'tomato' || (id === 'canned-tomatoes' && states.has('fresh'))) {
    if (canned) return 'canned-tomatoes';
    if (prep.has('crushed') && !states.has('fresh')) return 'canned-tomatoes';
    if ((prep.has('chopped') || prep.has('diced')) && !states.has('fresh') && !counted && !toks.some((t) => /ripe|vine|large|roma|beef/.test(t))) {
      const g = a.kind === 'g' ? a.n * a.v : 0;
      return (g >= 390 && g <= 412) || (g >= 780 && g <= 824) ? 'canned-tomatoes' : null;
    }
    id = 'tomato';
  }
  if (canned && !CAN_OK.has(id)) return null;
  if ((a.unit === 'jar' || states.has('jarred')) && aisle !== 'pantry' && aisle !== 'spices') return null;
  if (states.has('dried') && (HERBS.has(id) || (aisle !== 'spices' && !DRIED_OK.has(id)))) return null;
  if (states.has('fresh') && !FRESH_OK.has(id) && !['produce', 'meat', 'fish', 'bakery'].includes(aisle)) return null;
  if (states.has('frozen') && !['frozen', 'meat', 'fish'].includes(aisle)) return null;
  if (prep.has('minced') && ['meat', 'fish', 'chilled'].includes(aisle)) return null;
  if (prep.has('shredded') && aisle === 'meat') return null; // cooked meat weighs less
  if (aisle === 'spices' && FRESH_UNITS.has(a.unit) && !(id === 'bay')) return null; // "4 sprigs thyme" is the fresh herb
  if (a.unit === 'stick' && id !== 'butter' && id !== 'celery') return null;
  if (a.unit === 'ear' || (id === 'corn' && counted)) return null;
  if (a.unit === 'clove' && id !== 'garlic') return null;
  if (a.unit === 'leaf' && !LEAF[id]) return null; // lime leaves, celery leaves
  if (a.unit === 'thumb' && id !== 'ginger') return null;
  if (id === 'canned-tuna' && !canned && !/\b(brine|water)\b/.test(said + ' ' + toks.join(' '))) return null;
  if (id === 'egg' && (a.kind === 'ml' || CONTAINERS.has(a.unit)) && toks.some((t) => t === 'white' || t === 'yolk')) return null;
  if (id === 'cilantro' && toks.includes('coriander') && !toks.includes('leaf') && !states.has('fresh') && !prep.has('chopped') && !/chop|fresh|garnish|serve|leaves|torn|stalk/.test(said) && (a.n === null || a.kind === 'ml' || TINY.has(a.unit))) return null;
  if (HERBS.has(id) && a.kind === 'ml' && a.v === 5 && !states.has('fresh') && !prep.size && !/chop|fresh|torn/.test(said)) return null;
  if (id === 'ginger' && (spoon || TINY.has(a.unit)) && !states.has('fresh') && !prep.size && !/grat|minc|chop|peel|fresh/.test(said) && !toks.includes('root')) return null;
  if (id === 'chilli' && (spoon || TINY.has(a.unit)) && !prep.size && !states.has('fresh') && !/chop|slic|minc|dice/.test(said)) return null;
  const key = toks.filter((t) => !NEUTRAL.has(t) && !PREP.has(t)).join(' ');
  if (key === 'pepper' && (counted || a.kind === 'g')) return 'bell-pepper';
  if (id === 'bell-pepper' && key === 'red pepper' && (spoon || TINY.has(a.unit) || a.n === null)) return null;
  if (id === 'black-pepper' && counted) return null;
  if (id === 'tomato-paste' && toks.includes('puree') && !spoon && !(a.kind === 'g' && a.n * a.v <= 100) && a.word !== 'tube' && a.word !== 'tubes') return null; // US "tomato puree" is a sauce
  if ((GRAINS.has(id) || id.startsWith('chicken-') || id === 'shrimp') && /\b(?:cooked|leftover)\b(?! (?:according|as|per|to))/.test(said.replace(/\bun ?cooked|\bor\b.*/g, ''))) return null;
  if (aisle === 'produce' && /\b(?:frozen|thawed|defrosted)\b/.test(said.replace(/\bor\b.*/, ''))) return null;
  if (remarks.some((r) => /^(?:dried|dry)\b(?! well| off)/.test(r.text)) && (HERBS.has(id) || !(aisle === 'spices' || DRIED_OK.has(id)))) return null;
  if (aisle === 'spices' && id !== 'bay' && id !== 'black-pepper' && remarks.some((r) => /^fresh(?! ?ly)\b/.test(r.text))) return null;
  return id;
}

function resolve(ix, phrase) {
  const p = phrase.replace(/\s+/g, ' ').trim();
  if (!p) return null;
  const direct = lookup(ix, p);
  if (direct) return direct;
  if (/\band\/or\b/.test(p)) return null;
  const alts = p.split(/\s+or\s+|\s*\/\s*/); // "cilantro/coriander", "cod or haddock fillets": fine only when both are the same thing
  if (alts.length > 1 && alts.every(Boolean)) {
    const last = alts[alts.length - 1].split(' ').pop();
    const hits = alts.map((x) => lookup(ix, x) || lookup(ix, `${x} ${last}`));
    if (hits.every((h) => h && h.id === hits[0].id)) return { ...hits[0], conf: Math.min(0.85, hits[0].conf) };
  }
  return null;
}

function parseLine(cat, line) {
  const raw = str(line), fail = { ...none(raw), approx: false, note: '' };
  let s = clean(raw);
  if (!s || s.length > 400) return fail;
  const ix = indexFor(cat);
  let juice = '';
  const j = s.match(/^(?:the |some |a (?:good )?squeeze of )?(?:finely |freshly |fresh |grated |squeezed )*(juice|zest|rind)(?:\s*(?:and|&|\+)\s*(?:finely |grated )*(juice|zest|rind))?\s*(?:of|from)?\s+(.*)$/);
  if (j) { s = /^(?:\d|an?\b|half|one|two|three|four|quarter|about)/.test(j[3]) ? j[3] : `1 ${j[3]}`; juice = j[2] ? 'both' : j[1] === 'juice' ? 'juice' : 'zest'; }

  let a = readAmount(s);
  if (a.n === null) { // amount written last: "Plain flour 200g", "Onions x 2", "Chicken breast - 500 g"
    const t = s.match(new RegExp(`^([a-z][^\\d(]*?)\\s*(?:[-:,(]|\\bx)?\\s*((?:${NUM})(?:\\s*(?:-|to)\\s*(?:${NUM}))?)\\s*([a-z]+(?: oz)?)?\\.?\\)?$`));
    if (t && (!t[3] || readUnit(t[3]))) { s = `${t[2]} ${t[3] || ''} ${t[1]}`; a = readAmount(s); }
  }
  const { head, remarks } = splitTop(a.rest);

  // A size or weight in a remark: "2 onions (about 300g)", "4 fillets, 150 g each"
  const notes = [];
  for (const r of remarks) {
    const w = wholeAmount(r.text.replace(/(\d)-(?=[a-z])/g, '$1 '));
    if (w && a.n !== null && w.kind !== 'cm') {
      if (a.kind === null || a.kind === 'u') { if (!a.size && !a.override) { if (w.each || (CONTAINERS.has(a.unit) && !w.total)) a.size = w; else a.maybe = w; } }
      else if (a.kind === 'ml' && w.kind === 'g' && !a.override) a.override = w.v;
    } else notes.push(r);
  }

  let phrase = head, look = resolve(ix, phrase);
  // "garlic cloves" is a name; "thyme sprigs", "mozzarella ball", "basil leaves" may put the unit last
  if (!look && a.kind === null) {
    const m = head.match(/^(.*\S)\s+([a-z]+)$/), u = m && UNITS[m[2]];
    if (u && u[0] === 'u') { look = resolve(ix, m[1]); if (look) { a.kind = 'u'; a.unit = u[1]; a.word = u[2]; phrase = m[1]; } }
  } else if (look && a.kind === null && a.n !== null) {
    const last = head.split(' ').pop(), u = UNITS[last];
    if (u && u[0] === 'u' && ['leaf', 'wedge', 'slice', 'head', 'sprig'].includes(u[1]) && !(look.id === 'garlic' && u[1] !== 'head')) { a.kind = 'u'; a.unit = u[1]; }
    if (look.id === 'garlic' && /bulbs?$/.test(head)) { a.kind = 'u'; a.unit = 'head'; }
  }
  // lemon and lime juice / zest
  const jm = !look && head.match(/^(?:(?:freshly|fresh|finely|squeezed|grated)\s+)*(lemon|lime)s?\s+(juice|zest|rind)(?:\s+(?:and|&)\s+(juice|zest))?$/);
  if (jm) { look = lookup(ix, jm[1]); juice = jm[3] ? 'both' : jm[2] === 'juice' ? 'juice' : 'zest'; }
  if (look && (look.id === 'lemon' || look.id === 'lime')) {
    const said = notes.map((r) => r.text).join(' ');
    if (!juice) juice = /juic/.test(said) ? (/zest|rind/.test(said) ? 'both' : 'juice') : /zest|rind/.test(said) ? 'zest' : '';
    look = { ...look, juice };
  } else if (juice) return fail;

  let plus = 0;
  // Remarks can change what the thing is: "milk (almond)", "onion, red", "soy sauce, gluten-free", "1 onion, garlic and salt"
  for (const r of notes) {
    const text = r.text.replace(/\b(?:or|if|such as|like|e\.?g|preferably|ideally|i used|see note|but not|not)\b.*/, '').replace(/-/g, ' ').trim();
    const brand = r.text.replace(/\b(?:or|if|not)\b.*/, '').replace(/-/g, ' '); // "milk (I used oat)", "milk, such as almond"
    if (look && look.id !== 'egg' && brand.trim() !== text && ALERT.test(brand)) return fail;
    if (!text) continue;
    const plain = tokens(text).every((t) => NEUTRAL.has(t) || PREP.has(t) || t === 'and');
    if (!look || !plain) {
      const joined = lookup(ix, `${text} ${phrase}`);
      if (joined && (!look || joined.id !== look.id)) { look = joined; continue; }
          }
    if (!look) continue;
    if (!plain) {
      const added = /^(?:plus|\+|and)\s/.test(text), more = readAmount(text.replace(/^(?:plus|\+|and)\s+/, ''));
      if (more.n !== null) { // "1 egg + 1 yolk", "2 onions, 3 anchovies"
        const rest = ` ${more.rest}`.split(CUT)[0].trim(), egg = look.id === 'egg' && /^(?:egg )?(?:yolk|white)s?$/.test(rest);
        const same = egg || !rest || (lookup(ix, rest) || {}).id === look.id;
        if (same && added) { const g = egg ? more.n * 50 : gramsOf(cat, look.id, more, look); if (g) plus += g; } else if (!same && more.kind !== 'cm' && !COUNT_REMARK.test(rest)
          && !tokens(rest).every((t) => NEUTRAL.has(t) || PREP.has(t) || Object.prototype.hasOwnProperty.call(UNITS, t))) return fail;
      }
      const only = tokens(text);
      if (only.length === 1 && !lookup(ix, `${text} ${phrase}`) && !lookup(ix, text) && !/(?:ed|ly|ing)$/.test(text) && !ONE_WORD_OK.has(only[0]) && !STATE[only[0]] && more.n === null) return fail; // "sugar, brown"
      for (const bit of text.replace(/^(?:plus|and|\+|with)\s+/, '').split(/\s*(?:\band\b|&|\+|\bplus\b)\s*/)) {
        const other = bit && lookup(ix, readAmount(bit).rest.replace(CUT, '|').split('|')[0].trim());
        if (other && other.id !== look.id && other.id !== 'water') return fail; // two ingredients on one line
      }
      if (ALERT.test(text) && !(look.id === 'egg' && /\b(yolk|white)s?\b/.test(text)) && !(look.id === 'black-pepper' && /ground/.test(text))) return fail;
    }
  }
  if (!look) return fail;
  const id = sensible(cat, look, a, notes);
  if (!id || !getIng(cat, id)) return fail;
  if (a.maybe) { // "(600 g)" after a count is the total, unless that would make each piece absurdly small
    const piece = getIng(cat, id).piece, each = piece && a.n > 1 && a.maybe.v / a.n < piece.g * 0.4 && !a.maybe.total;
    if (each || BEANS.has(id)) a.size = a.maybe; else a.override = a.maybe.kind === 'g' ? a.maybe.v : null;
  }
  const base = gramsOf(cat, id, a, look), g = tidyG(base && base + plus);
  const said = notes.map((r) => r.text).filter((t) => t && !/^\W*$/.test(t));
  if (look.approx) said.unshift(`recipe says ${phrase}`);
  if (juice && !said.some((t) => /juic|zest|rind/.test(t))) said.unshift(juice === 'both' ? 'zest and juice' : juice);
  return { id, g, line: raw, confidence: look.conf, approx: look.approx, note: said.join(', '), juice };
}

/** One ingredient line -> {id|null, g|null, line, confidence 0..1}. `id` is null whenever the match is not certain. Ranges use the larger amount. */
export function parseIngredientLine(cat, line) {
  const { id, g, line: raw, confidence } = parseLine(cat, line);
  return { id, g, line: raw, confidence };
}

/* ---------- pasted text -> draft ---------- */

const H_ING = /^(?:the )?(?:ingredients?(?: list)?|you(?:'?ll| will)? need|what you(?:'?ll| will)? need|shopping list)\b\s*(?:\([^)]*\))?\s*[:\-–]?\s*(.*)$/i;
const H_STEP = /^(?:the )?(?:method|directions?|instructions?|steps|preparation|how to (?:make|cook)(?: it| this)?|what to do|cooking instructions)\b\s*[:\-–]?\s*(.*)$/i;
const H_STOP = /^(?:(?:recipe |cook'?s |chef'?s )?(?:notes?|tips?)|nutrition(?:al)?(?: (?:info(?:rmation)?|facts))?|storage|equipment|did you make this.*|comments?|reviews?|related recipes)\s*:?\s*$/i;
const META = /^(?:prep(?:aration)?|cook(?:ing)?|total|active|resting|chill(?:ing)?|ready in|time|serves|servings?|yield|makes|portions|difficulty|calories|kcal|course|cuisine|author|by|print|save|pin|share|rate|jump to recipe|rating|published|updated|https?:\/\/|www\.)\b/i;
// Unmistakable details, as opposed to a step such as "Cook for 20 minutes."
const DETAIL = /^(?:(?:prep(?:aration)?|cook(?:ing)?|total|active|resting|chill(?:ing)?)\s+time\b|(?:prep(?:aration)?|cook(?:ing)?|total|time|ready in|takes)\s*[:\-–]|(?:serves|servings?|yields?|makes|portions)\s*:?\s*[\w\s–-]{1,25}\.?$|(?:prep|cook)\s+\d+\s*(?:mins?|minutes?|h|hrs?|hours?)\s*$|\d+\s*(?:servings?|portions|people)\.?$)/i;
const VERB = /^(?:then |next,? |meanwhile,? |finally,? |once |when |while |in an? |place |put |using |to (?:make|serve)\b|for the .{2,30}, )?(?:pre-?heat|heat|add|mix|stir|cook|bake|roast|boil|simmer|fry|saut[eé]|chop|slice|dice|peel|cut|combine|whisk|beat|fold|drain|rinse|season|serve|remove|bring|pour|melt|toss|cover|reduce|return|transfer|spread|sprinkle|arrange|blend|blitz|grill|brush|marinate|prepare|turn|set|leave|let|garnish|divide|spoon|top|warm|wash|line|grease|brown|sear|large|medium|small|place|put|make|roll|assemble|tip|scatter|squeeze|check|repeat|taste)\b/i;
const STARTS_AMOUNT = /^(?:\d|[¼½¾⅐-⅞]|(?:a|an|one|two|three|four|half)\s+(?:\w+\s+)?(?:cup|tbsp|tsp|table|tea|pinch|hand|bunch|can|tin|clove|knob|splash|dash|few|small|large|medium|thumb))/i;
const STEP_NO = /^(?:step\s*\d+\s*[:.)\-–]?|\d{1,2}\s*[.)](?!\d))\s*/i;

function readTime(text) { // "1 hr 20 min", "45 minutes", "1½ hours" -> minutes
  const s = clean(text);
  const h = s.match(new RegExp(`(${NUM})(?:\\s*(?:-|to)\\s*(?:${NUM}))?\\s*(?:hours?|hrs?|h)\\b`)), m = s.match(/(\d+)(?:\s*(?:-|to)\s*\d+)?\s*(?:minutes?|mins?|m)\b/);
  const t = (h ? toNum(h[1]) * 60 : 0) + (m ? +m[1] : 0);
  return t > 0 ? Math.round(t) : null;
}

/** Pasted recipe text -> {name, serves|null, minutes|null, ingredientLines[], steps[]}. Text under "Notes", "Nutrition" and similar headings is left out. */
export function parseRecipeText(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, '\n').split('\n').map((l) => str(l.replace(/^\s*#{1,6}\s*/, '').replace(/\*\*|__/g, ''))).filter(Boolean);
  const out = { name: '', serves: null, minutes: null, ingredientLines: [], steps: [] };
  const times = {};
  const hasStepHead = lines.some((l) => { const m = l.match(H_STEP); return m && (!m[1] || /[:]/.test(l)); });
  const hasIngHead = lines.some((x) => H_ING.test(stripBullet(x)));
  let mode = 'top', numbered = false, fresh = true, unsure = [];

  const meta = (l) => {
    let hit = false;
    const s = l.match(/\b(?:serves|servings?|yields?|makes|portions|feeds)\b\s*[:\-–]?\s*(?:about\s*)?(\d+|one|two|three|four|five|six|seven|eight|ten|twelve)\b/i) || l.match(/\b(\d+)(?:\s*[-–]\s*\d+)?\s*(?:servings?|portions|people)\b/i);
    if (s) { hit = true; const n = WORD_NUM[s[1].toLowerCase()] || +s[1]; if (!out.serves && n > 0 && n <= 100) out.serves = n; }
    for (const m of l.matchAll(/\b(total|prep(?:aration)?|cook(?:ing)?|ready in|takes|time)\b[^\d¼½¾]{0,12}((?:(?:\d+\s*)?[¼½¾]|\d+(?:\.\d+)?)(?:\s*[-–]\s*\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)\b(?:\s*(?:and\s*)?\d+\s*(?:minutes?|mins?|m)\b)?)/gi)) {
      hit = true; const k = m[1].toLowerCase().slice(0, 4), t = readTime(m[2]); if (t && !times[k]) times[k] = t;
    }
    return hit;
  };
  const addIng = (l) => { for (const p of l.split(/\s*;\s*|,\s+(?=(?:\d|[¼½¾⅐-⅞])[^,]*[a-z]{3})(?![^(]*\))/i)) if (stripBullet(p)) out.ingredientLines.push(stripBullet(p)); };
  const addStep = (l) => {
    const marked = STEP_NO.test(l), body = l.replace(STEP_NO, '').trim();
    if (marked) numbered = true;
    if (!body) { fresh = true; return; }
    if (marked || fresh || !numbered || !out.steps.length) out.steps.push(body); else out.steps[out.steps.length - 1] += ` ${body}`;
    fresh = false;
  };
  const isStep = (l) => !STARTS_AMOUNT.test(l.replace(STEP_NO, '')) && (/^step\s*\d/i.test(l) || (STEP_NO.test(l) && l.length > 12) || (VERB.test(l) && ((l.split(' ').length >= 3 && /[.!]$/.test(l)) || (l.split(' ').length >= 5 && l.length > 45))) || (l.length > 110 && /[.!]/.test(l)));

  for (const line of lines) {
    const l = stripBullet(line);
    if (!l) continue;
    let m;
    if (H_STOP.test(l) && out.name) { mode = 'stop'; continue; }
    if ((m = l.match(H_ING)) && (!m[1] || /[:]/.test(l)) && !isStep(l)) { mode = 'ing'; if (m[1] && !meta(m[1])) addIng(m[1]); else if (/\(/.test(l)) meta(l); continue; }
    if ((m = l.match(H_STEP)) && (!m[1] || /[:]/.test(l))) { if (/\d/.test(l) && (/^\w+ time/i.test(l) || /^\d+\s*(?:mins?|minutes?|h|hrs?|hours?)\.?$/i.test(m[1] || ''))) { meta(l); continue; } mode = 'step'; fresh = true; if (m[1]) addStep(m[1]); continue; }
    if (mode === 'stop') continue;
    if (mode === 'step') { if (DETAIL.test(l) && meta(l)) continue; addStep(l); continue; }
    if (mode === 'ing') {
      if (DETAIL.test(l) && meta(l)) continue;
      if (!hasStepHead && isStep(l)) { mode = 'step'; addStep(l); continue; }
      addIng(/^\d{1,2}[.)]\s+(?=\d|[¼½¾])/.test(l) ? l.replace(/^\d{1,2}[.)]\s+/, '') : l);
      continue;
    }
    // before any heading
    if (!out.name && !STARTS_AMOUNT.test(l) && !/^https?:/i.test(l) && !(META.test(l) && meta(l))) { out.name = l.replace(/^(?:recipe|title|name)\s*:\s*/i, '').replace(/\s*[:]$/, '').slice(0, 120); continue; }
    if ((DETAIL.test(l) || (!out.ingredientLines.length && !STARTS_AMOUNT.test(l))) && l.length < 100 && !isStep(l) && meta(l)) continue;
    if (META.test(l) && l.length < 60) continue;
    if (!hasStepHead && isStep(l) && out.ingredientLines.length) { mode = 'step'; addStep(l); continue; }
    if (STARTS_AMOUNT.test(l) && l.length < 140) { out.ingredientLines.push(...unsure); unsure = []; addIng(l); mode = hasIngHead ? 'top' : 'ing'; continue; }
    if (l.length < 40 && !/[.!?]$/.test(l) && out.ingredientLines.length) out.ingredientLines.push(l);
    else if (out.ingredientLines.length && !hasStepHead) { mode = 'step'; addStep(l); }
    else if (l.length < 30 && /:$/.test(l)) unsure.push(l); // a heading such as "For the sauce:" just before the first amount
  }

  // Sites that put the amount on its own line: "200 g" / "flour"
  const joined = [];
  for (const l of out.ingredientLines) {
    const prev = joined[joined.length - 1];
    if (prev && /^[\d\s./¼½¾⅐-⅞–-]+\s*(?:[a-z]{1,11}\.?)?$/i.test(prev) && (!prev.match(/[a-z]+/i) || readUnit(prev.match(/[a-z]+/i)[0].toLowerCase())) && !STARTS_AMOUNT.test(l)) joined[joined.length - 1] = `${prev} ${l}`;
    else joined.push(l);
  }
  out.ingredientLines = joined;
  if (out.steps.length === 1 && !numbered) { // one block of prose: two sentences per step reads better on a phone
    const bits = out.steps[0].split(/(?<=[.!?])\s+/);
    if (bits.length > 3) { out.steps = []; for (let i = 0; i < bits.length; i += 2) out.steps.push(bits.slice(i, i + 2).join(' ')); }
  }
  out.minutes = times.tota || times.read || times.take || (times.prep || times.cook ? (times.prep || 0) + (times.cook || 0) : times.time) || null;
  return out;
}

/* ---------- draft -> recipe ---------- */

const AMOUNT_GUESS = 'amount not given, estimated';
function guessGrams(cat, id, serves) { // only for lines that name an ingredient but no amount ("parmesan, to serve"): dropping them would hide an allergen
  const ing = getIng(cat, id);
  if (id === 'salt') return 3;
  if (id === 'black-pepper') return 1;
  if (id === 'water') return 100;
  if (ing.aisle === 'spices') return id === 'bay' ? 0.2 : tidyG((ing.cupG || 100) / 48);
  if (HERBS.has(id)) return 10;
  if (/oil$/.test(id)) return 15;
  if (['meat', 'fish'].includes(ing.aisle)) return 130 * serves;
  if (ing.aisle === 'bakery') return (ing.piece ? ing.piece.g : 60) * serves;
  if (GRAINS.has(id) || DRIED_OK.has(id) && id !== 'breadcrumbs') return 75 * serves;
  if (STOCK.has(id)) return 10;
  if (id === 'canned-tomatoes' || BEANS.has(id) || id === 'coconut-milk' || id === 'canned-tuna') return ing.pack.g;
  if (ing.aisle === 'produce') return ing.piece ? ing.piece.g : 100;
  if (id === 'egg') return 50;
  return Math.min(ing.pack.g, Math.max(15, 10 * serves));
}

function isHeading(raw) {
  const s = str(raw);
  return !/\d|[¼½¾⅐-⅞]/.test(s) && s.length <= 60 && (/:$/.test(s) || /^for (?:the|a|an) [\w\s&'-]+$/i.test(s));
}

// "Salt and pepper", "1 tsp each cumin and paprika" -> separate lines, but only if every part is recognised
function splitCompound(cat, raw) {
  let s = clean(raw), lead = '';
  const each = s.match(/^(.+?)\s+each(?: of)?:?\s+(.+)$/);
  if (each && readAmount(`${each[1]} x`).n !== null) { lead = `${each[1]} `; s = each[2]; } else if (readAmount(s).n !== null) return null;
  const taste = /\b(?:to taste|for|to serve|to season|to garnish|as needed|to finish)\b.*$/;
  const note = (s.match(taste) || [''])[0];
  const parts = s.replace(taste, '').replace(/[,\s]+$/, '').split(/\s*(?:,\s*(?:and\s+)?|\band\b|&|\+)\s*/).filter(Boolean);
  if (parts.length < 2) return null;
  const got = parts.map((p) => parseLine(cat, lead + p));
  if (!got.every((p) => p.id && (!lead || p.g)) || new Set(got.map((p) => p.id)).size !== got.length) return null;
  return got.map((p) => ({ ...p, note: [p.note, note.trim()].filter(Boolean).join(', ') }));
}

function stepTimer(text) {
  const s = clean(text);
  const m = s.match(new RegExp(`(?:\\b(half an hour)\\b|\\b(an hour and a half)\\b|\\b(?:(${NUM})|(an|one))(?:\\s*(?:-|to)\\s*(?:${NUM}))?[\\s-]*(hours?|hrs?|minutes?|mins?)\\b(?:\\s*(?:and\\s*)?(\\d+)\\s*(?:minutes?|mins?)\\b)?)`));
  if (!m) return null;
  let t = m[1] ? 30 : m[2] ? 90 : (m[3] ? toNum(m[3]) : 1) * (/^h/.test(m[5]) ? 60 : 1) + (m[6] ? +m[6] : 0);
  t = Math.round(t);
  return t > 0 && t <= 240 ? t : null; // the shorter end of a range, so the cook checks early
}

function inferNeeds(text) {
  let s = clean(text).replace(/\bdutch oven\b/g, 'saucepan').replace(/\boven ?-?(?:proof|safe|gloves?|mitts?)\b|\b(?:no|without an?)[- ](?:bake|oven|cook)\b|\bboil (?:the|a) kettle\b|\bkettle to the boil\b/g, ' ');
  const air = /\bair[- ]?fr(?:y|ied|yer|ying)\b/.test(s);
  s = s.replace(/\bair[- ]?fr(?:yers?|y|ied|ying)\b/g, ' ');
  const oven = /\b(?:oven|bake|baking (?:tray|sheet|dish|tin)|roast|roasting|broil|broiler|under the grill|grill)\b/.test(s);
  const slow = /\bslow[- ]?cooker\b|\bcrock ?-?pot\b/.test(s), micro = /\bmicrowave\b/.test(s);
  const blend = /\b(?:blender|food processor|blitz|liquidi[sz]e|immersion blender|blend until smooth|puree until)\b/.test(s);
  const hob = /\b(?:fry|frying|saute|sauteed|simmer|simmering|skillet|frying pan|saucepan|wok|hob|stove|stovetop|griddle|sear|(?:medium|high|low|gentle)(?:[- ](?:high|low))? heat|bring to (?:a|the) boil|to a boil|boil the|boil for|cook the (?:pasta|spaghetti|noodles|rice)|large pan|large pot|heat the (?:oil|butter))\b/.test(s);
  const needs = [];
  if (hob) needs.push(micro && /\b(?:or|alternatively)\b[^.]{0,40}microwave|microwave[^.]{0,40}\bor\b/.test(s) ? ['stovetop', 'microwave'] : ['stovetop']);
  if (oven && air) needs.push(['oven', 'airfryer']); else if (oven) needs.push(['oven']); else if (air) needs.push(['airfryer']);
  if (slow) needs.push(['slowcooker']);
  if (micro && !needs.some((g) => g.includes('microwave'))) { if (!/\b(?:or|alternatively)\b[^.]{0,40}microwave/.test(s)) needs.push(['microwave']); }
  if (blend) needs.push(['blender']);
  return needs;
}

function inferForm(name, needs, stepText) {
  const n = clean(name), t = clean(stepText);
  if (/\b(?:soup|chowder|broth|bisque|ramen|pho|minestrone|laksa|gazpacho)\b/.test(n)) return 'soup';
  if (/\b(?:wraps?|tacos?|burritos?|fajitas?|quesadillas?|gyros?|kebabs?|burgers?|sandwich(?:es)?)\b/.test(n)) return 'wrap';
  if (/\b(?:tray ?-?bake|sheet[- ]pan|casserole|gratin|lasagn[ae]|roast|roasted|baked|bake|enchiladas?|pie|moussaka)\b/.test(n)) return 'tray';
  if (/\b(?:skillet|stir[- ]?fry|one[- ]pan|frittata|paella|shakshuka|omelette?|hash)\b/.test(n)) return 'pan';
  if (/\b(?:bowls?|curry|salad|pasta|spaghetti|noodles?|risotto|chilli|chili|stew|dal|dhal|ramen|poke|rice|penne|gnocchi|bolognese|carbonara|ragu|tagine|goulash|orzo|couscous)\b/.test(n)) return 'bowl';
  if (needs.length === 1 && needs[0].includes('oven') && /\b(?:baking (?:tray|sheet|dish)|roasting tin|sheet pan)\b/.test(t)) return 'tray';
  return 'plate';
}

function inferTags(name, all, ids) {
  const n = clean(name), t = clean(all), tags = [];
  if (/\b(?:mac(?:aroni)? (?:and|&|n) cheese|stew|pie|casserole|lasagn[ae]|cottage|bolognese|stroganoff|meatballs?|comfort)\b/.test(n)) tags.push('comfort');
  if (/\b(?:one[- ](?:pan|pot|tray)|sheet[- ]pan|tray ?-?bake)\b/.test(`${n} ${t}`)) tags.push('onepan');
  if (/\b(?:kid[- ]friendly|family favou?rite|kids? love|family[- ]friendly)\b/.test(`${n} ${t}`)) tags.push('family');
  if (/\bsalad\b/.test(n)) tags.push('fresh');
  if (/\b(?:spicy|fiery|hot and|sriracha|cayenne|jalapenos?|habanero|scotch bonnet|chipotle)\b/.test(`${n} ${t}`) || ['chilli', 'hot-sauce', 'gochujang', 'harissa', 'thai-paste'].some((x) => ids.has(x))) tags.push('spicy');
  if (/\b(?:make ahead|made ahead|in advance|freezes well|freeze for up to|batch cook)\b/.test(t)) tags.push('makeahead');
  return tags;
}

const hostOf = (url) => { const m = String(url || '').match(/^https?:\/\/(?:www\.)?([^/?#:]+)/i); return m ? m[1] : ''; };
const posInt = (v, max) => { const n = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(n) && n >= 1 ? Math.min(max, Math.round(n)) : null; };

/**
 * Draft ({name, serves, minutes, ingredientLines, steps, sourceUrl?}) -> a full imported recipe.
 * Every ingredient line ends up in `ingredients` (amounts of repeated ingredients are added up) or, word for word, in `extras`.
 * Anything guessed (servings, time, a missing amount) is said so in the blurb or the ingredient's note.
 */
export function toRecipe(cat, draft, { id } = {}) {
  const d = draft || {};
  const name = str(d.name).slice(0, 120) || 'Imported recipe';
  const serves = posInt(d.serves, 100) || 4;
  const lines = (Array.isArray(d.ingredientLines) ? d.ingredientLines : []).map(str).filter(Boolean);
  const items = new Map(), extras = [];
  let section = '', sectionLine = null;

  const put = (p) => {
    const g = p.g || guessGrams(cat, p.id, serves);
    const notes = [p.g ? '' : AMOUNT_GUESS, p.note, section].filter(Boolean);
    const old = items.get(p.id);
    if (!old) items.set(p.id, { id: p.id, g, notes: new Set(notes), juice: p.juice });
    else { // the zest and the juice usually come from the same lemon
      const pair = [old.juice, p.juice].sort().join() === 'juice,zest';
      old.g = pair ? Math.max(old.g, g) : tidyG(old.g + g);
      old.juice = pair ? 'both' : old.juice;
      notes.forEach((x) => old.notes.add(x));
    }
    sectionLine = null; // the heading now lives on in this ingredient's note
  };
  for (const line of lines) {
    const p = parseLine(cat, line);
    if (p.id) { put(p); continue; }
    const many = splitCompound(cat, line);
    if (many) { many.forEach(put); continue; }
    if (isHeading(line)) {
      if (sectionLine) extras.push(sectionLine);
      sectionLine = line; section = clean(line).replace(/:$/, '').slice(0, 40);
      continue;
    }
    extras.push(line);
  }
  if (sectionLine) extras.push(sectionLine);

  const ingredients = [...items.values()].map(({ id: iid, g, notes }) => {
    const note = [...notes].join('; ').slice(0, 160);
    return note ? { id: iid, g, note } : { id: iid, g };
  });

  const texts = (Array.isArray(d.steps) ? d.steps : [d.steps]).map((s) => str(s && typeof s === 'object' ? s.text : s).replace(/[{]/g, '(').replace(/[}]/g, ')').replace(STEP_NO, '')).filter(Boolean);
  const steps = texts.map((text) => { const t = stepTimer(text); return t ? { text, timerMin: t } : { text }; });
  const all = texts.join(' . ');
  const given = posInt(d.minutes, 2880);
  const minutes = given || Math.min(240, Math.max(20, steps.reduce((sum, s) => sum + (s.timerMin || 0), 0) + 10));
  const guessed = [posInt(d.serves, 100) ? '' : 'servings', given ? '' : 'time'].filter(Boolean);
  const host = hostOf(d.sourceUrl);
  if (!steps.length) steps.push({ text: host ? 'No method came with this recipe. Open the original page to see it.' : 'No method came with this recipe.' });

  const needs = inferNeeds(all);
  const recipe = {
    id: id || `imported-${clean(name.replace(/["“”″]/g, '')).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'recipe'}`,
    name,
    blurb: `Imported ${host ? `from ${host}` : 'recipe'}.${guessed.length ? ` The ${guessed.join(' and ')} ${guessed.length > 1 ? 'are guesses' : 'is a guess'}${guessed[0] === 'servings' && guessed.length === 1 ? ' (4)' : ''}.` : ''}`,
    cuisine: str(d.cuisine).slice(0, 40) || 'Imported',
    minutes, serves, needs,
    tags: inferTags(name, `${all} ${extras.join(' ')}`, new Set(items.keys())),
    form: inferForm(name, needs, all),
    ingredients, steps, imported: true, extras,
  };
  if (host) recipe.sourceUrl = str(d.sourceUrl);
  return recipe;
}
