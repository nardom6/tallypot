import * as E from "./engine.js";
import * as I from "./importer.js";
import * as S from "./store.js";
import { dish } from "./art.js";
import { html, raw, icon, $, toast, staleToast, sheet, drawSheet, sheetOpen, closeSheet, popped, keepFocus } from "./ui.js";

const N = S.native, app = $("#app"), nav = $("#nav");
let base, cat, view = {}, seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
const rng = () => E.makeRng(seed = (seed * 16807 + 11) >>> 0);
const art = r => raw(dish(r));

// ---- words ----
const DIETS = [["any", "Everything"], ["vegetarian", "Vegetarian"], ["vegan", "Vegan"], ["pescatarian", "Pescatarian"], ["keto", "Keto"], ["lowcarb", "Lower carb"], ["antiinflam", "Anti-inflammatory"], ["lowfodmap", "Lower FODMAP"]];
const ALLERGENS = [["gluten", "Gluten"], ["dairy", "Dairy"], ["egg", "Egg"], ["fish", "Fish"], ["shellfish", "Shellfish"], ["nuts", "Tree nuts"], ["peanut", "Peanut"], ["soy", "Soy"], ["sesame", "Sesame"], ["celery", "Celery"], ["mustard", "Mustard"], ["sulphites", "Sulphites"]];
const KIT = [["stovetop", "Stovetop (hob)"], ["oven", "Oven"], ["airfryer", "Air fryer"], ["microwave", "Microwave"], ["blender", "Blender"], ["slowcooker", "Slow cooker"]];
const WANT = [["highprotein", "High protein"], ["quick", "Quick"], ["comfort", "Comforting"], ["plants", "Plant-forward"], ["healthy", "Lighter"], ["budget", "Cheap"], ["family", "Family-friendly"], ["onepan", "One pan"]];
const TAGS = Object.fromEntries([...WANT, ["fresh", "Fresh"], ["spicy", "Spicy"], ["makeahead", "Make ahead"]]);
const AISLE = { produce: "Fruit and veg", meat: "Meat", fish: "Fish", chilled: "Dairy and chilled", bakery: "Bakery", pantry: "Cupboard", spices: "Herbs and spices", frozen: "Frozen" };
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ---- dates ----
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const utc = iso => new Date(iso + "T00:00:00Z"), dow = iso => utc(iso).getUTCDay();
const fmt = (iso, o) => utc(iso).toLocaleDateString(region() === "UK" ? "en-GB" : "en-US", { timeZone: "UTC", ...o });
const longDay = iso => iso === today() ? "today" : fmt(iso, { weekday: "long", month: "short", day: "numeric" });
const thisWeek = () => E.weekStartOf(today(), S.pref("weekStart"));
const weekName = w => { const t = thisWeek(); return w === t ? "This week" : w === E.addDays(t, 7) ? "Next week" : w === E.addDays(t, -7) ? "Last week" : `${fmt(w, { month: "short", day: "numeric" })} – ${fmt(E.addDays(w, 6), { month: "short", day: "numeric" })}`; };

// ---- derived state ----
const store = () => cat.stores.get(S.pref("store")), region = () => (cat && store()?.region) || "US";
const money = (n, plus) => { const s = new Intl.NumberFormat(region() === "UK" ? "en-GB" : "en-US", { style: "currency", currency: region() === "UK" ? "GBP" : "USD" }).format(Math.abs(n)); return (n < -0.004 ? "−" : plus && n > 0.004 ? "+" : "") + s; };
let memo = {};
function refresh() { memo = {}; cat = E.addRecipes(base, [...S.entries("r.")].map(e => ({ ...e[1], imported: true }))); }
function profile() {
  if (memo.P) return memo.P;
  const P = {}; for (const k of Object.keys(S.DEFAULTS)) P[k] = S.pref(k);
  P.store ||= "us-other";
  P.favourites = new Set([...S.entries("f.")].map(e => e[0])); P.feedback = new Map(S.entries("g.")); P.prices = Object.fromEntries(S.entries(`c.${P.store}.`));
  return memo.P = P;
}
const recipe = id => cat.recipes.get(id);
const mealsOf = w => { const o = {}; for (const d of E.weekDates(w)) { const m = S.get("m." + d); if (m && recipe(m.r)) o[d] = m; } return o; };
function haveSet(weeks) {
  const pantry = new Set(S.pref("pantry")), out = new Set();
  for (const id of cat.ingredients.keys ? cat.ingredients.keys() : Object.keys(cat.ingredients))
    if (weeks.every(w => S.get(`h.${w}.${id}`) || (pantry.has(id) && !S.get(`h.${w}.!${id}`)))) out.add(id);
  return out;
}
const ing = id => cat.ingredients.get ? cat.ingredients.get(id) : cat.ingredients[id];
const allIng = () => (cat.ingredients.values ? [...cat.ingredients.values()] : Object.values(cat.ingredients)).filter(i => i.id !== "water").sort((a, b) => a.name.localeCompare(b.name));
const listOf = weeks => E.buildList(cat, weeks.flatMap(w => Object.values(mealsOf(w)).map(m => ({ r: m.r, n: m.n }))), profile(), haveSet(weeks));
const recent = w => { const s = []; for (let i = 1; i <= 21; i++) { const m = S.get("m." + E.addDays(w, -i)); if (m) s.push(m.r); } return s; };
const facts = r => { const n = E.nutrition(cat, r); return html`<span>${r.minutes} min</span><span>${Math.round(n.kcal)} kcal</span><span>${Math.round(n.p)} g protein</span>`; };

// ---- planning ----
function planWeek(w, onlyEmpty) {
  const now = today(), wanted = S.pref("cookDays"), cur = mealsOf(w);
  const dates = E.weekDates(w).filter(d => d >= now && wanted.includes(dow(d)));
  if (!dates.length) return toast(w < thisWeek() ? "That week has passed. Plan this week or a later one." : "No cooking days are left this week. Try next week.");
  const keep = {}; for (const [d, m] of Object.entries(cur)) if (onlyEmpty || m.lock || m.cooked || !dates.includes(d)) keep[d] = m;
  const out = E.generateWeek(cat, dates, profile(), { keep, recent: recent(w), have: haveSet([w]), rng: rng() });
  const ch = {};
  for (const d of dates) if (!keep[d]) ch["m." + d] = out.meals[d] ? { r: out.meals[d].r, n: S.pref("people") } : null;
  for (const d of dates) if (keep[d] && out.meals[d] && out.meals[d].r !== keep[d].r && !keep[d].cooked) ch["m." + d] = { r: out.meals[d].r, n: keep[d].n };
  const n = Object.values(ch).filter(Boolean).length, undo = Object.keys(ch).length ? S.setMany(ch) : null;
  toast(out.unfilled?.length ? out.reason || "Not enough dinners fit your settings to fill every day." : n && out.overBudget ? `Cheapest week found is ${money(out.total)}, over your ${money(S.pref("budget"))} budget.` : n ? `${n} ${n === 1 ? "dinner" : "dinners"} planned.${out.reason ? " " + out.reason : ""}` : "Every day is already planned.", n ? "Undo" : "", undo);
}

// ---- screens ----
const TABS = [["week", "Week", "week"], ["list", "List", "list"], ["recipes", "Recipes", "book"], ["you", "Settings", "you"]];
function drawNav() { keepFocus(nav, drawTabs); }
function drawTabs() { const cur = { recipe: "recipes" }[view.name] || view.name; nav.innerHTML = html`<ul>${TABS.map(([id, t, i]) => html`<li><a href="#/${id}" data-k="nav-${id}" ${raw(cur === id ? 'aria-current="page"' : "")}><span>${icon(i)}</span>${t}</a></li>`)}</ul>`; }

function weekScreen() {
  const w = view.arg || thisWeek(), meals = mealsOf(w), L = listOf([w]), budget = S.pref("budget"), left = budget === null ? null : budget - L.total, dates = E.weekDates(w), P = profile(), count = Object.keys(meals).length;
  const costs = Object.entries(meals).map(([, m]) => E.portionCost(cat, recipe(m.r), P) * m.n), sum = costs.reduce((a, b) => a + b, 0) || 1, scale = budget ? Math.min(1, L.total / budget) : 1;
  const future = dates.some(d => d >= today()), empty = dates.some(d => d >= today() && !meals[d] && P.cookDays.includes(dow(d)));
  return html`<div class="top weekbar"><a class="icon" href="#/week/${E.addDays(w, -7)}" aria-label="Previous week" data-k="prev">${icon("left")}</a><h1 style="text-align:center">${weekName(w)}</h1><a class="icon" href="#/week/${E.addDays(w, 7)}" aria-label="Following week" data-k="next">${icon("right")}</a></div>
  <div class="two"><div class="side stack">
    <section class="tally" aria-label="Weekly total"><div><div class="big num">${money(L.total)}</div><div class="of">${budget === null ? "estimated at " + (store()?.name || "your store") : html`of ${money(budget)} at ${store()?.name}, estimated`}</div></div>
      ${count ? html`<div class="bar" aria-hidden="true">${costs.map(c => raw(`<i class="${left !== null && left < 0 ? "over" : ""}" style="width:${(c / sum * scale * 100).toFixed(1)}%"></i>`))}</div>` : ""}
      ${left !== null && html`<div>${left >= 0 ? html`<b class="num">${money(left)}</b> left to spend` : html`<b class="num">${money(-left)}</b> over budget. Swap a dinner or two to bring it down.`}</div>`}</section>
    ${future && html`<div class="wrap">${empty || !count ? html`<button class="btn go grow" data-act="plan" data-w="${w}" data-k="plan">${icon("dice")}${count ? "Fill empty days" : "Plan this week"}</button>` : html`<a class="btn go grow" href="#/list/${w}" data-k="golist">${icon("cart")}Shopping list</a>`}
      ${count > 0 && html`<button class="btn" data-act="redo" data-w="${w}" data-k="redo">${icon("dice")}Redo week</button>`}</div>`}
  </div>
  <ul class="days">${dates.map(d => { const m = meals[d], r = m && recipe(m.r), lost = !m && S.get("m." + d); return html`<li class="day ${d === today() ? "today" : ""}"><div class="d"><span aria-hidden="true">${fmt(d, { weekday: "short" })}</span><b aria-hidden="true">${+d.slice(8)}</b><span class="sr">${longDay(d)}</span></div>
    ${r ? html`<div class="meal ${m.cooked ? "done" : ""}"><a href="#/recipe/${r.id}/${d}" data-k="meal-${d}">${art(r)}<div class="grow"><h3>${r.name}</h3><div class="facts"><span>${r.minutes} min</span><span>${Math.round(E.nutrition(cat, r).kcal)} kcal</span><span>${money(E.portionCost(cat, r, P))} each</span></div>${(m.lock || m.cooked || m.n !== P.people) && html`<div class="wrap" style="margin-top:4px;gap:6px">${m.cooked && html`<span class="tag good">Cooked</span>`}${m.lock && html`<span class="tag">Kept</span>`}${m.n !== P.people && html`<span class="tag">For ${m.n}</span>`}</div>`}</div></a><button class="icon" data-act="meal" data-d="${d}" data-k="more-${d}" aria-label="Change ${r.name}">${icon("more")}</button></div>`
      : html`<button class="empty" data-act="pick" data-d="${d}" data-k="add-${d}">${icon("plus")}${lost ? "Recipe no longer available. Pick another" : "Add a dinner"}</button>`}</li>`; })}</ul></div>`;
}

const gotIt = (weeks, id, packs) => weeks.every(w => { const v = S.get(`k.${w}.${id}`); return v === true || (typeof v === "number" && v >= (packs || 0)); });
const packsNow = id => listOf(listWeeks()).groups.flatMap(g => g.items).find(i => i.id === id)?.packs || 1;
const listWeeks = () => { const t = thisWeek(), sel = view.weeks || (view.arg ? [view.arg] : null); if (sel) return sel; const n = E.addDays(t, 7), any = w => Object.keys(mealsOf(w)).some(d => d >= today()); return any(t) || !any(n) ? [t] : [n]; };
function listScreen() {
  const weeks = view.weeks = listWeeks(), L = listOf(weeks), t = thisWeek(), choices = [...new Set([0, 7, 14, 21].map(n => E.addDays(t, n)).concat(weeks))].sort(), P = profile(), manual = weeks.flatMap(w => [...S.entries(`x.${w}.`)].map(([u, v]) => ({ key: `x.${w}.${u}`, ...v })));
  const packs = Object.fromEntries(L.groups.flatMap(g => g.items.map(i => [i.id, i.packs]))), ticked = id => gotIt(weeks, id, packs[id]), need = L.groups.map(g => ({ ...g, items: g.items.filter(i => !i.have) })).filter(g => g.items.length), have = L.groups.flatMap(g => g.items.filter(i => i.have)), n = need.reduce((a, g) => a + g.items.length, 0) + manual.length, done = need.reduce((a, g) => a + g.items.filter(i => ticked(i.id)).length, 0) + manual.filter(m => m.done).length, b = S.pref("budget");
  return html`<div class="top"><h1>Shopping list</h1><button class="btn" data-act="shop" data-k="shop" ${raw(n ? "" : "disabled")}>${icon("share")}Send or shop</button></div>
  <div class="two"><div class="side stack"><div class="scroll" role="group" aria-label="Weeks on this list">${choices.map(w => html`<button class="chip" data-act="lweek" data-w="${w}" data-k="lw-${w}" aria-pressed="${String(weeks.includes(w))}"><span class="on">${icon("check")}</span>${weekName(w)}</button>`)}</div>
    <div class="field"><label for="lstore">Shopping at</label><select id="lstore" data-ch="store">${storeOptions()}</select></div>
    <section class="tally"><div><div class="big num">${money(L.total)}</div><div class="of">estimated${b !== null && weeks.length === 1 ? ` of ${money(b)} budget` : ""}</div></div><div>${done} of ${n} in the basket</div><div class="bar" aria-hidden="true"><i style="min-width:0;width:${n ? Math.round(done / n * 100) : 0}%"></i></div></section>
    <p class="hint">Prices are estimates, not live store prices. Tap a price to put in what you really pay and Tallypot will remember it for this store.</p></div>
  <div class="stack">${!n && !have.length ? html`<div class="card stack"><h2>Nothing to buy yet</h2><p>Plan a week and everything you need shows up here, sorted by aisle.</p><a class="btn go" href="#/week/${weeks[0]}">Plan dinners</a></div>` : ""}
    ${need.map(g => html`<section class="aisle"><h2>${AISLE[g.aisle]}</h2><ul class="items">${g.items.map(i => html`<li><button class="tick" role="checkbox" aria-checked="${String(ticked(i.id))}" data-act="tick" data-id="${i.id}" data-k="t-${i.id}"><span class="box">${icon("check")}</span><span class="grow"><span class="nm">${i.name}</span><span class="small muted">${i.packs} × ${i.packLabel} (${packSize(i.id)})${P.allergens.filter(a => ing(i.id).flags.includes("vary-" + a)).map(a => `. Check it has no ${ALLERGENS.find(x => x[0] === a)[1].toLowerCase()}`)}</span></span></button><button class="price num" data-act="price" data-id="${i.id}" data-k="p-${i.id}" aria-label="${i.name}, ${money(i.cost)}. Correct the price">${money(i.cost)}</button><button class="icon" data-act="item" data-id="${i.id}" data-k="i-${i.id}" aria-label="More about ${i.name}">${icon("more")}</button></li>`)}</ul></section>`)}
    ${L.extras.length > 0 && html`<section class="aisle"><h2>From your own recipes</h2><p class="hint" style="padding-bottom:6px">Not priced, so not in the total.</p><ul class="items">${L.extras.map(x => html`<li><button class="tick" role="checkbox" aria-checked="${String(weeks.every(w => S.get(`k.${w}.${extraKey(x)}`)))}" data-act="etick" data-id="${extraKey(x)}" data-k="e-${extraKey(x)}"><span class="box">${icon("check")}</span><span class="grow"><span class="nm">${x.text}${times(x)}</span><span class="small muted">${x.recipe}</span></span></button></li>`)}</ul></section>`}
    <section class="aisle"><h2>Anything else</h2>${manual.length > 0 && html`<ul class="items" style="margin-bottom:10px">${manual.map(m => html`<li><button class="tick" role="checkbox" aria-checked="${String(!!m.done)}" data-act="xtick" data-key="${m.key}" data-k="${m.key}"><span class="box">${icon("check")}</span><span class="nm">${m.name}</span></button><button class="icon" data-act="xdel" data-key="${m.key}" aria-label="Remove ${m.name}">${icon("close")}</button></li>`)}</ul>`}
      <form class="row" data-form="xadd"><label class="sr" for="xname">Add something to the list</label><input id="xname" name="name" type="text" maxlength="80" autocomplete="off" placeholder="Milk, coffee, bin bags…"><button class="btn">Add</button></form></section>
    ${have.length > 0 && html`<section class="aisle"><h2>You already have</h2><p class="hint" style="padding-bottom:6px">Left off the total. Running low? Put it back on the list.</p><ul class="items">${have.map(i => html`<li><div class="tick"><span class="nm">${i.name}</span></div><button class="btn plain" data-act="need" data-id="${i.id}" data-k="n-${i.id}" aria-label="Put ${i.name} on the list">Need it</button></li>`)}</ul></section>`}</div></div>`;
}
const packSize = id => { const g = ing(id).pack.g, u = S.pref("units"), us = region() === "US" && u !== "metric"; return us ? (g >= 454 ? `${+(g / 453.6).toFixed(1)} lb` : `${+(g / 28.35).toFixed(1)} oz`) : g >= 1000 ? `${+(g / 1000).toFixed(2)} kg` : `${g} g`; };
const storeOptions = () => ["US", "UK"].map(R => html`<optgroup label="${R === "US" ? "United States" : "United Kingdom"}">${[...cat.stores.values()].filter(s => s.region === R).map(s => html`<option value="${s.id}" ${raw(s.id === S.pref("store") ? "selected" : "")}>${s.name}</option>`)}</optgroup>`);

const filt = { q: "", tag: "all", all: false };
function recipesMatching() {
  const P = profile(), q = filt.q.trim().toLowerCase();
  return [...cat.recipes.values()].filter(r => (filt.tag === "all" || (filt.tag === "fav" ? P.favourites.has(r.id) : filt.tag === "mine" ? r.imported : E.autoTags(cat, r).includes(filt.tag)))
    && (!q || (r.name + " " + r.cuisine + " " + r.ingredients.map(i => ing(i.id)?.name).join(" ")).toLowerCase().includes(q)) && (filt.all || r.imported || !E.blockers(cat, r, P).length)).sort((a, b) => !!b.imported - !!a.imported || a.name.localeCompare(b.name));
}
const tile = (r, attrs) => html`<a class="tile" ${attrs} data-k="r-${r.id}">${profile().favourites.has(r.id) && html`<span class="heart">${icon("heart")}<span class="sr">Favourite</span></span>`}${art(r)}<div><h3>${r.name}</h3><div class="facts"><span>${r.minutes} min</span><span>${money(E.portionCost(cat, r, profile()))} each</span></div></div></a>`;
function grid() { const rs = recipesMatching(), P = profile(); return html`<p class="hint" role="status">${rs.length} ${rs.length === 1 ? "dinner" : "dinners"}${filt.all ? "" : " that fit your settings"}</p>${rs.length ? html`<div class="grid">${rs.map(r => tile(r, html`href="#/recipe/${r.id}"`))}</div>` : html`<div class="card stack"><h2>No matches</h2><p>${filt.tag === "fav" ? "Tap the heart on a recipe to keep it here." : filt.tag === "mine" ? "Add a recipe from a link, a photo or pasted text." : "Try another word, or include dinners outside your settings."}</p></div>`}`; }
function recipesScreen() {
  const tags = [["all", "All"], ["fav", "Favourites"], ["mine", "My recipes"], ...WANT, ["spicy", "Spicy"], ["makeahead", "Make ahead"]];
  return html`<div class="top"><h1>Recipes</h1><button class="btn" data-act="import" data-k="import">${icon("plus")}Add your own</button></div><div class="stack"><div class="sticky stack"><div><label class="sr" for="q">Search by dish or ingredient</label><input id="q" type="search" data-in="q" value="${filt.q}" placeholder="Search by dish or ingredient" autocomplete="off"></div>
    <div class="scroll" role="group" aria-label="Filter">${tags.map(([id, t]) => html`<button class="chip" data-act="tag" data-v="${id}" data-k="tag-${id}" aria-pressed="${String(filt.tag === id)}">${t}</button>`)}</div></div>
    <label class="row"><input type="checkbox" data-ch="all" ${raw(filt.all ? "checked" : "")} style="width:22px;height:22px">Include dinners outside my settings</label><div id="grid" class="stack">${grid()}</div></div>`;
}

function recipeScreen() {
  const r = recipe(view.arg); if (!r) return html`<div class="top"><h1>Recipe not found</h1></div><a class="btn" href="#/recipes">All recipes</a>`;
  const d = view.arg2, m = d && S.get("m." + d), n = view.n ||= (m?.r === r.id && m.n) || S.pref("people"), P = profile(), nu = E.nutrition(cat, r), info = E.dietInfo(cat, r), block = E.blockers(cat, r, P), warn = E.warnings ? E.warnings(cat, r, P) : [], u = S.pref("units"), fav = P.favourites.has(r.id), fb = P.feedback.get(r.id);
  return html`<div class="top"><button class="icon" data-act="back" aria-label="Back" data-k="back">${icon("left")}</button><span class="grow"></span><button class="icon" data-act="fav" data-id="${r.id}" data-k="fav" aria-pressed="${String(fav)}" aria-label="Favourite">${icon("heart", fav ? "fill" : "")}</button>${r.imported && html`<button class="icon" data-act="delrecipe" data-id="${r.id}" aria-label="Delete this recipe">${icon("trash")}</button>`}</div>
  <article class="two"><div class="side stack"><div class="hero">${art(r)}<div class="stack" style="gap:6px"><h1>${r.name}</h1><p class="muted">${r.blurb}</p></div></div>
    <div class="macro num"><div><b>${Math.round(nu.kcal)}</b><span>kcal</span></div><div><b>${Math.round(nu.p)} g</b><span>protein</span></div><div><b>${Math.round(nu.c)} g</b><span>carbs</span></div><div><b>${Math.round(nu.f)} g</b><span>fat</span></div></div>
    <p class="small muted" style="text-align:center">Per serving, about ${money(E.portionCost(cat, r, P))} at ${store()?.name}. All estimates.</p>
    ${block.length > 0 && html`<div class="note bad"><b>Outside your settings:</b> ${block.join(", ")}.</div>`}${[...warn, ...brandNotes(r, P)].map(x => html`<div class="note">${x}</div>`)}
    <div class="wrap" style="justify-content:center"><span class="tag">${r.minutes} min</span>${E.autoTags(cat, r).map(t => TAGS[t] && html`<span class="tag">${TAGS[t]}</span>`)}</div>
    <p class="small muted" style="text-align:center">${info.allergens.length ? "Contains " + info.allergens.map(a => (ALLERGENS.find(x => x[0] === a) || [a, a])[1].toLowerCase()).join(", ") + ". " : info.unknown?.length ? "" : "No listed allergens. "}${info.unknown?.length ? "Some lines couldn't be checked for allergens. " : ""}Always check the labels.</p>
    <div class="wrap"><a class="btn go grow" href="#/cook/${r.id}/${d || "-"}/${n}" data-k="cook">${icon("pan")}Start cooking</a><button class="btn grow" data-act="addto" data-id="${r.id}" data-k="addto">${icon("plus")}Add to a day</button></div></div>
  <div class="stack-l"><section class="card"><div class="row" style="flex-wrap:wrap"><h2 class="grow">Ingredients</h2><div class="step" role="group" aria-label="Servings"><button class="icon" data-act="n" data-v="-1" data-k="n-" aria-label="Fewer servings" ${raw(n <= 1 ? "disabled" : "")}>${icon("minus")}</button><output aria-live="polite">${n}<span class="sr"> servings</span></output><button class="icon" data-act="n" data-v="1" data-k="n+" aria-label="More servings" ${raw(n >= 20 ? "disabled" : "")}>${icon("plus")}</button></div></div>
      <div class="wrap" role="group" aria-label="Units" style="margin:10px 0">${[["metric", "Grams"], ["cups", "Cups and spoons"], ["oz", "Ounces"]].map(([v, t]) => html`<button class="chip" data-act="pref1" data-p="units" data-v="${v}" data-k="u-${v}" aria-pressed="${String(u === v)}">${t}</button>`)}</div>
      <ul class="ings">${r.ingredients.map(i => html`<li><span class="q num">${E.formatQty(cat, i.id, i.g * n / r.serves, u)}</span><span>${ing(i.id)?.name}${i.note && html`<span class="muted">, ${i.note}</span>`}</span></li>`)}${(r.extras || []).map(x => html`<li><span class="q muted">as written</span><span>${x}${n !== r.serves && html` <span class="muted">(for ${r.serves})</span>`}</span></li>`)}</ul></section>
    <section class="card"><h2>Method</h2><ol class="steps">${r.steps.map(s => html`<li><span>${stepText(r, s, n)}${s.timerMin && html` <span class="tag">${s.timerMin} min</span>`}</span></li>`)}</ol></section>
    <section class="card stack"><h2>How was it?</h2><p class="hint">Good ones come round again. The others stay out of your plans.</p><div class="wrap">${[[1, "Make it again", "up"], [-1, "Not for us", "down"]].map(([v, t, i]) => html`<button class="chip" data-act="fb" data-id="${r.id}" data-v="${v}" data-k="fb${v}" aria-pressed="${String(fb === v)}">${icon(i)}${t}</button>`)}</div></section>${r.sourceUrl && /^https?:/.test(r.sourceUrl) && html`<p class="small">From <a href="${r.sourceUrl}" target="_blank" rel="noopener noreferrer">${new URL(r.sourceUrl).hostname}</a></p>`}</div></article>`;
}
const stepText = (r, s, n) => E.renderStep(cat, r, s, n, S.pref("units")).map(p => typeof p === "string" ? p : html`<span class="q-in">${p.qty} ${p.name.replace(/ \(.*\)/, "").toLowerCase()}</span>`);

/** Ingredients whose recipe differs by brand: safe to plan, but the shopper has to pick the right one. */
function brandNotes(r, P) {
  const names = f => r.ingredients.map(i => ing(i.id)).filter(i => i?.flags.includes(f)).map(i => i.name.toLowerCase()).join(", "), out = [], c = names("vary-rennet");
  for (const a of P.allergens) { const g = names("vary-" + a), t = (ALLERGENS.find(x => x[0] === a) || [a, a])[1].toLowerCase(); if (g) out.push(`Some brands contain ${t}. Choose one without it: ${g}.`); }
  if (c && ["vegetarian", "vegan"].includes(P.diet)) out.push(`Some brands use animal rennet. Look for vegetarian: ${c}.`);
  return out;
}

// ---- cook mode ----
const TIMERS = "tallypot.timers";
let timers = [], wake = null, audio = null;
function cookScreen() {
  const r = recipe(view.arg); if (!r) return html`<a class="btn" href="#/recipes">All recipes</a>`;
  const n = +view.arg3 || S.pref("people"), i = Math.min(view.i || 0, r.steps.length), s = r.steps[i], last = i === r.steps.length;
  return html`<div class="cook"><div class="stack" style="padding:10px 16px 0;max-width:720px;width:100%;margin:auto"><div class="row"><button class="icon" data-act="back" aria-label="Leave cooking" data-k="leave">${icon("close")}</button><h1 class="grow clamp" style="font-size:1.0625rem">${r.name}</h1><button class="btn plain" data-act="cooking-ings" data-k="ci">Ingredients</button></div><div class="pips" aria-hidden="true">${r.steps.map((_, j) => raw(`<i class="${j <= i ? "on" : ""}"></i>`))}</div></div>
    <div class="scrollbox"><div class="mid">${last ? html`<div class="hero">${art(r)}<h2 style="font-size:1.75rem" tabindex="-1" id="say">Dinner's ready</h2><p>How was it? Your answer shapes the next plan.</p><div class="wrap">${[[1, "Make it again", "up"], [-1, "Not for us", "down"]].map(([v, t, ic]) => html`<button class="chip" data-act="fb" data-id="${r.id}" data-v="${v}" data-k="cfb${v}" aria-pressed="${String(profile().feedback.get(r.id) === v)}">${icon(ic)}${t}</button>`)}</div></div>`
      : html`<p class="muted">Step ${i + 1} of ${r.steps.length}</p><p class="say" id="say" tabindex="-1">${stepText(r, s, n)}</p>${s.timerMin && !timers.some(t => t.step === r.id + i) && html`<button class="btn" data-act="timer" data-min="${s.timerMin}" data-step="${r.id + i}" data-label="Step ${i + 1}" data-k="tm">${icon("clock")}Start ${s.timerMin} minute timer</button>`}`}<div id="timers" class="stack">${timerRows()}</div></div></div>
    <div class="foot"><button class="btn" data-act="cstep" data-v="-1" data-k="cb" ${raw(i ? "" : "disabled")}>Back</button>${last ? html`<button class="btn go" data-act="cooked" data-d="${view.arg2}" data-k="cn">Finish</button>` : html`<button class="btn go" data-act="cstep" data-v="1" data-k="cn">${i === r.steps.length - 1 ? "Done" : "Next step"}</button>`}</div></div>`;
}
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const timerRows = () => [N && timers.length > 0 && !N.canNotify() && html`<p class="hint">Notifications are off for Tallypot, so timers only ring while it's open.</p>`, ...timers.map(t => html`<div class="timer ${t.rang ? "up" : ""}"><b class="num" data-t="${t.id}">${t.rang ? "0:00" : clock(t.end - Date.now())}</b><span class="grow">${t.label}${t.rang ? ": time's up" : ""}</span><button class="icon" style="color:inherit" data-act="tstop" data-id="${t.id}" aria-label="${t.rang ? "Dismiss" : "Cancel"} timer for ${t.label}">${icon("close")}</button></div>`)];
/** In the app the phone rings a timer even when Tallypot is closed, so its timers are kept and can still be cancelled after a restart. */
function keepTimers() { if (N) try { localStorage.setItem(TIMERS, JSON.stringify(timers)); } catch { /* storage full: they still ring */ } }
function dropTimers(gone) { const out = timers.filter(gone); timers = timers.filter(t => !out.includes(t)); if (out.some(t => t.rang)) $("#alarm").textContent = $("#live").textContent = ""; if (N) out.forEach(t => N.clearTimer(t.id)); keepTimers(); }
function loadTimers() {
  if (!N) return;
  try { const kept = JSON.parse(localStorage.getItem(TIMERS)); timers = Array.isArray(kept) ? kept.filter(t => t && typeof t.id === "string" && Number.isFinite(t.end) && typeof t.label === "string" && typeof t.name === "string") : []; } catch { timers = []; }
  dropTimers(t => t.end < Date.now() - 3600000);
  // A restart or a force stop makes Android forget its alarms, so set them again; the same id never rings twice.
  if (N.canNotify()) for (const t of timers) if (!t.rang && t.end > Date.now()) ringAt(t);
}
const ringAt = t => N?.setTimer(t.id, t.end, `${t.name}, ${t.label.toLowerCase()}`);
/** The phone's alarm makes the noise when it's allowed to; otherwise the page does. */
const phoneRings = () => !!N && N.canNotify();
let rings = phoneRings();
function beep() { try { audio ||= new AudioContext(); audio.resume(); } catch { return; } for (let i = 0; i < 6; i++) { const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * .45; o.frequency.value = i % 2 ? 880 : 660; g.gain.setValueAtTime(.25, at); g.gain.exponentialRampToValueAtTime(.001, at + .4); o.connect(g).connect(audio.destination); o.start(at); o.stop(at + .42); } }
setInterval(() => {
  let rang = false;
  for (const t of timers) { if (!t.rang && Date.now() >= t.end) { t.rang = rang = true; if (!phoneRings()) { beep(); navigator.vibrate?.([400, 200, 400, 200, 400]); } $("#alarm").textContent = `${t.label}: time's up`; if (view.name !== "cook") toast(`${t.name}, ${t.label.toLowerCase()}: time's up`, "Stop", () => dropTimers(x => x === t)); } const el = document.querySelector(`[data-t="${t.id}"]`); if (el && !t.rang) el.textContent = clock(t.end - Date.now()); }
  if (rang) keepTimers();
  if (N && timers.length && rings !== phoneRings()) { rings = !rings; rang = true; }
  if (rang && $("#timers")) $("#timers").innerHTML = html`${timerRows()}`;
}, 500);
async function stayAwake() { if (N) return N.keepAwake(view.name === "cook"); if (view.name === "cook" && !wake && document.visibilityState === "visible") try { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => wake = null); if (view.name !== "cook") wake?.release(); } catch { wake = null; } }

// ---- settings and first run share these ----
const chips = (p, opts, multi) => html`<div class="wrap" role="group">${opts.map(([v, t]) => { const on = multi ? S.pref(p).includes(v) : S.pref(p) === v; return html`<button type="button" class="chip" data-act="${multi ? "prefn" : "pref1"}" data-p="${p}" data-v="${v}" data-k="${p}-${v}" aria-pressed="${String(on)}"><span class="on">${icon("check")}</span>${t}</button>`; })}</div>`;
const picker = (p, label, hint) => html`<div class="field"><label for="pk-${p}">${label}</label><span class="hint">${hint}</span>${S.pref(p).length > 0 && html`<div class="wrap">${S.pref(p).map(id => html`<button type="button" class="chip" data-act="unpick" data-p="${p}" data-v="${id}" aria-label="Remove ${ing(id)?.name}">${ing(id)?.name}${icon("close")}</button>`)}</div>`}<select id="pk-${p}" data-ch="pick" data-p="${p}"><option value="">Choose an ingredient…</option>${allIng().filter(i => !S.pref(p).includes(i.id)).map(i => html`<option value="${i.id}">${i.name}</option>`)}</select></div>`;
const numField = (p, label, hint, min, max) => html`<div class="field"><label for="nf-${p}">${label}</label><span class="hint" id="nh-${p}">${hint}</span><input id="nf-${p}" type="number" inputmode="decimal" min="${min}" max="${max}" step="any" data-ch="num" data-p="${p}" aria-describedby="nh-${p}" value="${S.pref(p) ?? ""}"></div>`;
const secShop = () => html`<div class="field"><label for="sstore">Where do you shop?</label><select id="sstore" data-ch="store"><option value="" ${raw(S.pref("store") ? "disabled" : "disabled selected")}>Choose a store…</option>${storeOptions()}</select></div>
  ${numField("budget", `Weekly dinner budget (${region() === "UK" ? "£" : "$"})`, "Leave it empty for no limit.", 5, 2000)}
  <div class="row"><span class="lab grow" id="ppl">People eating</span><div class="step" role="group" aria-labelledby="ppl"><button type="button" class="icon" data-act="people" data-v="-1" data-k="pp-" aria-label="Fewer people">${icon("minus")}</button><output aria-live="polite">${S.pref("people")}</output><button type="button" class="icon" data-act="people" data-v="1" data-k="pp+" aria-label="More people">${icon("plus")}</button></div></div>`;
const secDiet = () => html`<div class="stack"><span class="lab">How do you eat?</span>${chips("diet", DIETS)}${S.pref("diet") === "lowfodmap" && html`<p class="hint">Leaves out ingredients commonly listed as high FODMAP. It can't judge portion sizes, so check with your dietitian.</p>`}${S.pref("diet") === "antiinflam" && html`<p class="hint">Leaves out red and processed meat and added sugar.</p>`}</div><div class="stack"><span class="lab">Allergies: never include</span>${chips("allergens", ALLERGENS, 1)}<p class="hint">Based on typical ingredients. Brands differ, so always read the label.</p></div>${picker("never", "Foods you never want", "Dinners with these are left out completely.")}`;
const secKitchen = () => html`<div class="stack"><span class="lab">What can you cook with?</span>${chips("equipment", KIT, 1)}</div><div class="stack"><span class="lab">What matters most?</span>${chips("priorities", WANT, 1)}</div>`;
const secPantry = () => html`<div class="stack"><span class="lab">Always in your kitchen</span><p class="hint">Nothing is assumed. Tick what you really keep in and it stays off the bill.</p>${chips("pantry", allIng().filter(i => i.flags.includes("staple") || S.pref("pantry").includes(i.id)).map(i => [i.id, i.name]), 1)}</div>`;
const secDays = () => html`<div class="field"><label for="wstart">Your week starts on</label><select id="wstart" data-ch="wstart">${DAY.map((d, i) => html`<option value="${i}" ${raw(i === S.pref("weekStart") ? "selected" : "")}>${d}</option>`)}</select></div><div class="stack"><span class="lab">Plan dinners for</span><div class="wrap" role="group">${[0, 1, 2, 3, 4, 5, 6].map(i => (i + S.pref("weekStart")) % 7).map(i => html`<button type="button" class="chip" data-act="cookday" data-v="${i}" data-k="cd-${i}" aria-pressed="${String(S.pref("cookDays").includes(i))}">${DAY[i].slice(0, 3)}</button>`)}</div></div>`;

const STEPS = [["The shop", secShop], ["The food", secDiet], ["The kitchen", () => html`${secKitchen()}${secDays()}`], ["The cupboard", secPantry]];
function welcomeScreen() {
  const i = +view.arg || 0;
  if (!i) { const rs = [...base.recipes.values()], pick = f => rs.find(r => r.form === f) || rs[0]; return html`<div class="welcome stack-l"><div class="brand"><img src="icons/icon.svg" alt="" width="36" height="36" style="border-radius:9px">Tallypot</div><div class="spread">${["bowl", "plate", "tray"].map(f => art(pick(f)))}</div><div class="stack"><h1 style="font-size:2.25rem">A week of dinners that adds up</h1><p style="font-size:1.125rem">Give Tallypot your budget, your store and your tastes. You get seven dinners and one shopping list, with the total worked out before you leave the house.</p></div><div class="stack"><a class="btn go wide" href="#/welcome/1">Set up my week</a>${!N && html`<button class="btn plain wide" data-act="join" data-k="join">Join someone's household</button>`}</div><p class="hint">${N ? "No account, and no internet needed. Your plan stays on this phone." : "No account. Your plan stays on this phone unless you share it with your household."}</p></div>`; }
  const [t, body] = STEPS[i - 1], last = i === STEPS.length;
  return html`<div class="welcome stack-l"><div class="row"><a class="icon" href="#/welcome/${i - 1}" aria-label="Back">${icon("left")}</a><div class="grow"><p class="small muted">${i} of ${STEPS.length}</p><h1>${t}</h1></div></div>${body()}${view.err && html`<p class="err" role="alert">${view.err}</p>`}<button class="btn go wide" data-act="wnext" data-v="${i}" data-k="wnext">${last ? "Plan my first week" : "Continue"}</button></div>`;
}
const syncLine = () => S.sync.error || (S.sync.at ? "Up to date." : "Syncing…");
let offline = !!N;
const offlineLine = () => N ? "Works without internet. Everything Tallypot needs is in the app." : offline ? "Ready to use without internet." : "Not ready to use without internet yet. Keep the app open for a moment while it downloads.";
function youScreen() {
  const h = S.household();
  return html`<div class="top"><h1>Settings</h1></div><div class="stack-l"><p class="hint">Changes apply to the next dinners you plan. What's already on the week stays put.</p>
  <section class="card stack-l"><h2>Shop and budget</h2>${secShop()}</section><section class="card stack-l"><h2>Food</h2>${secDiet()}${picker("less", "Show less often", "Still allowed, just not every week.")}<div class="stack">${numField("kcal", "Calorie target per serving", "Optional. Plans lean towards it.", 300, 1200)}${numField("protein", "Protein target per serving, in grams", "Optional.", 5, 90)}</div></section>
  <section class="card stack-l"><h2>Kitchen</h2>${secKitchen()}${secDays()}<div class="stack"><span class="lab">Units</span>${chips("units", [["metric", "Grams"], ["cups", "Cups and spoons"], ["oz", "Ounces"]])}</div></section><section class="card stack-l"><h2>Cupboard</h2>${secPantry()}</section>
  <section class="card stack"><h2>Household</h2>${h ? html`<p>Everyone with this code shares the same plan, list, favourites and settings.</p><p class="big num" style="font:750 1.75rem var(--head)">${h.code}</p><p class="hint" id="syncline">${syncLine()}</p><div id="members">${(view.members || []).map(m => html`<div class="row small">${icon("people")}<span class="grow">${m.device}${m.you && " (this one)"}</span>${!m.you && html`<button class="btn plain" data-act="kick" data-id="${m.id}" data-name="${m.device}" data-k="kick-${m.id}" aria-label="Remove ${m.device}">Remove</button>`}</div>`)}</div><div class="wrap"><button class="btn" data-act="sharecode">${icon("share")}Send the code</button><button class="btn bad" data-act="leave" data-k="leave">Leave household</button></div>`
    : S.server.ok ? html`<p>Plan and shop together. Ticks, swaps and favourites show up on every phone.</p><div class="wrap"><button class="btn go" data-act="newhouse" data-k="newhouse">${icon("people")}Start a household</button><button class="btn" data-act="join" data-k="join">Join with a code</button></div>${S.sync.error && html`<p class="err">${S.sync.error}</p>`}`
    : N ? html`<p>This app keeps your plan on this phone and doesn't sync with other phones. To move your plan, save a backup and restore it in Tallypot on the other phone. To pass on the shopping list, open List and tap Send or shop.</p>`
    : html`<p>Sharing needs the Tallypot server, and this copy can't reach one. Everything else works without it.</p><button class="btn" data-act="recheck" data-k="recheck">Check again</button>`}</section>
  <section class="card stack"><h2>Your data</h2><p id="offline">${offlineLine()}</p><p class="hint">Saved on this phone. Keep a backup if you'd miss it.</p><div class="wrap"><button class="btn" data-act="backup">Save a backup</button><label class="btn" tabindex="0" data-k="restore">Restore a backup<input class="sr" type="file" accept="application/json,.json" data-ch="restore" tabindex="-1"></label><button class="btn bad" data-act="wipe" data-k="wipe">Erase everything</button></div></section>
  <p class="hint">Prices, calories and macros are estimates worked out from a built-in ingredient table. Tallypot isn't connected to any of the stores it names.</p></div>`;
}

// ---- sheets ----
function mealSheet(d) {
  const m = S.get("m." + d), r = recipe(m?.r); if (!r) return;
  const opt = (act, ic, t, x = "") => html`<li><button class="opt" data-act="${act}" data-d="${d}" data-k="o-${act}">${icon(ic)}<span class="grow">${t}</span>${x}</button></li>`;
  sheet(r.name, () => { const m = S.get("m." + d); if (!m) return ""; return html`<p class="muted">${longDay(d).replace(/^t/, "T")}</p><div class="row"><span class="grow lab" id="ms">Servings</span><div class="step" role="group" aria-labelledby="ms"><button class="icon" data-act="mn" data-d="${d}" data-v="-1" data-k="mn-" aria-label="Fewer servings" ${raw(m.n <= 1 ? "disabled" : "")}>${icon("minus")}</button><output aria-live="polite">${m.n}</output><button class="icon" data-act="mn" data-d="${d}" data-v="1" data-k="mn+" aria-label="More servings" ${raw(m.n >= 20 ? "disabled" : "")}>${icon("plus")}</button></div></div>
    <ul class="opts">${opt("swap", "swap", "Swap for something else")}${opt("move", "move", "Move to another day")}${opt("lock", m.lock ? "unlock" : "lock", m.lock ? "Stop keeping this one" : "Keep when I redo the week")}${opt("cookedtoggle", "check", m.cooked ? "Not cooked after all" : "Mark as cooked")}${opt("remove", "trash", "Take it off the week")}</ul>`; });
}
function swapSheet(d) {
  const w = E.weekStartOf(d, S.pref("weekStart")), meals = mealsOf(w), had = meals[d], budget = S.pref("budget"), left = budget === null ? Infinity : budget - listOf([w]).total;
  const all = E.swapOptions(cat, d, Object.fromEntries(Object.entries(meals).map(([k, m]) => [k, { r: m.r, n: m.n }])), profile(), { have: haveSet([w]), recent: recent(w), rng: rng(), limit: 500 });
  const best = all.slice(0, 8), cheap = all.filter(o => !best.includes(o)).sort((a, b) => a.delta - b.delta).slice(0, 5);
  const row = o => { const r = recipe(o.r); return html`<button class="opt" data-act="setmeal" data-d="${d}" data-id="${r.id}">${art(r)}<span class="grow"><span class="nm">${r.name}</span><span class="facts">${facts(r)}</span></span><span class="num ${o.delta > .004 ? "upp" : "down"}" style="text-align:right">${Math.abs(o.delta) < .005 ? "no change" : money(o.delta, true)}${o.delta > left && o.delta > .004 && html`<span class="small muted" style="display:block;font-weight:500">over budget</span>`}</span></button>`; };
  sheet(had ? "Swap for" : "Pick a dinner", () => html`<p class="hint">${had ? "The amount shows what each one does to your total." : "The amount shows what each one adds to your total."}</p>${all.length ? html`<div class="opts">${best.map(row)}</div>${cheap.length > 0 && html`<h3>Easiest on the budget</h3><div class="opts">${cheap.map(row)}</div>`}` : html`<p>Nothing else fits your diet, allergies and kitchen. Loosen a setting to see more.</p>`}<div class="wrap"><button class="btn grow" data-act="reswap" data-d="${d}" data-k="reswap">${icon("dice")}Show others</button><button class="btn grow" data-act="browse">Browse all recipes</button></div>`);
}
function daySheet(title, pick, from) {
  const t = thisWeek(), days = [0, 7, 14, 21].flatMap(n => E.weekDates(E.addDays(t, n))).filter(d => d >= today() && d !== from);
  sheet(title, () => html`<div class="opts">${days.map(d => { const m = S.get("m." + d), r = m && recipe(m.r); return html`<button class="opt" data-act="day" data-d="${d}"><span class="grow"><span class="nm">${longDay(d).replace(/^t/, "T")}</span><span class="small muted">${r ? r.name : "Free"}</span></span>${icon("right")}</button>`; })}</div>`);
  view.pick = pick;
}
function shopSheet() {
  const s = store(), items = listOf(listWeeks()).groups.flatMap(g => g.items.filter(i => !i.have)), q = i => encodeURIComponent(i.name.replace(/\(.*?\)/g, "").trim());
  sheet("Send or shop", () => html`<div class="wrap"><button class="btn grow" data-act="copylist" data-k="copylist">${icon("copy")}Copy the list</button>${(N || navigator.share) && html`<button class="btn grow" data-act="sharelist" data-k="sharelist">${icon("share")}Send it</button>`}</div>
    ${s?.search ? html`<h3>Shop online at ${s.name}</h3><p class="hint">Each one opens a search at ${s.name}. Add it to your basket there, come back and carry on. Opening an item ticks it off here.</p><div class="opts">${items.map(i => html`<a class="opt" style="text-decoration:none;color:inherit" target="_blank" rel="noopener noreferrer" href="${s.search.replace("{q}", q(i))}" data-act="opened" data-id="${i.id}" data-k="s-${i.id}"><span class="grow"><span class="nm">${i.name}</span><span class="small muted">${i.packs} × ${i.packLabel}</span></span>${gotIt(listWeeks(), i.id, i.packs) ? html`<span class="tag good">Done</span>` : icon("ext")}</a>`)}</div>` : html`<p class="hint">${s?.name || "This store"} has no online search to link to, so copy or send the list instead.</p>`}`);
}
/** Unmatched lines keep the recipe's own amount, so say how many times over it is needed. */
const times = x => Math.abs((x.scale || 1) - 1) > .01 ? ` (× ${+x.scale.toFixed(2)})` : "";
const extraKey = x => { let h = 5381; for (const c of x.recipe + "|" + x.text) h = (Math.imul(h, 33) ^ c.charCodeAt(0)) >>> 0; return "extra-" + h.toString(36); };
const listText = () => { const L = listOf(listWeeks()), x = listWeeks().flatMap(w => [...S.entries(`x.${w}.`)].map(e => e[1].name)); return [...L.groups.map(g => [AISLE[g.aisle], ...g.items.filter(i => !i.have).map(i => `- ${i.name}: ${i.packs} × ${i.packLabel}`)]).filter(a => a.length > 1).map(a => a.join("\n")), ...(L.extras.length || x.length ? ["Other\n" + [...L.extras.map(e => "- " + e.text + times(e)), ...x.map(n => "- " + n)].join("\n")] : []), `Estimated total ${money(L.total)}`].join("\n\n"); };
async function copy(t) { if (N) return N.copyText(t); try { await navigator.clipboard.writeText(t); return true; } catch { const a = document.createElement("textarea"); a.value = t; (document.querySelector("dialog") || document.body).append(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok; } }
function itemSheet(id) {
  const weeks = listWeeks(), i = listOf(weeks).groups.flatMap(g => g.items).find(x => x.id === id); if (!i) return;
  sheet(i.name, () => html`<p>For ${[...new Set(i.recipes)].join(", ")}.</p><ul class="opts"><li><button class="opt" data-act="have" data-id="${id}">${icon("check")}I already have it</button></li><li><button class="opt" data-act="price" data-id="${id}">${icon("edit")}Correct the price</button></li><li><button class="opt" data-act="always" data-id="${id}">${icon("lock")}I always keep it in</button></li></ul>`);
}
function priceSheet(id) {
  const p = E.packPrice(cat, id, profile()), i = ing(id);
  sheet("What do you pay?", () => html`<form class="stack" data-form="price" data-id="${id}"><div class="field"><label for="pr">${i.name}, ${i.pack.label} of ${packSize(id)}, at ${store()?.name} (${region() === "UK" ? "£" : "$"})</label><input id="pr" name="price" type="number" inputmode="decimal" min="0" max="500" step="0.01" value="${p.price.toFixed(2)}" required></div><button class="btn go">Save price</button>${p.corrected && html`<button type="button" class="btn" data-act="unprice" data-id="${id}">Go back to the estimate</button>`}</form>`);
}
// ---- adding your own recipe ----
let imp = { tab: "link", busy: false, err: "", draft: null };
function importSheet(tab) {
  if (tab) imp = { tab, busy: false, err: "", draft: null, url: imp.url || "", text: imp.text || "" };
  const off = !S.server.ok, onClose = () => { imp.req = null; imp.busy = false; }, tabs = N ? [] : [["link", "Link", "link"], ["photo", "Photo", "camera"], ["text", "Paste text", "text"]];
  sheet("Add your own recipe", () => html`${tabs.length > 0 && html`<div class="wrap" role="group" aria-label="Add from">${tabs.map(([v, t, i]) => html`<button class="chip" data-act="itab" data-v="${v}" data-k="it-${v}" aria-pressed="${String(imp.tab === v)}">${icon(i)}${t}</button>`)}</div>`}${N && imp.url && html`<p class="note">This app can't read web pages. <a href="${imp.url}" target="_blank" rel="noopener noreferrer">Open the page</a>, copy the recipe and paste it in here.</p>`}
    ${imp.tab === "link" ? off ? html`<p class="note">Reading links needs the Tallypot server, and this copy can't reach one. Copy the recipe from the page and paste it in instead.</p>` : html`<form class="stack" data-form="link"><div class="field"><label for="iu">Link to the recipe</label><input id="iu" name="url" type="url" inputmode="url" required value="${imp.url || ""}" placeholder="https://"></div><button class="btn go" ${raw(imp.busy ? "disabled" : "")}>${imp.busy ? "Reading the page…" : "Get the recipe"}</button></form>`
    : imp.tab === "photo" ? !off && S.server.photo ? html`<p class="hint">Works best with one sharp photo of the whole recipe. The photo is sent to Anthropic's Claude to be read.</p><label class="btn go" tabindex="0">${imp.busy ? "Reading the photo…" : "Choose or take a photo"}<input class="sr" type="file" accept="image/*" data-ch="photo" tabindex="-1" ${raw(imp.busy ? "disabled" : "")}></label>` : html`<p class="note">Reading photos isn't switched on for this copy. Your phone can usually copy text out of a photo: do that, then paste it in.</p>`
    : html`<form class="stack" data-form="text"><div class="field"><label for="it">Recipe text</label><span class="hint" id="ith">Title first, then the ingredients one per line, then the method.</span><textarea id="it" name="text" required aria-describedby="ith">${imp.text || ""}</textarea></div><button class="btn go">Read it</button></form>`}
    ${imp.err && html`<p class="err" role="alert">${imp.err}</p>`}`, { onClose });
}
function review(draft) {
  imp.draft = draft; imp.busy = false;
  imp.lines = (draft.ingredientLines || []).filter(l => l.trim() && !/:\s*$/.test(l)).slice(0, 150).flatMap(line => {
    const one = I.toRecipe(cat, { name: "x", serves: draft.serves, ingredientLines: [line], steps: [] }, { id: "x" });
    return one.ingredients.length ? one.ingredients.map(i => ({ line, id: i.id, g: i.g, note: i.note })) : [{ line, id: null, g: null }];
  });
  if (!imp.lines.length) { imp.err = "No ingredients found. Paste the recipe with one ingredient per line."; return sheetOpen() ? importSheet() : importSheet("text"); }
  const opts = allIng();
  sheet("Check the recipe", () => html`<form class="stack-l" data-form="saverecipe"><p class="hint">Make sure each line is matched to the right thing. Prices, macros and allergy checks all depend on it.</p><div class="field"><label for="rn">Name</label><input id="rn" name="name" type="text" maxlength="90" required value="${draft.name || ""}"></div>
    <div class="row"><div class="field grow"><label for="rs">Serves</label><input id="rs" name="serves" type="number" min="1" max="30" required value="${draft.serves || 4}"></div><div class="field grow"><label for="rm">Minutes</label><input id="rm" name="minutes" type="number" min="1" max="1440" required value="${draft.minutes || 30}"></div></div>
    <fieldset style="border:0;padding:0" class="stack"><legend class="lab" style="padding-bottom:8px">Ingredients</legend>${imp.lines.map((l, i) => html`<div class="card stack" style="padding:12px;gap:8px"><span class="nm">${l.line}</span>${l.note && /estimate|guess/i.test(l.note) && html`<span class="hint">No amount given, so this weight is a guess.</span>`}<div class="row"><label class="sr" for="li${i}">Matched to</label><select id="li${i}" name="id${i}" class="grow"><option value="">Not matched: list it, unpriced</option>${opts.map(o => html`<option value="${o.id}" ${raw(o.id === l.id ? "selected" : "")}>${o.name}</option>`)}</select><label class="sr" for="lg${i}">Grams</label><input id="lg${i}" name="g${i}" type="number" min="0" max="10000" step="any" style="width:96px" value="${l.g ? Math.round(l.g * 10) / 10 : ""}" placeholder="grams"></div></div>`)}</fieldset>
    <div class="field"><label for="rst">Method, one step per line</label><textarea id="rst" name="steps">${(draft.steps || []).join("\n")}</textarea></div>${imp.err && html`<p class="err" role="alert">${imp.err}</p>`}<button class="btn go">Save recipe</button></form>`);
}
async function shrink(file) { const b = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = b.width * k; c.height = b.height * k; c.getContext("2d").drawImage(b, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", .85).split(",")[1]; }
async function fetchDraft(path, body, timeout) { const mine = imp.req = {}; imp.busy = true; imp.err = ""; importSheet(); try { const got = await S.api(path, { body, timeout }); if (imp.req !== mine || !sheetOpen()) return; review(got.draft); } catch (e) { if (imp.req !== mine || !sheetOpen()) return; imp.busy = false; imp.err = e.message; importSheet(); } }

const device = () => /iPad|Tablet/.test(navigator.userAgent) ? "Tablet" : /Android/.test(navigator.userAgent) ? "Android phone" : /iPhone/.test(navigator.userAgent) ? "iPhone" : "Computer";
let joining = false;
function joinSheet(err, code = "") { sheet("Join a household", () => html`<form class="stack" data-form="join"><div class="field"><label for="jc">Household code</label><span class="hint" id="jh">Ask the person who started it. It's in their settings.</span><input id="jc" name="code" type="text" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" aria-describedby="jh" value="${code}"></div><p class="note">You'll take on their plan and settings in place of the ones on this phone. Your own recipes and favourites come with you.</p>${err && html`<p class="err" role="alert">${err}</p>`}<button class="btn go">Join</button></form>`); }
function sure(title, text, label, fn) { sheet(title, () => html`<p>${text}</p><div class="wrap"><button class="btn grow" data-act="close">Cancel</button><button class="btn bad grow" data-act="yes">${label}</button></div>`); view.yes = fn; }

// ---- actions ----
const putMeal = (d, r, n) => S.set("m." + d, { r, n: n || S.get("m." + d)?.n || S.pref("people") });
const patch = (d, o) => S.set("m." + d, { ...S.get("m." + d), ...o });
const forWeeks = (f) => S.setMany(Object.assign({}, ...listWeeks().map(f)));
const A = {
  close: () => closeSheet(), yes: () => { const f = view.yes; closeSheet(f); }, back: () => history.length > 1 ? history.back() : go("#/week"),
  plan: e => planWeek(e.w, true), redo: e => planWeek(e.w, false), pick: e => swapSheet(e.d), meal: e => mealSheet(e.d), swap: e => swapSheet(e.d), reswap: e => swapSheet(e.d), browse: () => closeSheet(() => go("#/recipes")),
  setmeal: e => { const undo = putMeal(e.d, e.id); closeSheet(); toast(`${recipe(e.id).name} is on for ${longDay(e.d)}.`, "Undo", undo); },
  mn: e => patch(e.d, { n: Math.min(20, Math.max(1, S.get("m." + e.d).n + +e.v)) }), lock: e => { const m = S.get("m." + e.d); patch(e.d, { lock: !m.lock }); closeSheet(); }, cookedtoggle: e => { patch(e.d, { cooked: !S.get("m." + e.d).cooked }); closeSheet(); },
  remove: e => { const undo = S.set("m." + e.d, null); closeSheet(); toast("Taken off the week.", "Undo", undo); },
  move: e => daySheet("Move to", to => { const a = S.get("m." + e.d), b = recipe(S.get("m." + to)?.r) ? S.get("m." + to) : null, undo = S.setMany({ ["m." + to]: a, ["m." + e.d]: b }); toast(b ? "The two days have swapped." : `Moved to ${longDay(to)}.`, "Undo", undo); }, e.d),
  addto: e => { const n = view.n; daySheet("Add to", d => { const undo = putMeal(d, e.id, n); toast(`On the plan for ${longDay(d)}.`, "Undo", undo); }); }, day: e => { const f = view.pick; closeSheet(() => f(e.d)); },
  fav: e => S.set("f." + e.id, S.get("f." + e.id) ? null : true), fb: e => S.set("g." + e.id, S.get("g." + e.id) === +e.v ? null : +e.v), n: e => { view.n = Math.min(20, Math.max(1, view.n + +e.v)); draw(); },
  delrecipe: e => sure("Delete this recipe?", "It will also come off any week it's planned for.", "Delete recipe", () => { const o = { ["r." + e.id]: null, ["f." + e.id]: null }; for (const [d, m] of S.entries("m.")) if (m.r === e.id) o["m." + d] = null; const undo = S.setMany(o); go("#/recipes"); toast("Recipe deleted.", "Undo", undo); }),
  tag: e => { filt.tag = e.v; draw(); }, import: () => { if (N) imp.url = ""; importSheet(N ? "text" : "link"); }, itab: e => { imp.url = $("#iu")?.value ?? imp.url; imp.text = $("#it")?.value ?? imp.text; importSheet(e.v); },
  lweek: e => { const s = new Set(listWeeks()); s.has(e.w) ? s.size > 1 && s.delete(e.w) : s.add(e.w); view.weeks = [...s].sort(); draw(); },
  tick: e => { const p = packsNow(e.id), on = gotIt(listWeeks(), e.id, p); forWeeks(w => ({ [`k.${w}.${e.id}`]: on ? null : p })); }, opened: e => { const p = packsNow(e.id); forWeeks(w => ({ [`k.${w}.${e.id}`]: p })); return true; },
  etick: e => { const on = listWeeks().every(w => S.get(`k.${w}.${e.id}`)); forWeeks(w => ({ [`k.${w}.${e.id}`]: on ? null : true })); },
  xtick: e => { const x = S.get(e.key); S.set(e.key, { ...x, done: !x.done }); }, xdel: e => S.set(e.key, null), item: e => itemSheet(e.id), price: e => priceSheet(e.id), unprice: e => { S.set(`c.${S.pref("store")}.${e.id}`, null); closeSheet(); }, shop: shopSheet,
  have: e => { forWeeks(w => ({ [`h.${w}.${e.id}`]: true, [`h.${w}.!${e.id}`]: null })); closeSheet(); }, always: e => { S.set("p.pantry", [...new Set([...S.pref("pantry"), e.id])]); closeSheet(); toast(`${ing(e.id).name} stays off future lists.`); }, need: e => forWeeks(w => ({ [`h.${w}.${e.id}`]: null, [`h.${w}.!${e.id}`]: true })),
  copylist: async () => { toast(await copy(listText()) ? "List copied." : "Couldn't copy the list here."); }, sharelist: () => N ? N.shareText("Shopping list", listText()) : navigator.share({ title: "Shopping list", text: listText() }).catch(() => {}),
  pref1: e => S.set("p." + e.p, e.v), prefn: e => { const s = new Set(S.pref(e.p)); s.has(e.v) ? s.delete(e.v) : s.add(e.v); S.set("p." + e.p, [...s]); }, unpick: e => S.set("p." + e.p, S.pref(e.p).filter(x => x !== e.v)), people: e => S.set("p.people", Math.min(10, Math.max(1, S.pref("people") + +e.v))),
  cookday: e => { const s = new Set(S.pref("cookDays")), v = +e.v; if (s.has(v) && s.size === 1) return toast("Keep at least one cooking day."); s.has(v) ? s.delete(v) : s.add(v); S.set("p.cookDays", [...s].sort()); },
  wnext: e => { const i = +e.v; if (i === 1 && !S.pref("store")) { view.err = "Choose a store to carry on, so prices can be estimated."; return draw(); } if (i === 3 && !S.pref("equipment").length) { view.err = "Pick at least one thing you can cook with."; return draw(); } if (i < STEPS.length) return go("#/welcome/" + (i + 1)); navigator.storage?.persist?.(); history.replaceState(null, "", "#/week"); S.set("p.ready", true); route(); planWeek(thisWeek(), true); openShared(); },
  cstep: e => { view.i = Math.max(0, (view.i || 0) + +e.v); draw(); $(".scrollbox").scrollTop = 0; $("#say")?.focus(); }, "cooking-ings": () => { const r = recipe(view.arg), n = +view.arg3; sheet("Ingredients", () => html`<ul class="ings">${r.ingredients.map(i => html`<li><span class="q num">${E.formatQty(cat, i.id, i.g * n / r.serves, S.pref("units"))}</span><span>${ing(i.id)?.name}</span></li>`)}${(r.extras || []).map(x => html`<li><span class="q muted">as written</span><span>${x}</span></li>`)}</ul>`); },
  timer: e => { try { audio ||= new AudioContext(); audio.resume(); } catch { audio = null; } const t = { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8), end: Date.now() + e.min * 60000, label: e.label, name: recipe(view.arg).name, rid: view.arg, step: e.step }; timers.push(t); keepTimers(); ringAt(t); draw(); }, tstop: e => { dropTimers(t => t.id === e.id); $("#alarm").textContent = ""; draw(); },
  cooked: e => { if (S.get("m." + e.d)?.r === view.arg) patch(e.d, { cooked: true }); dropTimers(t => t.rid === view.arg); go("#/week" + (/^\d/.test(e.d) ? "/" + E.weekStartOf(e.d, S.pref("weekStart")) : "")); toast("Enjoy your dinner."); },
  newhouse: async () => { if (joining) return; joining = true; try { const c = await S.createHousehold(device()); toast(`Household started. The code is ${c}.`); loadMembers(); } catch (x) { toast(x.message); } finally { joining = false; } }, join: () => S.server.ok ? joinSheet() : S.checkServer().then(ok => ok ? joinSheet() : toast("Joining needs the Tallypot server, and this copy can't reach one.")), recheck: async () => { toast(await S.checkServer() ? "Server found." : "Still can't reach a server."); },
  sharecode: async () => { const t = `Join my Tallypot household with the code ${S.household().code}`; if (N) N.shareText("Tallypot household", t); else if (navigator.share) navigator.share({ text: t }).catch(() => {}); else toast(await copy(t) ? "Code copied." : S.household().code); }, leave: () => sure("Leave this household?", "This phone keeps a copy of the plan but stops syncing. If you're the last one in, the shared copy is deleted.", "Leave", async () => { try { await S.leaveHousehold(); toast("You've left the household."); } catch (x) { if (x.status) return toast(x.message); sure("The server can't be reached", "You can still stop syncing on this phone. It stays on the household's list until someone removes it.", "Leave on this phone", () => { S.forgetHousehold(); toast("This phone has stopped syncing."); }); } }),
  kick: e => sure(`Remove ${e.name}?`, "It stops syncing right away and the household gets a new code. That phone keeps a copy of the plan.", "Remove", async () => { try { await S.api("household/remove", { body: { id: e.id } }); await loadMembers(); toast("Removed. The household has a new code."); } catch (x) { toast(x.message); } }),
  backup: () => { if (N) return void N.saveFile(`tallypot-${today()}.json`, S.exportData()); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([S.exportData()], { type: "application/json" })); a.download = `tallypot-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  wipe: () => sure("Erase everything?", "Your plans, recipes and settings will be deleted from this phone. There's no undo.", "Erase", async () => { if (S.household()) try { await S.leaveHousehold(); } catch (x) { if (x.status && x.status !== 401) return toast("Couldn't leave the household, so nothing was erased. " + x.message); return sure("The server can't be reached", "You can still erase this phone. It stays on the household's list until someone removes it.", "Erase this phone", eraseHere); } eraseHere(); }),
};
function eraseHere() { dropTimers(() => true); S.wipe(); location.hash = "#/welcome"; location.reload(); }
/** Save without redrawing, so the button being tapped next isn't replaced under the finger. */
let quiet = false;
const quietly = f => { quiet = true; try { f(); } finally { quiet = false; } };
const CH = {
  store: el => S.set("p.store", el.value), all: el => { filt.all = el.checked; draw(); }, wstart: el => {
    const to = +el.value, from = thisWeek(), o = { "p.weekStart": to };
    for (const p of ["h.", "k.", "x."]) for (const [k, v] of [...S.entries(p)]) { const w = k.slice(0, 10), rest = k.slice(10); if (w < from) continue; const day = w === from ? today() : w, nw = E.weekStartOf(day, to); if (nw !== w) { o[p + k] = null; o[p + nw + rest] = v; } }
    S.setMany(o);
  }, pick: el => { if (el.value) S.set("p." + el.dataset.p, [...S.pref(el.dataset.p), el.value]); },
  num: el => { if (!el.value.trim() && !el.validity.badInput) { el.removeAttribute("aria-invalid"); return quietly(() => S.set("p." + el.dataset.p, null)); } if (!el.checkValidity()) { el.setAttribute("aria-invalid", "true"); return toast(`Enter a number from ${el.min} to ${el.max}.`); } el.removeAttribute("aria-invalid"); quietly(() => S.set("p." + el.dataset.p, +el.value)); },
  restore: async el => { try { toast(`Backup restored: ${S.importData(await el.files[0].text())} entries.`); } catch (x) { toast(x instanceof SyntaxError ? "That file can't be read as a backup." : x.message); } }, photo: async el => { const f = el.files[0]; if (!f) return; try { fetchDraft("import/photo", { image: await shrink(f), type: "image/jpeg" }, 90000); } catch { imp.err = "That image can't be opened. Try a JPEG or PNG."; importSheet(); } },
};
const F = {
  xadd: f => { const v = f.name.trim(); if (!v) return; S.set(`x.${listWeeks()[0]}.${Date.now().toString(36)}`, { name: v, done: false }); $("#xname").value = ""; $("#xname").focus(); }, price: (f, el) => { S.set(`c.${S.pref("store")}.${el.dataset.id}`, Math.round(+f.price * 100) / 100); closeSheet(); },
  link: f => { imp.url = f.url; fetchDraft("import/link", { url: f.url }, 30000); }, text: f => { imp.text = f.text; imp.err = ""; try { review(I.parseRecipeText(f.text)); } catch { imp.err = "That text can't be read as a recipe. Put one ingredient on each line."; importSheet(); } },
  saverecipe: f => { const id = "my-" + Date.now().toString(36), extras = [], ings = new Map(), empty = [];
    imp.lines.forEach((l, i) => { const k = f["id" + i], g = +f["g" + i]; if (!k) return void (extras.includes(l.line) || extras.push(l.line)); if (!(g > 0)) return void empty.push(l.line); const old = ings.get(k); ings.set(k, { id: k, g: (old?.g || 0) + g, ...(old?.note || (k === l.id && l.note) ? { note: old?.note || l.note } : {}) }); });
    if (empty.length) { imp.err = `Add the grams for "${empty[0]}", or set it to "Not matched".`; return drawSheet(); }
    if (!ings.size) { imp.err = "Match at least one ingredient, with its grams."; return drawSheet(); }
    const steps = f.steps.split("\n").map(s => s.trim()).filter(Boolean), r = I.toRecipe(cat, { ...imp.draft, name: f.name.trim(), serves: +f.serves, minutes: +f.minutes, ingredientLines: imp.lines.map(l => l.line), steps }, { id });
    Object.assign(r, { id, name: f.name.trim(), serves: +f.serves, minutes: +f.minutes, imported: true, ingredients: [...ings.values()], extras });
    if (JSON.stringify(r).length > 60000) { imp.err = "This recipe is too long to save. Shorten the method."; return drawSheet(); } if (imp.draft.sourceUrl) r.sourceUrl = imp.draft.sourceUrl;
    S.set("r." + id, r); imp = { tab: "link", busy: false, err: "", draft: null }; closeSheet(() => { go("#/recipe/" + id); toast("Recipe saved. Add it to a day when you're ready."); }); },
  join: async f => { if (joining) return; joining = true; try { await S.joinHousehold(f.code, device()); if (!S.pref("ready")) S.set("p.ready", true); closeSheet(() => { go("#/week"); toast("You're in. This is the household's plan."); }); } catch (x) { joinSheet(x.message, f.code); } finally { joining = false; } },
};
document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (!b || b.disabled) return; if (A[b.dataset.act]?.(b.dataset, b) !== true && b.tagName === "A") e.preventDefault(); });
document.addEventListener("change", e => { const f = CH[e.target.dataset.ch]; if (f) f(e.target); });
document.addEventListener("input", e => { if (e.target.dataset.in === "q") { filt.q = e.target.value; $("#grid").innerHTML = html`${grid()}`; } });
document.addEventListener("submit", e => { const f = F[e.target.dataset.form]; if (f) { e.preventDefault(); f(Object.fromEntries(new FormData(e.target)), e.target); } });
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.tagName === "LABEL") { e.preventDefault(); e.target.querySelector("input")?.click(); } });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && cat && drawnOn !== today() && !sheetOpen() && view.name !== "cook") route(); stayAwake(); });

// ---- routing and drawing ----
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const SCREENS = { week: weekScreen, list: listScreen, recipes: recipesScreen, recipe: recipeScreen, cook: cookScreen, you: youScreen, welcome: welcomeScreen };
const TITLES = { week: "Week", list: "Shopping list", recipes: "Recipes", recipe: "Recipe", cook: "Cooking", you: "Settings", welcome: "Welcome" };
const scrolls = new Map(); let lastHash = null, drawnOn = "", lastSync = "";
function draw() {
  keepFocus(app, () => { const y = $(".scrollbox")?.scrollTop, sx = [...app.querySelectorAll(".scroll")].map(s => s.scrollLeft); app.innerHTML = html`${SCREENS[view.name]()}`; if (y) $(".scrollbox").scrollTop = y; app.querySelectorAll(".scroll").forEach((s, i) => s.scrollLeft = sx[i] || 0); });
  drawNav(); document.body.classList.toggle("nonav", view.name === "welcome" || view.name === "cook"); drawSheet();
}
const realDate = s => { const d = /^\d{4}-\d\d-\d\d$/.test(s) ? new Date(s + "T00:00:00Z") : NaN; return !isNaN(d) && d.toISOString().startsWith(s); };
function route() {
  if (lastHash !== null) scrolls.set(lastHash, scrollY);
  let [name, arg, arg2, arg3] = location.hash.replace(/^#\/?/, "").split("/").map(x => { try { return decodeURIComponent(x); } catch { return undefined; } });
  if (!S.pref("ready") && name !== "welcome") { name = "welcome"; arg = undefined; } else if (S.pref("ready") && name === "welcome") { if (lastHash !== null) return history.back(); name = "week"; arg = undefined; }
  if (!SCREENS[name]) name = "week"; if ((name === "week" || name === "list") && arg) arg = realDate(arg) ? E.weekStartOf(arg, S.pref("weekStart")) : undefined;
  staleToast(); const first = lastHash === null; drawnOn = today(); view = { name, arg, arg2, arg3 }; lastHash = location.hash; app.innerHTML = ""; draw();
  document.title = `${name === "recipe" ? recipe(arg)?.name || "Recipe" : TITLES[name]} – Tallypot`; scrollTo(0, name === "recipe" || name === "cook" ? 0 : scrolls.get(location.hash) || 0); if (!first) app.focus({ preventScroll: true });
  stayAwake(); if (name !== "cook") wake?.release(); if (name === "you" && S.household()) loadMembers();
}
async function loadMembers() { try { const h = await S.api("household"); if (view.name === "you") { S.setCode(h.code); view.members = h.members; draw(); } } catch { /* shown by the sync status */ } }

let popping = false;
addEventListener("popstate", () => { popping = popped(); }); addEventListener("hashchange", () => { popping = false; if (location.hash !== lastHash) route(); });

let waiting = "";
/** A recipe sent here from another app's Share menu; kept until setup is done. */
function openShared() {
  if (!waiting) return;
  if (N) { const m = waiting.match(/https?:\/\/\S+/), rest = waiting.replace(/https?:\/\/\S+/g, "").trim(); imp.url = m?.[0] || ""; imp.text = !m || rest.split("\n").length > 2 ? rest : ""; if (imp.text) imp.url = ""; waiting = ""; return importSheet("text"); }
  const u = waiting.match(/https?:\/\/\S+/)?.[0]; imp.url = u || ""; imp.text = u ? "" : waiting; waiting = ""; importSheet(u ? "link" : "text"); if (u && S.server.ok) fetchDraft("import/link", { url: u }, 30000); }
async function loadCatalog(tries = 3) {
  try { const res = await fetch("data/catalog.json", { signal: S.limit(12000) }); if (!res.ok) throw new Error("catalog " + res.status); return await res.json(); }
  catch (e) { if (tries <= 1) throw e; await new Promise(r => setTimeout(r, 600)); return loadCatalog(tries - 1); }
}
async function start() {
  S.load();
  base = E.indexCatalog(await loadCatalog()); refresh();
  if (!S.get("p.weekStart") && S.get("p.weekStart") !== 0) S.set("p.weekStart", dow(today()));
  S.onChange(why => { refresh(); if (S.storageFull()) toast("This phone's storage is full, so the last change may not be kept."); if (quiet) return; if (why === "sync") { if (view.name !== "you") return; const now = syncLine() + !!S.household(); if (now === lastSync) return; lastSync = now; const el = $("#syncline"); if (el && S.household()) return void (el.textContent = syncLine()); } draw(); });
  addEventListener("storage", e => { if (e.key === null || e.key === "tallypot.v1" || e.key === "tallypot.household") { S.load(); refresh(); draw(); } });
  const q = new URLSearchParams(location.search), shared = [q.get("share_url"), q.get("share_text")].filter(Boolean).join("\n"); if (shared) history.replaceState(null, "", location.pathname + "#/recipes");
  loadTimers(); route(); await S.checkServer(); S.startPolling();
  waiting = shared || N?.takeShared() || ""; if (S.pref("ready")) openShared();
  addEventListener("tallypot-native", e => { if (e.detail?.type === "shared") takeShared(); });
}
function takeShared() { waiting = N.takeShared() || waiting; if (S.pref("ready")) openShared(); }
if (N) addEventListener("tallypot-native", e => { const { type, ok } = e.detail || {}; if (type === "saved" && typeof ok === "boolean") toast(ok ? "Backup saved." : "Couldn't save the backup. Try again, or choose another place."); });
start().catch(e => { console.error(e); app.innerHTML = html`<div class="top"><h1>Tallypot couldn't start</h1></div><p>${N ? "Close Tallypot and open it again." : "Check your connection, then reload the page."}</p>`; });
if (!N && "serviceWorker" in navigator && isSecureContext) {
  navigator.serviceWorker.register("sw.js").catch(e => console.warn("offline mode unavailable", e));
  navigator.serviceWorker.ready.then(() => { offline = true; const el = $("#offline"); if (el) el.textContent = offlineLine(); });
}
