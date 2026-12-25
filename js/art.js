// Dish drawings: flat, top-down enamelware filled from the recipe's own ingredients. Every recipe gets its own picture.
const C = { // ingredient -> [shape, fill, detail]
  onion:["ring","#F1E3C6","#D9C08E"],"red-onion":["ring","#B4568C","#F0D3E4"],garlic:["dot","#F3E7CD"],"spring-onion":["ring","#6FA83E","#DDEBC4"],leek:["ring","#9CC267","#E9F1D4"],shallot:["ring","#CF9BB0","#F3DFE6"],
  carrot:["coin","#EE8130","#D9661A"],celery:["crescent","#A9CB74"],potato:["chunk","#EBCB79","#D3AC4F"],"sweet-potato":["chunk","#E37B34","#C75F1E"],butternut:["chunk","#EFA03A","#D58322"],
  "bell-pepper":["strip","#D93B2B"],broccoli:["floret","#3F8A3C","#8DBB57"],cauliflower:["floret","#F4EBD3","#D9CFA8"],cabbage:["wisp","#CFE0A2"],"red-cabbage":["wisp","#87417E"],kale:["leaf","#2F6B39","#6FA35C"],spinach:["leaf","#35803D","#76AE62"],
  lettuce:["leaf","#86B84A","#C6DE94"],rocket:["leaf","#4C8F3E","#8FBE6D"],"bok-choy":["leaf","#5DA34B","#E9F2D8"],zucchini:["coin","#8DB356","#DDE9B5"],eggplant:["coin","#6A3E74","#EADFC0"],cucumber:["coin","#7DB565","#E3F0CF"],
  tomato:["coin","#D9402C","#F08A6B"],"cherry-tomato":["dot","#DD3F2C","#F39A80"],mushroom:["shroom","#C9AE8C","#8E6F4F"],"green-beans":["stick","#5C9A3C"],asparagus:["stick","#6D9E45"],corn:["dot","#F4C433"],peas:["dot","#6CAB3F"],edamame:["dot","#8DBE55"],
  avocado:["crescent","#A9C95B","#6E9A3A"],lemon:["wedge","#F7D53F","#FBEFA6"],lime:["wedge","#9BC53D","#E2F0B4"],apple:["wedge","#E9DDA4","#C9402F"],chilli:["ringlet","#CE2A20"],cilantro:["herb","#3E8E41"],parsley:["herb","#3B8240"],basil:["herb","#2F7D3B"],mint:["herb","#4AA06A"],dill:["herb","#6A9C45"],beansprouts:["wisp","#F2E9CF"],
  "chicken-breast":["slab","#E8BE83","#C98F4E"],"chicken-thigh":["slab","#D99A55","#B4712F"],"chicken-drumstick":["drum","#C97F3A","#F3E6CC"],"ground-turkey":["crumb","#C99A6C"],"ground-beef":["crumb","#8A5134"],"beef-stew":["chunk","#7C452C","#5F3220"],steak:["slab","#8B4431","#D98375"],"pork-chop":["slab","#D9A574","#B47B48"],"ground-pork":["crumb","#C08A66"],
  sausage:["link","#B0623A","#8C4826"],bacon:["strip","#C4553F"],chorizo:["coin","#B8361F","#E07A4E"],salmon:["fillet","#F08A64","#F8BFA5"],"white-fish":["fillet","#F6F0E2","#DDD2BA"],shrimp:["prawn","#F29A7A","#D9694A"],"canned-tuna":["crumb","#D8B59A"],tofu:["cube","#F3E6C3","#D8B874"],tempeh:["cube","#C89B62","#9E7440"],halloumi:["cube","#F6E9C5","#C98F3E"],paneer:["cube","#F8F0DA","#D9BE86"],
  egg:["egg","#FFFFFF","#F6B92B"],mozzarella:["blob","#FFF8E6"],feta:["crumb","#FBF6E8"],parmesan:["wisp","#F3DD9C"],cheddar:["wisp","#F2B33D"],"greek-yogurt":["blob","#FFFFFF"],"sour-cream":["blob","#FFFFFF"],"fresh-pasta-gnocchi":["pill","#F1DCA3","#D9BD74"],
  "canned-chickpeas":["dot","#E5C27D"],"canned-black-beans":["pill","#3B2A33"],"canned-kidney-beans":["pill","#8A2F32"],"canned-white-beans":["pill","#F3E9CF"],"green-lentils":["crumb","#7E7B3E"],"red-lentils":["crumb","#E0893C"],
  cashews:["crescent","#EBD5A5"],peanuts:["dot","#D9A862"],almonds:["crescent","#F0DFBE"],olives:["ringlet","#4F4A2E"],capers:["dot","#6F7F3A"],"sundried-tomato":["strip","#A83224"],"sesame-seeds":["seed","#F8EFD2"]
};
const BASE = { spaghetti:["noodle","#F0D48A"],"egg-noodles":["noodle","#EFC766"],"rice-noodles":["noodle","#F5EEDC"],penne:["tube","#EFCF82"],"gf-pasta":["tube","#EFCF82"],orzo:["grain","#EFD693"],rice:["grain","#FBF6E9"],"brown-rice":["grain","#DCBE8E"],"risotto-rice":["grain","#F5E5B8"],quinoa:["grain","#E3CD9B"],couscous:["grain","#EFD48C"],bulgur:["grain","#C99C5A"] };
const BREAD = { tortilla:"#F0D9A8","corn-tortilla":"#EFC25A",pitta:"#EBCB93",naan:"#EFD3A0","burger-bun":"#D9964A","crusty-bread":"#D8A25E" };
const SAUCE = [["thai-paste","#E58A3C"],["gochujang","#C23A22"],["curry-paste","#D9922B"],["harissa","#C9482A"],["pesto","#7FA03C"],["passata","#CF3E27"],["canned-tomatoes","#D2472E"],["tomato-paste","#C9502F"],["peanut-butter","#C58A4A"],["turmeric","#E3A92F"],["coconut-milk","#F3E8CF"],["heavy-cream","#F4E6C4"],["cream-cheese","#F6EACB"],["miso","#D9B06A"],["soy-sauce","#7A4A2A"],["tamari","#7A4A2A"],["stock-beef","#8C5433"],["stock-chicken","#E3BE6E"],["stock-veg","#D9B65F"]];

function rand(seed) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
const n = x => Math.round(x * 10) / 10;
function piece(shape, a, b, s) {
  b = b || a; const w = s;
  switch (shape) {
    case "ring": return `<circle r="${n(w*.8)}" fill="none" stroke="${a}" stroke-width="${n(w*.42)}"/><circle r="${n(w*.36)}" fill="none" stroke="${b}" stroke-width="${n(w*.2)}"/>`;
    case "ringlet": return `<circle r="${n(w*.42)}" fill="none" stroke="${a}" stroke-width="${n(w*.3)}"/>`;
    case "coin": return `<circle r="${n(w)}" fill="${a}"/><circle r="${n(w*.62)}" fill="${b}"/>`;
    case "dot": return `<circle r="${n(w*.5)}" fill="${a}"/>`;
    case "seed": return `<ellipse rx="${n(w*.22)}" ry="${n(w*.12)}" fill="${a}"/>`;
    case "crumb": return `<path d="M${n(-w*.6)} ${n(-w*.2)}L${n(-w*.1)} ${n(-w*.6)}L${n(w*.6)} ${n(-w*.25)}L${n(w*.45)} ${n(w*.45)}L${n(-w*.4)} ${n(w*.5)}Z" fill="${a}"/>`;
    case "chunk": return `<rect x="${n(-w*.85)}" y="${n(-w*.75)}" width="${n(w*1.7)}" height="${n(w*1.5)}" rx="${n(w*.35)}" fill="${a}"/><path d="M${n(-w*.5)} ${n(w*.35)}H${n(w*.5)}" stroke="${b}" stroke-width="${n(w*.22)}" stroke-linecap="round"/>`;
    case "cube": return `<rect x="${n(-w*.85)}" y="${n(-w*.85)}" width="${n(w*1.7)}" height="${n(w*1.7)}" rx="1.5" fill="${b}"/><rect x="${n(-w*.6)}" y="${n(-w*.6)}" width="${n(w*1.2)}" height="${n(w*1.2)}" rx="1" fill="${a}"/>`;
    case "strip": return `<path d="M${n(-w*1.3)} 0Q0 ${n(-w*.9)} ${n(w*1.3)} 0" fill="none" stroke="${a}" stroke-width="${n(w*.62)}" stroke-linecap="round"/>`;
    case "stick": return `<path d="M${n(-w*1.8)} 0H${n(w*1.8)}" stroke="${a}" stroke-width="${n(w*.5)}" stroke-linecap="round"/>`;
    case "wisp": return `<path d="M${n(-w*1.2)} ${n(w*.2)}Q${n(-w*.3)} ${n(-w*.8)} ${n(w*.2)} 0T${n(w*1.2)} ${n(-w*.1)}" fill="none" stroke="${a}" stroke-width="${n(w*.3)}" stroke-linecap="round"/>`;
    case "crescent": return `<path d="M${n(-w)} 0A${n(w)} ${n(w)} 0 0 1 ${n(w)} 0A${n(w*1.2)} ${n(w*1.2)} 0 0 0 ${n(-w)} 0Z" transform="translate(0 ${n(w*.3)})" fill="${a}" stroke="${b}" stroke-width="1" stroke-linejoin="round"/>`;
    case "wedge": return `<path d="M${n(-w)} 0A${n(w)} ${n(w)} 0 0 0 ${n(w)} 0Z" fill="${b}" stroke="${a}" stroke-width="${n(w*.3)}" stroke-linejoin="round"/>`;
    case "leaf": return `<path d="M0 ${n(w*1.3)}C${n(-w*1.2)} ${n(w*.3)} ${n(-w*.7)} ${n(-w)} 0 ${n(-w*1.2)}C${n(w*.7)} ${n(-w)} ${n(w*1.2)} ${n(w*.3)} 0 ${n(w*1.3)}Z" fill="${a}"/><path d="M0 ${n(w*1.1)}V${n(-w*.6)}" stroke="${b}" stroke-width="${n(w*.18)}"/>`;
    case "herb": return `<g fill="${a}"><ellipse cx="${n(-w*.45)}" rx="${n(w*.5)}" ry="${n(w*.27)}" transform="rotate(28)"/><ellipse cx="${n(w*.45)}" rx="${n(w*.5)}" ry="${n(w*.27)}" transform="rotate(-28)"/></g>`;
    case "floret": return `<path d="M${n(-w*.25)} 0H${n(w*.25)}L${n(w*.35)} ${n(w*1.15)}H${n(-w*.35)}Z" fill="${b}"/><g fill="${a}"><circle cx="${n(-w*.55)}" cy="0" r="${n(w*.55)}"/><circle cx="${n(w*.55)}" cy="0" r="${n(w*.55)}"/><circle cy="${n(-w*.5)}" r="${n(w*.65)}"/></g>`;
    case "shroom": return `<path d="M${n(-w)} 0A${n(w)} ${n(w*.95)} 0 0 1 ${n(w)} 0Z" fill="${b}"/><rect x="${n(-w*.3)}" y="0" width="${n(w*.6)}" height="${n(w*.8)}" rx="${n(w*.2)}" fill="${a}"/>`;
    case "slab": return `<rect x="${n(-w*1.5)}" y="${n(-w*.8)}" width="${n(w*3)}" height="${n(w*1.6)}" rx="${n(w*.7)}" fill="${a}"/><path d="M${n(-w*.8)} ${n(-w*.45)}L${n(-w*.4)} ${n(w*.45)}M0 ${n(-w*.45)}L${n(w*.4)} ${n(w*.45)}M${n(w*.75)} ${n(-w*.4)}L${n(w*1)} ${n(w*.2)}" stroke="${b}" stroke-width="${n(w*.24)}" stroke-linecap="round"/>`;
    case "drum": return `<path d="M${n(w*.6)} 0H${n(w*2)}" stroke="${b}" stroke-width="${n(w*.45)}" stroke-linecap="round"/><ellipse cx="${n(-w*.2)}" rx="${n(w*1.3)}" ry="${n(w*.9)}" fill="${a}"/>`;
    case "link": return `<path d="M${n(-w*1.5)} 0Q0 ${n(w*.7)} ${n(w*1.5)} 0" fill="none" stroke="${a}" stroke-width="${n(w*1.05)}" stroke-linecap="round"/><path d="M${n(-w*.9)} ${n(-w*.05)}l${n(w*.3)} ${n(w*.4)}M${n(w*.6)} ${n(w*.35)}l${n(w*.3)} ${n(-w*.4)}" stroke="${b}" stroke-width="${n(w*.18)}"/>`;
    case "fillet": return `<path d="M${n(-w*1.7)} ${n(w*.3)}Q${n(-w*1.2)} ${n(-w)} 0 ${n(-w*.9)}T${n(w*1.8)} ${n(-w*.1)}Q${n(w*.9)} ${n(w*.95)} ${n(-w*.3)} ${n(w*.85)}T${n(-w*1.7)} ${n(w*.3)}Z" fill="${a}"/><path d="M${n(-w*.9)} ${n(-w*.35)}q${n(w*.35)} ${n(w*.4)} 0 ${n(w*.8)}M${n(-w*.1)} ${n(-w*.5)}q${n(w*.4)} ${n(w*.5)} 0 ${n(w*.95)}M${n(w*.7)} ${n(-w*.4)}q${n(w*.3)} ${n(w*.35)} 0 ${n(w*.65)}" fill="none" stroke="${b}" stroke-width="${n(w*.18)}"/>`;
    case "prawn": return `<path d="M${n(w*.8)} ${n(-w*.5)}A${n(w*.85)} ${n(w*.85)} 0 1 0 ${n(w*.5)} ${n(w*.75)}" fill="none" stroke="${a}" stroke-width="${n(w*.6)}" stroke-linecap="round"/><circle cx="${n(w*.8)}" cy="${n(w*.85)}" r="${n(w*.3)}" fill="${b}"/>`;
    case "pill": return `<rect x="${n(-w*.75)}" y="${n(-w*.42)}" width="${n(w*1.5)}" height="${n(w*.84)}" rx="${n(w*.42)}" fill="${a}"/>`;
    case "blob": return `<path d="M${n(-w)} 0Q${n(-w*.8)} ${n(-w*1.1)} ${n(w*.1)} ${n(-w*.9)}T${n(w)} ${n(w*.1)}T${n(-w*.1)} ${n(w*.85)}T${n(-w)} 0Z" fill="${a}" stroke="#DACFB2" stroke-width="1"/>`;
    case "egg": return `<path d="M${n(-w*1.3)} 0Q${n(-w)} ${n(-w*1.4)} ${n(w*.2)} ${n(-w*1.1)}T${n(w*1.25)} ${n(w*.2)}T${n(-w*.2)} ${n(w*1.15)}T${n(-w*1.3)} 0Z" fill="${a}" stroke="#DACFB2" stroke-width="1"/><circle r="${n(w*.55)}" fill="${b}"/>`;
  }
  return "";
}
const BIG = new Set(["slab","fillet","drum","link","egg","blob"]);
const cache = new Map();
/** SVG markup for a recipe; decorative, so hidden from assistive tech. */
export function dish(recipe) {
  if (cache.has(recipe)) return cache.get(recipe);
  const r = rand(recipe.id), ids = recipe.ingredients.map(i => i.id), g = Object.fromEntries(recipe.ingredients.map(i => [i.id, i.g]));
  const form = recipe.form || "plate", tray = form === "tray", R = form === "plate" ? 37 : form === "wrap" ? 34 : 41;
  const spot = (rad, i, k) => { const a = i / k * 6.283 + r() * .9, d = rad * Math.sqrt((i % 3 + r()) / 3.1); return tray ? [(r() - .5) * 78, (r() - .5) * 54] : [Math.cos(a) * d, Math.sin(a) * d]; };
  let s = "";
  // vessel
  if (tray) s += `<rect x="9" y="19" width="102" height="82" rx="11" fill="#1D3FBB"/><rect x="13" y="23" width="94" height="74" rx="8" fill="#FBFCFE"/>`;
  else {
    if (form === "pan") s += `<rect x="99" y="54" width="21" height="12" rx="6" fill="#1D3FBB"/>`;
    s += `<circle cx="60" cy="60" r="${form === "pan" ? 49 : 53}" fill="#1D3FBB"/><circle cx="60" cy="60" r="${form === "pan" ? 45 : 49.5}" fill="#FBFCFE"/>`;
    if (form === "plate" || form === "wrap") s += `<circle cx="60" cy="60" r="41" fill="none" stroke="#DCE5F2" stroke-width="1.5"/>`;
  }
  s += `<g transform="translate(60 60)">`;
  const sauce = SAUCE.find(x => ids.includes(x[0])), base = ids.find(i => BASE[i]);
  const wet = form === "soup" || form === "pan" || form === "bowl";
  if (sauce && (wet || base) && form !== "wrap") s += tray ? `<rect x="-43" y="-33" width="86" height="66" rx="6" fill="${sauce[1]}" opacity=".45"/>` : `<circle r="${R}" fill="${sauce[1]}"/>`;
  if (form === "wrap") {
    const b = ids.find(i => BREAD[i]), c = BREAD[b] || "#F0D9A8";
    for (const [x, y] of [[-15, -9], [15, 9]]) s += `<circle cx="${x}" cy="${y}" r="25" fill="${c}" stroke="#C99A55" stroke-width="1.5"/>`;
  }
  if (base && form !== "wrap") {
    const [kind, col] = BASE[base], cover = form === "soup" ? .7 : .92;
    if (kind === "noodle") for (let i = 0; i < 9; i++) { const q = R * cover * (.25 + i * .085), a = r() * 360; s += `<ellipse rx="${n(q)}" ry="${n(q * (.62 + r() * .3))}" transform="rotate(${n(a)})" fill="none" stroke="${i % 2 ? col : "#DDB65C"}" stroke-width="2.6"/>`; }
    else if (kind === "tube") for (let i = 0; i < 20; i++) { const [x, y] = spot(R * .95, i, 20); s += `<rect x="-6" y="-2.5" width="12" height="5" rx="1.4" fill="${col}" stroke="#D2A94E" stroke-width=".9" transform="translate(${n(x)} ${n(y)}) rotate(${n(r() * 180)})"/>`; }
    else {
      if (!tray && form !== "soup") s += `<path d="M${-R + 3} 6A${R - 3} ${R - 3} 0 0 1 ${n(R * .5)} ${n(-R * .78)}Q${n(R * .1)} ${n(R * .1)} ${-R + 3} 6Z" fill="${col}" stroke="#E2D2A6" stroke-width="1"/>`;
      for (let i = 0; i < 34; i++) { const x = -4 - r() * 26, y = -2 - r() * 24; if (tray || form === "soup" || x * x + y * y < R * R * .72) s += `<ellipse rx="2" ry="1" fill="${i % 3 ? col : "#D9C088"}" transform="translate(${n(tray ? x * 2 + 34 : x)} ${n(tray ? y * 2 + 28 : y)}) rotate(${n(r() * 180)})"/>`; }
    }
  }
  const items = ids.filter(i => C[i]).sort((a, b) => g[b] - g[a]);
  const main = items.filter(i => BIG.has(C[i][0])).slice(0, 1), veg = items.filter(i => !BIG.has(C[i][0]) && !["herb", "seed", "wedge", "ringlet"].includes(C[i][0])).slice(0, 5);
  const garnish = items.filter(i => ["herb", "seed", "wedge", "ringlet"].includes(C[i][0])).slice(0, 3), extra = items.filter(i => BIG.has(C[i][0]) && !main.includes(i)).slice(0, 1);
  const put = (id, k, size, rad) => { const [sh, a, b] = C[id]; for (let i = 0; i < k; i++) { const [x, y] = spot(rad, i, k); s += `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(r() * 360)})">${piece(sh, a, b, size)}</g>`; } };
  const bare = !base && !(sauce && wet), rounds = Math.max(4, 9 - veg.length) + (bare ? 3 : 0), grow = bare ? 1.22 : 1;
  for (let i = 0; i < 2; i++) for (const id of veg) put(id, i ? Math.ceil(rounds / 2) : rounds, C[id][0] === "dot" || C[id][0] === "crumb" || C[id][0] === "pill" ? 5 * grow : 5.6 * grow, R * .8);
  if (main[0]) { const [sh, a, b] = C[main[0]], k = sh === "link" || sh === "drum" ? 3 : sh === "egg" ? 2 : tray ? 3 : 2; for (let i = 0; i < k; i++) s += `<g transform="translate(${n((i - (k - 1) / 2) * (tray ? 27 : 19) + (r() - .5) * 4)} ${n((i % 2 ? 9 : -5) + (r() - .5) * 6)}) rotate(${n(-50 + r() * 60)})">${piece(sh, a, b, sh === "egg" || sh === "blob" ? 9.5 : 10.5)}</g>`; }
  for (const id of extra) put(id, 3, 5, R * .7);
  for (const id of garnish) put(id, C[id][0] === "seed" ? 18 : C[id][0] === "wedge" ? 2 : 7, C[id][0] === "wedge" ? 8 : C[id][0] === "seed" ? 6 : 5, R * .8);
  s += "</g>";
  const out = `<svg class="dish" viewBox="0 0 120 120" aria-hidden="true" focusable="false">${s}</svg>`;
  cache.set(recipe, out); return out;
}
