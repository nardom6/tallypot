// State: one flat map of key -> {v, t}, saved on this device and, if the user joins a household, synced per key.
const SAVE = "tallypot.v1", HOUSE = "tallypot.household";
/** The phone's own abilities when running as the Android app (see SPEC.md), null in a browser. */
export const native = window.TallypotAndroid || null;
/** A time limit for fetch. Older browsers lack it and simply wait. */
export const limit = ms => AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined;
const listeners = new Set();
const str = (v, n = 80) => typeof v === "string" && v.length > 0 && v.length <= n, num = (v, a, b) => typeof v === "number" && v >= a && v <= b, int = (v, a, b) => num(v, a, b) && Number.isInteger(v), strs = v => Array.isArray(v) && v.length <= 300 && v.every(x => str(x)), only = (v, k) => v && typeof v === "object" && !Array.isArray(v);
const PREF = { store: v => str(v), diet: v => str(v), units: v => ["metric", "cups", "oz"].includes(v), budget: v => num(v, 0, 1e5), kcal: v => num(v, 0, 1e4), protein: v => num(v, 0, 1e3), people: v => int(v, 1, 10), weekStart: v => int(v, 0, 6), cookDays: v => Array.isArray(v) && v.length > 0 && v.length <= 7 && v.every(x => int(x, 0, 6)), ready: v => v === true };
for (const k of ["allergens", "never", "less", "equipment", "priorities", "pantry"]) PREF[k] = strs;
const DATE = /^\d{4}-\d\d-\d\d/;
/** Synced and restored values come from other devices and files, so anything the screens couldn't draw counts as empty. */
export function valid(k, v) {
  if (v === null) return true;
  const rest = k.slice(2);
  switch (k.slice(0, 2)) {
    case "p.": return !!PREF[rest]?.(v);
    case "m.": return DATE.test(rest) && only(v) && str(v.r, 120) && int(v.n, 1, 20);
    case "f.": return v === true;
    case "g.": return v === 1 || v === -1;
    case "h.": return DATE.test(rest) && v === true;
    case "k.": return DATE.test(rest) && (v === true || num(v, 0, 1e5));
    case "x.": return DATE.test(rest) && only(v) && str(v.name, 200);
    case "c.": return num(v, 0, 1e5);
    case "r.": return only(v) && v.id === rest && str(v.name, 200) && num(v.serves, 1, 100) && num(v.minutes, 1, 3000) && typeof (v.blurb ?? "") === "string" && typeof (v.cuisine ?? "") === "string" && typeof (v.form ?? "") === "string" && typeof (v.sourceUrl ?? "") === "string"
      && Array.isArray(v.needs) && v.needs.every(strs) && strs(v.tags) && Array.isArray(v.extras) && v.extras.every(x => str(x, 1000)) && Array.isArray(v.ingredients) && v.ingredients.length <= 200 && v.ingredients.every(i => only(i) && str(i.id) && num(i.g, 0, 1e6) && typeof (i.note ?? "") === "string")
      && Array.isArray(v.steps) && v.steps.length <= 200 && v.steps.every(s => only(s) && typeof s.text === "string" && (s.timerMin === undefined || num(s.timerMin, 0, 1e4)));
  }
  return false;
}
let map = new Map(), dirty = new Set(), house = null, saveFailed = false;

export const DEFAULTS = { store: null, budget: 80, people: 2, diet: "any", allergens: [], never: [], less: [], equipment: ["stovetop", "oven"],
  priorities: [], weekStart: 1, cookDays: [0, 1, 2, 3, 4, 5, 6], kcal: null, protein: null, units: "metric", pantry: [] };

function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
export function load() {
  const s = read(SAVE); house = read(HOUSE);
  map = new Map(s && Array.isArray(s.e) ? s.e.filter(e => Array.isArray(e) && e[1] && valid(e[0], e[1].v ?? null)) : []); dirty = new Set(s && s.d || []);
}
function save() {
  try { localStorage.setItem(SAVE, JSON.stringify({ e: [...map], d: house ? [...dirty] : [] })); saveFailed = false; }
  catch { saveFailed = true; }
}
export const storageFull = () => saveFailed;
export const onChange = fn => listeners.add(fn);
const tell = why => listeners.forEach(f => f(why));

export const get = k => map.get(k)?.v ?? null;
export const pref = k => { const e = map.get("p." + k); return e && e.v !== undefined && (e.v !== null || DEFAULTS[k] === null || k === "budget") ? e.v : DEFAULTS[k]; };
/** Write several keys at once: setMany({key: value|null}). Returns an undo function. */
export function setMany(obj) {
  const before = {}, t = Date.now();
  for (const [k, v] of Object.entries(obj)) {
    before[k] = get(k);
    map.set(k, { v, t: Math.max(t, (map.get(k)?.t || 0) + 1) });
    dirty.add(k);
  }
  save(); tell("local"); queueSync();
  return () => setMany(before);
}
export const set = (k, v) => setMany({ [k]: v });
export function* entries(prefix) { for (const [k, e] of map) if (e.v !== null && k.startsWith(prefix)) yield [k.slice(prefix.length), e.v]; }

// ---- backup ----
export const exportData = () => JSON.stringify({ app: "tallypot", version: 1, entries: [...map].map(([k, e]) => [k, e.v]).filter(e => e[1] !== null) }, null, 1);
const KEY = /^[pmfghkxrc]\.[\w.!:-]{1,120}$/;
export function importData(text) {
  const d = JSON.parse(text);
  if (d?.app !== "tallypot" || !Array.isArray(d.entries)) throw new Error("That file is not a Tallypot backup.");
  const o = {};
  for (const e of d.entries) if (Array.isArray(e) && KEY.test(e[0]) && valid(e[0], e[1])) o[e[0]] = e[1];
  setMany(o); return Object.keys(o).length;
}
export function wipe() { localStorage.removeItem(SAVE); localStorage.removeItem(HOUSE); map = new Map(); dirty = new Set(); house = null; }

// ---- server ----
export const server = { ok: false, photo: false };
export async function api(path, opts = {}) {
  if (native) throw Object.assign(new Error("This app doesn't use a Tallypot server."), { status: 0 });
  let res;
  try {
    res = await fetch("api/" + path, { method: opts.method || (opts.body ? "POST" : "GET"), cache: "no-store",
      headers: { ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(house ? { Authorization: "Bearer " + house.token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined, signal: limit(opts.timeout || 15000) });
  } catch { throw Object.assign(new Error("Can't reach the Tallypot server. Check your connection and try again."), { status: 0 }); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw Object.assign(new Error(data?.error || "The server gave an unexpected answer."), { status: res.status });
  return data;
}
export async function checkServer() {
  try { const h = await api("health", { timeout: 4000 }); server.ok = h.app === "tallypot"; server.photo = !!h.photo; }
  catch { server.ok = false; server.photo = false; }
  tell("server"); return server.ok;
}

// ---- household sync ----
let timer = 0, running = null, again = false;
export const sync = { status: "idle", at: 0, error: "" };
export const household = () => house;
const saveHouse = () => localStorage.setItem(HOUSE, JSON.stringify(house));
function queueSync() { if (house) { clearTimeout(timer); timer = setTimeout(syncNow, 700); } }
export function syncNow() {
  if (!house) return Promise.resolve();
  if (running) { again = true; return running; }
  return running = run().finally(() => { running = null; if (again) { again = false; queueSync(); } });
}
async function run() {
  sync.status = "busy";
  try {
    let more = true, notShared = "";
    while (more && house) {
      let size = 0;
      const keys = [...dirty].slice(0, 400), sent = []; for (const s of keys.map(k => ({ k, ...(map.get(k) || { v: null, t: Date.now() }) }))) { size += JSON.stringify(s).length; if (sent.length && size > 9e5) break; sent.push(s); }
      const out = await api("sync", { body: { since: house.rev || 0, changes: sent } });
      if (!house) return;
      for (const c of sent) if ((map.get(c.k)?.t || 0) <= c.t) dirty.delete(c.k);
      if (out.rejected?.length) notShared = `${out.rejected.length === 1 ? "One thing" : out.rejected.length + " things"} couldn't be shared: ${out.rejected[0].error || "the server refused it"}`;
      let changed = false;
      for (const c of out.changes) {
        const mine = map.get(c.k);
        if (!valid(c.k, c.v)) continue;
        if (!mine || !dirty.has(c.k) || c.t > mine.t) {
          if (JSON.stringify(mine?.v) !== JSON.stringify(c.v)) changed = true;
          map.set(c.k, { v: c.v, t: c.t }); dirty.delete(c.k);
        }
      }
      house.rev = out.rev; saveHouse(); save();
      if (changed) tell("remote");
      more = dirty.size > 0 && sent.length > 0 && (keys.length === 400 || sent.length < keys.length);
    }
    sync.status = "ok"; sync.at = Date.now(); sync.error = notShared;
  } catch (e) {
    sync.status = "error"; sync.error = e.message;
    if (e.status === 401) { house = null; localStorage.removeItem(HOUSE); sync.error = "This phone is no longer in the household. Your plan is still here."; }
  }
  tell("sync");
}
export async function createHousehold(device) {
  const h = await api("household", { body: { device } });
  house = { code: h.code, token: h.token, rev: 0 }; saveHouse();
  for (const k of map.keys()) dirty.add(k);
  await syncNow(); return h.code;
}
/** Joining takes on the household's plan: what is only on this phone is replaced, except recipes and favourites. */
export async function joinHousehold(code, device) {
  const h = await api("household/join", { body: { code, device } });
  house = { code: h.code, token: h.token, rev: 0 }; saveHouse();
  for (const k of [...map.keys()]) if (/^[rf]\./.test(k)) dirty.add(k); else { map.delete(k); dirty.delete(k); }
  await syncNow();
}
export async function leaveHousehold() {
  await api("household/me", { method: "DELETE" }); forgetHousehold();
}
/** Stop syncing on this phone only, for when the server can't be reached any more. */
export function forgetHousehold() {
  house = null; localStorage.removeItem(HOUSE); dirty.clear(); save(); tell("sync");
}
export function setCode(code) { if (house && code && code !== house.code) { house.code = code; saveHouse(); } }
export function startPolling() {
  const tick = () => { if (house && document.visibilityState === "visible") syncNow(); };
  setInterval(tick, 15000); document.addEventListener("visibilitychange", tick); addEventListener("online", tick); tick();
}
