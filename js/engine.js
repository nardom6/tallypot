// Tallypot engine: planning, pricing, diet checks, quantities and dates.
// Pure functions only: no DOM, no storage, no clock, no global randomness.

const ALLERGENS = {
  gluten: 'gluten', dairy: 'dairy', egg: 'egg', fish: 'fish', shellfish: 'shellfish', nuts: 'tree nuts',
  peanut: 'peanuts', soy: 'soy', sesame: 'sesame', celery: 'celery', mustard: 'mustard', sulphites: 'sulphites',
};
const LAND_MEAT = ['meat', 'poultry', 'redmeat', 'pork', 'rennet'];
const VEGETARIAN = [...LAND_MEAT, 'fish', 'shellfish'];
/** Flags each flag-based diet rules out. Pescatarian means vegetarian plus fish and shellfish, so rennet is out too. */
const DIET_FLAGS = {
  vegetarian: VEGETARIAN,
  vegan: [...VEGETARIAN, 'dairy', 'egg', 'honey'],
  pescatarian: LAND_MEAT,
  antiinflam: ['redmeat', 'processed', 'refined'],
  lowfodmap: ['fodmap'],
};
const DIET_CARBS = { keto: 15, lowcarb: 30 };
const DIET_NAMES = {
  vegetarian: 'vegetarian', vegan: 'vegan', pescatarian: 'pescatarian', keto: 'keto', lowcarb: 'low carb',
  antiinflam: 'anti-inflammatory', lowfodmap: 'low FODMAP',
};
const EQUIPMENT = {
  stovetop: 'a stovetop', oven: 'an oven', airfryer: 'an air fryer', microwave: 'a microwave',
  blender: 'a blender', slowcooker: 'a slow cooker',
};

// ---------------------------------------------------------------- small helpers

const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const ingredient = (cat, id) => (own(cat.ingredients, id) ? cat.ingredients[id] : null);
const servesOf = (recipe) => (recipe.serves > 0 ? recipe.serves : 4);
const peopleOf = (P) => (P && P.people > 0 ? P.people : 2);
const portions = (n, P) => (n > 0 ? n : peopleOf(P));
const money = (x) => Math.round((x + 1e-9) * 100) / 100;
const listOf = (x) => (x == null ? [] : [...x]);
const has = (coll, x) => (coll == null ? false : typeof coll.has === 'function' ? coll.has(x) : [...coll].includes(x));
const isFree = (ing) => ing.id === 'water' || ing.aisle === 'none';
const orList = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1]);
const trim1 = (x) => String(Math.round(x * 10) / 10);

/** Ids in the recipe we know nothing about (not in the catalog, or without flags). */
const unknownIds = (cat, recipe) => recipe.ingredients
  .filter((i) => { const g = ingredient(cat, i.id); return !g || !Array.isArray(g.flags); }).map((i) => i.id);

const dietOf = (P) => (P && P.diet && P.diet !== 'any' ? P.diet : null);
const isFiltered = (P) => !!(dietOf(P) || listOf(P && P.allergens).length);
const extrasOf = (recipe) => (Array.isArray(recipe.extras) ? recipe.extras : []);

/** Seeded random generator (number or string seed). Returns a function giving [0, 1). */
export function makeRng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- catalog

/** Index catalog.json: `ingredients` stays a plain object by id, `recipes` and `stores` become Maps by id. */
export function indexCatalog(catalog) {
  return {
    ingredients: catalog.ingredients || {},
    recipes: new Map((catalog.recipes || []).map((r) => [r.id, r])),
    stores: new Map((catalog.stores || []).map((s) => [s.id, s])),
    aisles: catalog.aisles || [],
  };
}

/** New catalog index that also holds `recipes` (same id: the new one wins). Deleted or malformed entries are skipped. */
export function addRecipes(cat, recipes) {
  const all = new Map(cat.recipes);
  for (const r of recipes || []) if (r && r.id && Array.isArray(r.ingredients)) all.set(r.id, r);
  return { ...cat, recipes: all };
}

// ---------------------------------------------------------------- nutrition and diet

/** Per-serving {kcal,p,c,f}, unrounded. Ingredients we do not know count as nothing. */
export function nutrition(cat, recipe) {
  const out = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const i of recipe.ingredients) {
    const ing = ingredient(cat, i.id);
    if (ing && ing.per100) for (const k in out) out[k] += (i.g * (ing.per100[k] || 0)) / 100 / servesOf(recipe);
  }
  return out;
}

function flagsOf(cat, recipe) {
  const flags = new Set();
  for (const i of recipe.ingredients) for (const f of (ingredient(cat, i.id) || {}).flags || []) flags.add(f);
  return flags;
}

/**
 * Allergens present and which diets the recipe suits. A diet is only true when it is certain: with an unknown
 * ingredient or an unmatched import line (`extras`) every diet is false. `unknown` lists what could not be checked.
 */
export function dietInfo(cat, recipe) {
  const flags = flagsOf(cat, recipe);
  const unknown = [...unknownIds(cat, recipe), ...extrasOf(recipe)];
  const carbs = nutrition(cat, recipe).c;
  const out = { allergens: Object.keys(ALLERGENS).filter((a) => flags.has(a)) };
  for (const d in DIET_FLAGS) out[d] = !unknown.length && !DIET_FLAGS[d].some((f) => flags.has(f));
  for (const d in DIET_CARBS) out[d] = !unknown.length && carbs <= DIET_CARBS[d] + 1e-9;
  out.unknown = unknown;
  return out;
}

const listCost = (cat, recipe) => recipe.ingredients.reduce((sum, i) => {
  const ing = ingredient(cat, i.id);
  return ing && !isFree(ing) ? sum + ((i.g / ing.pack.g) * (ing.price.US + ing.price.UK)) / 2 / servesOf(recipe) : sum;
}, 0);

const budgetLines = new WeakMap();
/** The cost per serving that the cheapest third of the built-in recipes stay under. */
function budgetLine(cat) {
  if (!budgetLines.has(cat)) {
    const costs = [...cat.recipes.values()].filter((r) => !r.imported).map((r) => listCost(cat, r)).sort((a, b) => a - b);
    budgetLines.set(cat, costs.length ? costs[Math.max(0, Math.ceil(costs.length / 3) - 1)] : 0);
  }
  return budgetLines.get(cat);
}

/**
 * Display tags. quick: 25 min or less. highprotein: 30 g or more. plants: vegetarian. budget: among the cheapest third
 * of the built-in recipes by cost of what is used (average of US and UK list prices). healthy: at most 600 kcal, at
 * least 15 g protein and no processed meat. Then the recipe's own tags.
 */
export function autoTags(cat, recipe) {
  const n = nutrition(cat, recipe);
  const info = dietInfo(cat, recipe);
  const sure = !info.unknown.length;
  const tags = [];
  if (recipe.minutes > 0 && recipe.minutes <= 25) tags.push('quick');
  if (n.p >= 30) tags.push('highprotein');
  if (info.vegetarian) tags.push('plants');
  if (sure && recipe.ingredients.length && listCost(cat, recipe) <= budgetLine(cat) + 1e-9) tags.push('budget');
  if (sure && n.kcal <= 600 && n.p >= 15 && !flagsOf(cat, recipe).has('processed')) tags.push('healthy');
  return [...new Set([...tags, ...(recipe.tags || [])])];
}

/**
 * The hard filter: [] when the recipe is allowed, otherwise plain reasons. Fails closed: with a diet or allergen set,
 * an ingredient missing from the catalog blocks the recipe, and so does a diet or allergen this version cannot check.
 * `P.equipment` left out means "not asked"; an empty array means the kitchen has nothing.
 */
export function blockers(cat, recipe, P) {
  const out = [];
  const flags = flagsOf(cat, recipe);
  const diet = dietOf(P);
  if (isFiltered(P)) for (const id of unknownIds(cat, recipe)) out.push(`Can't check an unknown ingredient (${id})`);
  for (const a of listOf(P && P.allergens)) {
    if (!own(ALLERGENS, a)) out.push(`Can't check for ${a}`);
    else if (flags.has(a)) out.push(`Contains ${ALLERGENS[a]}`);
  }
  if (diet) {
    if (own(DIET_FLAGS, diet)) {
      const names = recipe.ingredients.map((i) => ingredient(cat, i.id))
        .filter((g) => g && (g.flags || []).some((f) => DIET_FLAGS[diet].includes(f))).map((g) => g.name);
      if (names.length) out.push(`Not ${DIET_NAMES[diet]}: ${[...new Set(names)].join(', ')}`);
    } else if (own(DIET_CARBS, diet)) {
      const c = nutrition(cat, recipe).c;
      if (!(c <= DIET_CARBS[diet] + 1e-9)) {
        out.push(`${trim1(Math.max(c, DIET_CARBS[diet] + 0.1))} g carbs a serving, over the ${DIET_CARBS[diet]} g for ${DIET_NAMES[diet]}`);
      }
    } else out.push(`Can't check the diet "${diet}"`);
  }
  for (const id of listOf(P && P.never)) {
    if (recipe.ingredients.some((i) => i.id === id)) out.push(`Contains ${lowerName((ingredient(cat, id) || { name: id }).name)}, on your never list`);
  }
  if (P && P.equipment != null) {
    for (const group of recipe.needs || []) {
      if (!group.some((e) => has(P.equipment, e))) out.push(`Needs ${orList(group.map((e) => EQUIPMENT[e] || e))}`);
    }
  }
  return [...new Set(out)];
}

/** Soft notes to show next to a recipe: import lines that could not be matched, so not checked or priced. */
export function warnings(cat, recipe, P) {
  const lines = [...extrasOf(recipe), ...unknownIds(cat, recipe)];
  return lines.map((t) => (isFiltered(P)
    ? `Not checked against your diet or allergies, and not priced: ${t}` : `Not priced: ${t}`));
}

/** May the planner pick this by itself? Unmatched lines cannot be checked, so with a filter on only the cook may choose it. */
const canSuggest = (cat, recipe, P) => !(isFiltered(P) && extrasOf(recipe).length) && !blockers(cat, recipe, P).length;

// ---------------------------------------------------------------- prices and the shopping list

function storeOf(cat, P) {
  const id = (P && P.store) || '';
  return cat.stores.get(id) || { region: String(id).startsWith('uk') ? 'UK' : 'US', index: 1 };
}

/** Estimated pack price at the chosen shop as {price, corrected}: region price x store index to the nearest 0.05, or the cook's correction. */
export function packPrice(cat, ingId, P) {
  const fix = P && own(P.prices, ingId) ? P.prices[ingId] : null;
  if (typeof fix === 'number' && Number.isFinite(fix) && fix >= 0) return { price: fix, corrected: true };
  const ing = ingredient(cat, ingId);
  const store = storeOf(cat, P);
  const base = ing && !isFree(ing) ? ing.price[store.region] || 0 : 0;
  if (!base) return { price: 0, corrected: false };
  return { price: Math.max(5, Math.round(base * store.index * 20 + 1e-9) * 5) / 100, corrected: false };
}

/** Estimated cost per serving of what is actually used (no pack rounding, pantry items included). */
export function portionCost(cat, recipe, P) {
  let sum = 0;
  for (const i of recipe.ingredients) {
    const ing = ingredient(cat, i.id);
    if (ing && !isFree(ing)) sum += (i.g / ing.pack.g) * packPrice(cat, i.id, P).price;
  }
  return money(sum / servesOf(recipe));
}

const packsFor = (g, packG) => (g > 0 ? Math.max(1, Math.ceil(g / packG - 1e-6)) : 0);

/**
 * One shopping list for `meals`. `have` is the final set of things already at home: the caller works it out as pantry
 * + "already have" - "need it anyway". Left out, it is the pantry. Items at home are listed with have:true and cost 0
 * (`packs` still says how many would be needed). `usedCost` is the used share of what is bought, so never above `total`.
 * Unmatched import lines and unknown ingredients come back in `extras` ({text, recipe, scale}: scale = how many times
 * the recipe's own amounts); ids of recipes that no longer exist in `missing`.
 */
export function buildList(cat, meals, P, have) {
  const home = have || new Set(listOf(P && P.pantry));
  const need = new Map();
  const extras = new Map();
  const missing = [];
  for (const m of meals || []) {
    if (!m) continue;
    const recipe = cat.recipes.get(m.r);
    if (!recipe) { missing.push(m.r); continue; }
    const scale = portions(m.n, P) / servesOf(recipe);
    const addExtra = (text) => {
      const key = recipe.id + '\n' + text;
      if (!extras.has(key)) extras.set(key, { text, recipe: recipe.name, scale: 0 });
      extras.get(key).scale += scale;
    };
    extrasOf(recipe).forEach(addExtra);
    for (const i of recipe.ingredients) {
      const ing = ingredient(cat, i.id);
      if (!ing) { addExtra(i.id); continue; }
      if (isFree(ing)) continue;
      if (!need.has(i.id)) need.set(i.id, { ing, g: 0, names: new Set() });
      const row = need.get(i.id);
      row.g += i.g * scale;
      row.names.add(recipe.name);
    }
  }
  const byAisle = new Map();
  let total = 0;
  let used = 0;
  for (const [id, { ing, g, names }] of need) {
    const { price, corrected } = packPrice(cat, id, P);
    const atHome = has(home, id);
    const packs = packsFor(g, ing.pack.g);
    const cost = atHome ? 0 : money(packs * price);
    total += cost;
    if (!atHome) used += Math.min(packs, g / ing.pack.g) * price;
    if (!byAisle.has(ing.aisle)) byAisle.set(ing.aisle, []);
    byAisle.get(ing.aisle).push({
      id, name: ing.name, g: Math.round(g * 10) / 10, packs, packLabel: ing.pack.label, cost, corrected, have: atHome, recipes: [...names],
    });
  }
  const rank = (a) => { const i = cat.aisles.indexOf(a); return i < 0 ? 999 : i; };
  const groups = [...byAisle].sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([aisle, items]) => ({ aisle, items: items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) }));
  total = money(total);
  return { groups, extras: [...extras.values()], total, usedCost: Math.min(total, money(used)), missing };
}

// ---------------------------------------------------------------- choosing dinners

/** Rough main protein, used to vary neighbouring days. null when nothing stands out. */
function mainProtein(cat, recipe) {
  let best = null;
  let most = 3; // grams per serving below which it is not a "main"
  for (const i of recipe.ingredients) {
    const ing = ingredient(cat, i.id);
    if (!ing || !ing.per100) continue;
    const f = new Set(ing.flags || []);
    const kind = f.has('poultry') ? 'poultry' : f.has('pork') ? 'pork' : f.has('redmeat') ? 'beef' : f.has('meat') ? 'meat'
      : f.has('shellfish') ? 'shellfish' : f.has('fish') ? 'fish' : f.has('egg') && !f.has('gluten') ? 'egg'
      : f.has('soy') ? 'soy' : /lentil|chickpea|bean/.test(ing.id) ? 'pulses' : f.has('dairy') ? 'cheese' : null;
    const p = (i.g * ing.per100.p) / 100 / servesOf(recipe);
    if (kind && p > most) { most = p; best = kind; }
  }
  return best;
}

/** How much this cook would like the recipe, ignoring the rest of the week. */
function appeal(cat, recipe, P, recent) {
  const tags = autoTags(cat, recipe);
  const n = nutrition(cat, recipe);
  let s = 0;
  for (const want of listOf(P.priorities)) if (tags.includes(want)) s += 1.4;
  if (has(P.priorities, 'quick')) s += Math.max(-1, Math.min(1, (35 - (recipe.minutes || 45)) / 25));
  if (has(P.priorities, 'highprotein')) s += Math.min(1, n.p / 50);
  if (has(P.favourites, recipe.id)) s += 0.8;
  const mark = P.feedback && P.feedback.get ? P.feedback.get(recipe.id) : 0;
  if (mark > 0) s += 1;
  if (mark < 0) s -= 9;
  const less = recipe.ingredients.filter((i) => has(P.less, i.id)).length;
  if (less) s -= 2.5 + 0.5 * (less - 1);
  if (has(recent, recipe.id)) s -= 5;
  if (P.kcal > 0) s -= 3 * Math.min(1, (2 * Math.abs(n.kcal - P.kcal)) / P.kcal);
  if (P.protein > 0) s -= 3 * Math.min(1, (1.5 * Math.max(0, P.protein - n.p)) / P.protein);
  if (extrasOf(recipe).length || unknownIds(cat, recipe).length) s -= 0.7; // its price is understated
  return s;
}

const dayNumber = (iso) => Math.round(utc(iso) / 86400000);

/** Penalty for two dinners `gap` days apart being too alike. */
function sameness(a, b, gap) {
  const near = gap <= 1 ? 1 : gap === 2 ? 0.35 : 0;
  let s = a.recipe === b.recipe ? 1.5 + 4 * near : 0;
  if (a.protein && a.protein === b.protein) s += 1.6 * near;
  if (a.cuisine && a.cuisine === b.cuisine) s += 1.1 * near + 0.15;
  return s;
}

/** Numeric view of prices and recipes so that a change of plan can be costed in a few additions. */
function makeCosting(cat, P, home) {
  const index = new Map();
  const pack = [];
  const cents = [];
  const slot = (ing) => {
    if (!index.has(ing.id)) {
      index.set(ing.id, pack.length);
      pack.push(ing.pack.g);
      cents.push(has(home, ing.id) ? 0 : packPrice(cat, ing.id, P).price * 100);
    }
    return index.get(ing.id);
  };
  return {
    view(recipe) {
      const g = new Map();
      for (const i of recipe.ingredients) {
        const ing = ingredient(cat, i.id);
        if (ing && !isFree(ing)) { const k = slot(ing); if (cents[k] > 0) g.set(k, (g.get(k) || 0) + i.g / servesOf(recipe)); }
      }
      return { recipe, keys: [...g.keys()], per: [...g.values()], protein: mainProtein(cat, recipe), cuisine: recipe.cuisine };
    },
    size: () => pack.length,
    line: (k, g) => (g > 1e-6 ? Math.round(packsFor(g, pack[k]) * cents[k] + 1e-7) : 0),
  };
}

/** An empty basket: grams `G` and the matching cost in cents `C` of every ingredient line. */
const makeBasket = (costing) => ({ G: new Float64Array(costing.size()), C: new Float64Array(costing.size()) });

/** Change in list total (cents) from putting `n` servings of `v` in the basket; really puts them in when `commit`. */
function addCost(costing, basket, v, n, commit) {
  const { G, C } = basket;
  let d = 0;
  for (let x = 0; x < v.keys.length; x++) {
    const k = v.keys[x];
    const g = G[k] + v.per[x] * n;
    const c = costing.line(k, g);
    d += c - C[k];
    if (commit) { G[k] = g; C[k] = c; }
  }
  return d;
}

/** Same without committing, for n > 0, giving up with Infinity once the change passes `limit`. */
function addCostUpTo(costing, { G, C }, v, n, limit) {
  let d = 0;
  for (let x = 0; x < v.keys.length; x++) {
    const k = v.keys[x];
    d += costing.line(k, G[k] + v.per[x] * n) - C[k];
    if (d > limit) return Infinity;
  }
  return d;
}

/**
 * Plan dinners for `dates`. `keep` holds locked meals: they are returned unchanged and count towards the budget, unless
 * they now break the diet, allergens, never list or equipment, in which case they are replaced and `reason` says so.
 * Imported recipes with unmatched lines are never picked while a diet or allergen filter is on. `total` always equals
 * buildList().total for the returned meals. Same inputs and seed give the same week.
 */
export function generateWeek(cat, dates, P, { keep = {}, recent = [], have, rng = makeRng(1) } = {}) {
  const home = have || new Set(listOf(P.pantry));
  const costing = makeCosting(cat, P, home);
  const notes = [];
  const meals = {};
  const fixed = [];
  for (const date of Object.keys(keep || {}).sort()) {
    const m = keep[date];
    if (!m) continue;
    const recipe = cat.recipes.get(m.r);
    const why = recipe ? blockers(cat, recipe, P) : ['the recipe no longer exists'];
    if (why.length) { notes.push(`${recipe ? recipe.name : 'A locked dinner'} could not be kept (${why[0]}).`); continue; }
    meals[date] = { ...m, n: portions(m.n, P) };
    fixed.push({ day: dayNumber(date), v: costing.view(recipe), n: meals[date].n });
  }
  const open = [...new Set(dates)].filter((d) => !meals[d]).sort();
  const all = [...cat.recipes.values()];
  const views = open.length ? all.filter((r) => canSuggest(cat, r, P)).map((r) => costing.view(r)) : [];
  const finish = (unfilled) => {
    const total = buildList(cat, Object.values(meals), P, home).total;
    const budget = budgetCents(P);
    const overBudget = budget != null && Math.round(total * 100) > budget;
    if (overBudget) {
      const sign = storeOf(cat, P).region === 'UK' ? '£' : '$';
      notes.push(`The cheapest week we found comes to about ${sign}${total.toFixed(2)}, over your ${sign}${(budget / 100).toFixed(2)} budget.`);
    }
    const sorted = {};
    for (const d of Object.keys(meals).sort()) sorted[d] = meals[d];
    const out = { meals: sorted, total, overBudget, unfilled };
    if (notes.length) out.reason = notes.join(' ');
    return out;
  };
  if (!open.length) return finish([]);
  if (!views.length) {
    notes.push(noneReason(cat, all, P));
    return finish(open);
  }

  // Each recipe may be used `cap` times: once, unless there are too few to go round.
  const kept = new Map();
  for (const f of fixed) kept.set(f.v.recipe.id, (kept.get(f.v.recipe.id) || 0) + 1);
  const room = views.map((v) => kept.get(v.recipe.id) || 0);
  let cap = 1;
  while (room.reduce((s, k) => s + Math.max(0, cap - k), 0) < open.length) cap++;
  if (cap > 1) notes.push(`Only ${views.length} recipe${views.length === 1 ? ' fits' : 's fit'} your settings, so some dinners repeat.`);

  const n = peopleOf(P);
  const picked = searchWeek({
    costing, views, fixed, room, cap, n, rng, days: open.map(dayNumber), budget: budgetCents(P),
    likes: views.map((v) => appeal(cat, v.recipe, P, recent) + rng() * 1.3),
    thrift: has(P.priorities, 'budget') ? 5 : 0.8,
  });
  open.forEach((d, i) => { meals[d] = { r: views[picked[i]].recipe.id, n }; });
  return finish([]);
}

const budgetCents = (P) => (typeof P.budget === 'number' && Number.isFinite(P.budget) ? Math.round(P.budget * 100) : null);

function noneReason(cat, all, P) {
  if (!all.length) return 'There are no recipes to choose from.';
  const count = new Map();
  for (const r of all) {
    for (const b of blockers(cat, r, P)) { const key = b.startsWith('Not ') ? b.split(':')[0] : b; count.set(key, (count.get(key) || 0) + 1); }
  }
  const top = [...count].sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]);
  if (!top.length) return 'The only recipes left have lines we could not check against your diet or allergies.';
  return `No recipe fits all your settings. Most often: ${top.join('; ')}.`;
}

/** Greedy starts plus local search. Returns one view index per open day. Work is capped by count, not by the clock. */
function searchWeek({ costing, views, fixed, room, cap, n, rng, days, budget, likes, thrift }) {
  const D = days.length;
  const V = views.length;
  const basket = makeBasket(costing);
  const pick = new Array(D).fill(-1);
  const uses = room.slice();
  let total = 0;
  let work = 0;
  const maxWork = Math.max(150000, 8 * D * V);

  let typical = 0;
  for (const v of views) typical += addCost(costing, basket, v, n, false);
  const scale = budget > 0 ? budget : Math.max(1, (typical / V) * D * 0.6);

  const reload = () => {
    basket.G.fill(0);
    basket.C.fill(0);
    total = 0;
    for (const f of fixed) total += addCost(costing, basket, f.v, f.n, true);
    for (const j of pick) if (j >= 0) total += addCost(costing, basket, views[j], n, true);
  };
  const put = (i, j) => { pick[i] = j; uses[j]++; total += addCost(costing, basket, views[j], n, true); };
  const lift = (i) => { const j = pick[i]; pick[i] = -1; uses[j]--; total += addCost(costing, basket, views[j], -n, true); return j; };
  const clear = () => { for (let i = 0; i < D; i++) { if (pick[i] >= 0) uses[pick[i]]--; pick[i] = -1; } reload(); };
  const restore = (to) => { clear(); to.forEach((j, i) => put(i, j)); };

  const alike = (i, v) => {
    let s = 0;
    for (const f of fixed) s += sameness(v, f.v, Math.abs(days[i] - f.day));
    for (let k = 0; k < D; k++) if (k !== i && pick[k] >= 0) s += sameness(v, views[pick[k]], Math.abs(days[i] - days[k]));
    return s;
  };
  const costPenalty = (t) => {
    let s = (thrift * t) / scale;
    if (budget != null && t > budget) s += 5 + (80 * (t - budget)) / Math.max(100, budget);
    return s;
  };
  /** Value of recipe j on the empty day i. mode: 'like' or 'fits' (never over budget). */
  const value = (i, j, mode) => {
    const t = total + addCost(costing, basket, views[j], n, false);
    if (mode === 'fits' && t > budget) return -1e9 - t;
    return likes[j] - alike(i, views[j]) - costPenalty(t);
  };
  const cheapestFor = (current) => {
    let best = current;
    let least = current >= 0 ? addCost(costing, basket, views[current], n, false) : Infinity;
    for (let j = 0; j < V; j++) {
      if (uses[j] >= cap || j === current) continue;
      const d = addCostUpTo(costing, basket, views[j], n, least);
      if (d < least || (d === least && best !== current && likes[j] > likes[best])) { least = d; best = j; }
    }
    work += V / 3; // most candidates are dropped after a few ingredients
    return best;
  };
  const bestFor = (i, mode, current) => {
    if (mode === 'cheap') return cheapestFor(current);
    let best = current;
    let bestV = current >= 0 ? value(i, current, mode) + 1e-7 : -Infinity;
    for (let j = 0; j < V; j++) {
      if (uses[j] >= cap) continue;
      const v = value(i, j, mode);
      if (v > bestV) { bestV = v; best = j; }
    }
    work += V;
    return best;
  };
  const order = () => {
    const a = days.map((_, i) => i);
    for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
    return a;
  };
  /** Same dinners, better days: costs nothing, so it is always allowed. */
  const reorder = () => {
    let moved = false;
    for (let i = 0; i < D; i++) {
      for (let k = i + 1; k < D; k++) {
        const a = pick[i];
        const b = pick[k];
        if (a === b) continue;
        const before = alike(i, views[a]) + alike(k, views[b]);
        pick[i] = b; pick[k] = a;
        if (alike(i, views[b]) + alike(k, views[a]) < before - 1e-7) moved = true;
        else { pick[i] = a; pick[k] = b; }
      }
    }
    return moved;
  };
  const climb = (mode) => {
    for (let round = 0; round < 12; round++) {
      reload();
      let moved = false;
      for (const i of order()) {
        const was = lift(i);
        const now = bestFor(i, mode, was);
        put(i, now);
        if (now !== was) moved = true;
      }
      if (mode !== 'cheap' && reorder()) moved = true;
      if (!moved || work > maxWork) break;
    }
    reload();
  };
  const fill = (mode, randomFirst) => {
    order().forEach((i, step) => {
      if (pick[i] >= 0) return;
      let j = -1;
      if (randomFirst && step === 0) {
        const free = [];
        for (let x = 0; x < V; x++) if (uses[x] < cap) free.push(x);
        j = free[Math.floor(rng() * free.length)];
      }
      put(i, j >= 0 ? j : bestFor(i, mode, -1));
    });
  };

  let good = null;
  let goodV = -Infinity;
  let cheap = null;
  let cheapT = Infinity;
  const record = () => {
    if (total < cheapT) { cheapT = total; cheap = pick.slice(); }
    if (budget != null && total > budget) return;
    let v = -costPenalty(total);
    for (let i = 0; i < D; i++) v += likes[pick[i]] - alike(i, views[pick[i]]) / 2;
    if (v > goodV) { goodV = v; good = pick.slice(); }
  };

  for (let s = 0; s < 8 && (s === 0 || work < maxWork * 0.5); s++) {
    clear();
    fill('like', s > 0);
    climb('like');
    record();
  }
  if (!good) {
    // Nothing affordable yet: look only at price, shaking the plan up between descents.
    for (let s = 0; s < 120 && (s < 2 || work < maxWork); s++) {
      if (s % 12 === 0) { clear(); fill('cheap', s > 0); } else {
        restore(cheap);
        const shake = order().slice(0, Math.min(D, 2 + (s % 3)));
        for (const i of shake) lift(i);
        fill('cheap', true);
      }
      climb('cheap');
      record();
      if (good) { climb('fits'); record(); break; }
    }
  }
  if (!good) { restore(cheap); reorder(); return pick.slice(); }
  return good;
}

/**
 * Other dinners for `date`, best first: [{r, delta, score}] where delta is the change in the list total against the
 * week as it stands. Follows the same hard rules as generateWeek. Dinners already in the week are left out unless
 * nothing else is allowed. Pass `rng` for a little variety; without it the order is fixed.
 */
export function swapOptions(cat, date, meals, P, { have, recent = [], rng, limit = 12 } = {}) {
  const home = have || new Set(listOf(P.pantry));
  const now = (meals || {})[date];
  const n = portions(now && now.n, P);
  const costing = makeCosting(cat, P, home);
  const others = [];
  for (const d of Object.keys(meals || {})) {
    const recipe = d !== date && meals[d] && cat.recipes.get(meals[d].r);
    if (recipe) others.push({ day: dayNumber(d), v: costing.view(recipe), n: portions(meals[d].n, P) });
  }
  const planned = new Set(others.map((o) => o.v.recipe.id));
  const allowed = [...cat.recipes.values()].filter((r) => !(now && r.id === now.r) && canSuggest(cat, r, P));
  const fresh = allowed.filter((r) => !planned.has(r.id));
  const views = (fresh.length ? fresh : allowed).map((r) => costing.view(r));
  const current = now && cat.recipes.get(now.r) ? costing.view(cat.recipes.get(now.r)) : null;
  const basket = makeBasket(costing);
  let rest = 0;
  for (const o of others) rest += addCost(costing, basket, o.v, o.n, true);
  const before = rest + (current ? addCost(costing, basket, current, n, false) : 0);
  const budget = budgetCents(P);
  const today = dayNumber(date);
  const scale = budget > 0 ? budget : Math.max(1, before);
  return views.map((v) => {
    const after = rest + addCost(costing, basket, v, n, false);
    let score = appeal(cat, v.recipe, P, recent) + (rng ? rng() * 0.8 : 0);
    for (const o of others) score -= sameness(v, o.v, Math.abs(o.day - today));
    score -= ((has(P.priorities, 'budget') ? 12 : 4) * (after - before)) / scale;
    if (budget != null && after > budget) score -= 3 + (10 * (after - budget)) / Math.max(100, budget);
    return { r: v.recipe.id, delta: Math.round(after - before) / 100, score };
  }).sort((a, b) => b.score - a.score || (a.r < b.r ? -1 : 1)).slice(0, limit);
}

// ---------------------------------------------------------------- quantities

const FRACTIONS = [[0, ''], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, '']];
const LIQUIDS = new Set(['water', 'milk', 'heavy-cream', 'coconut-milk', 'passata', 'olive-oil', 'vegetable-oil', 'sesame-oil',
  'soy-sauce', 'tamari', 'fish-sauce', 'vinegar', 'balsamic', 'worcestershire', 'hot-sauce', 'maple-syrup']);
const PLURALS = { leaf: 'leaves', loaf: 'loaves', potato: 'potatoes', tomato: 'tomatoes', chilli: 'chillies', zucchini: 'zucchini', squash: 'squash' };
const PROPER = /^(Arborio|Dijon|Worcestershire|Thai|Parmesan|Greek)\b/;

const lowerName = (name) => (PROPER.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));

function plural(label) {
  const cut = label.lastIndexOf(' ') + 1;
  const word = label.slice(cut);
  const many = PLURALS[word] || (/(s|sh|ch|x)$/.test(word) ? word + 'es' : word + 's');
  return label.slice(0, cut) + many;
}

/** Nearest kitchen fraction to x among steps that are allowed, as {v, text}. */
function fraction(x, allowed) {
  const whole = Math.floor(x + 1e-9);
  let best = null;
  for (const [f, sign] of FRACTIONS) {
    if (f && f !== 1 && !allowed.includes(sign)) continue;
    const v = whole + f;
    if (!best || Math.abs(v - x) < Math.abs(best.v - x) - 1e-9) best = { v, sign: f === 1 ? '' : sign, w: f === 1 ? whole + 1 : whole };
  }
  return { v: best.v, text: (best.w || !best.sign ? String(best.w) : '') + best.sign };
}
const drift = (v, x) => Math.abs(v - x) / x;

/** The plainest number within 8% of x (whole, then halves, then thirds under 1, then quarters). `small`: no 2¼ cloves. */
function countOf(x, small) {
  const steps = [[], ['½'], x < 1 ? ['¼', '⅓', '½', '⅔', '¾'] : small ? ['½'] : ['¼', '½', '¾']];
  let got;
  for (const s of steps) { got = fraction(x, s); if (got.v > 0 && drift(got.v, x) <= 0.08) return got; }
  return got.v > 0 ? got : { v: 0.25, text: '¼' };
}

function grams(g, unit = 'g') {
  const r = g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5;
  if (r < 1000) return `${r} ${unit}`;
  return `${Math.round(r / 50) / 20} ${unit === 'g' ? 'kg' : 'litre' + (Math.round(r / 50) / 20 === 1 ? '' : 's')}`;
}

function ounces(g) {
  const oz = g / 28.3495;
  if (Math.round(oz) >= 16) {
    const q = Math.round(oz / 4) / 4;
    if (drift(q, oz / 16) <= 0.02) return `${fraction(q, ['¼', '½', '¾']).text} lb`;
    const w = Math.round(oz);
    return `${Math.floor(w / 16)} lb ${w % 16 ? `${w % 16} oz` : ''}`.trim();
  }
  const r = oz >= 8 ? fraction(oz, []) : oz >= 2 ? fraction(oz, ['½']) : fraction(oz, ['¼', '½', '¾']);
  return r.v > 0 && drift(r.v, oz) <= 0.15 ? `${r.text} oz` : grams(g);
}

function spoons(g, cupG) {
  const tsp = g / (cupG / 48);
  if (tsp < 0.19) return 'a pinch';
  if (tsp < 2.75) return `${(tsp < 1 ? fraction(tsp, ['¼', '½', '¾']) : fraction(tsp, ['½'])).text} tsp`;
  return `${fraction(tsp / 3, tsp < 9 ? ['½'] : []).text} tbsp`;
}

/** Works out an amount as {qty, piece}; `piece` is set when it is a count of pieces. */
function measure(ing, g, units) {
  if (!Number.isFinite(g)) return { qty: '' };
  if (!(g > 0)) return { qty: '0 g' };
  if (ing && ing.piece) {
    const x = g / ing.piece.g;
    const animal = ing.aisle === 'meat' || ing.aisle === 'fish';
    const c = countOf(x, ing.piece.g < 20);
    // Big cuts vary too much to count, so they go by weight; so does anything a simple count would misstate.
    const ok = animal ? ing.piece.g <= 130 && drift(c.v, x) <= 0.08 && c.v >= 1 : drift(c.v, x) <= (ing.piece.g >= 100 ? 0.15 : 0.25);
    if (ok) return { qty: `${c.text} ${c.v > 1 ? plural(ing.piece.label) : ing.piece.label}`, piece: c };
  }
  const cupG = ing && ing.cupG;
  if (units === 'cups' && cupG) {
    const cups = g / cupG;
    if (cups < 0.23) return { qty: spoons(g, cupG) };
    const c = fraction(cups, cups < 3 ? ['¼', '⅓', '½', '⅔', '¾'] : cups < 6 ? ['½'] : []);
    return { qty: `${c.text} ${c.v > 1 ? 'cups' : 'cup'}` };
  }
  const spoonable = cupG && (['pantry', 'spices', 'chilled', 'none'].includes(ing.aisle) || (ing.aisle === 'produce' && ing.pack.g <= 30));
  if (spoonable && g <= (cupG / 16) * 4.2) return { qty: spoons(g, cupG) };
  const liquid = ing && LIQUIDS.has(ing.id);
  if (units === 'oz' || units === 'cups') {
    return { qty: liquid ? `${fraction(g / 29.57, g < 240 ? ['½'] : []).text} fl oz` : ounces(g) };
  }
  return { qty: grams(g, liquid ? 'ml' : 'g') };
}

/**
 * Kitchen amount for `g` grams: "350 g", "2 tbsp", "1½ cups", "2 onions". units: metric, cups or oz. In "cups",
 * things without a cup weight are given in ounces. Large cuts of meat go by weight even though they have a piece size.
 */
export function formatQty(cat, ingId, g, units = 'metric') {
  return measure(ingredient(cat, ingId), g, units).qty;
}
/** Same as formatQty. */
export const scaleText = formatQty;

/** {qty, name} that read correctly side by side: "2" + "red onions", "3 cloves" + "garlic", "350 g" + "chicken breast". */
function qtyAndName(cat, id, g, units) {
  const ing = ingredient(cat, id);
  const { qty, piece } = measure(ing, g, units);
  let name = lowerName(ing ? ing.name : id.replace(/-/g, ' '));
  if (!piece) return { qty: qty === 'a pinch' ? 'a pinch of' : qty, name };
  const label = ing.piece.label;
  const many = plural(label);
  const hit = new RegExp(`\\b(${many}|${label})\\b`, 'i').exec(name.split(' (')[0]);
  if (hit) {
    const form = piece.v > 1 ? many : label;
    name = name.slice(0, hit.index) + form + name.slice(hit.index + hit[0].length);
    if (piece.v <= 1) name = name.replace(/\bbreads\b/, 'bread');
    return { qty: piece.text, name };
  }
  if (/\bcan$/.test(label)) name = name.replace(/^canned /, '');
  return { qty, name };
}

/** Step text as an array of strings and {ing, qty, name} parts, for `servings` people. Joining qty + " " + name reads naturally. */
export function renderStep(cat, recipe, step, servings, units = 'metric') {
  const text = typeof step === 'string' ? step : step.text || '';
  const scale = (servings > 0 ? servings : servesOf(recipe)) / servesOf(recipe);
  const out = [];
  let from = 0;
  for (const m of text.matchAll(/\{([a-z0-9-]+)(?::(\d*\.?\d+))?\}/g)) {
    const rows = recipe.ingredients.filter((i) => i.id === m[1]);
    const known = ingredient(cat, m[1]);
    if (!rows.length && !known) continue; // not a token of ours: leave the text alone
    if (m.index > from) out.push(text.slice(from, m.index));
    from = m.index + m[0].length;
    if (!rows.length) { out.push(lowerName(known.name)); continue; }
    const g = rows.reduce((s, i) => s + i.g, 0) * scale * (m[2] ? Number(m[2]) : 1);
    out.push({ ing: m[1], ...qtyAndName(cat, m[1], g, units) });
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

// ---------------------------------------------------------------- dates (ISO strings, UTC maths, so no time zone or DST effects)

function utc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** ISO date `n` days after `iso` (n may be negative). */
export function addDays(iso, n) {
  return new Date(utc(iso) + n * 86400000).toISOString().slice(0, 10);
}

/** The seven ISO dates starting at `startISO`. */
export function weekDates(startISO) {
  return [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(startISO, n));
}

/** First day of the week holding `iso`; weekStart 0 = Sunday ... 6 = Saturday. */
export function weekStartOf(iso, weekStart = 1) {
  return addDays(iso, -((new Date(utc(iso)).getUTCDay() - weekStart + 7) % 7));
}
