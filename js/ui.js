// Small rendering helpers: safe templates, icons, sheets, toasts.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const out = v => v === null || v === undefined || v === false || v === true ? "" : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join("") : esc(v);
/** Everything interpolated is escaped unless it came from html`` or raw(). */
export const html = (s, ...v) => new Raw(s.reduce((a, p, i) => a + p + (i < v.length ? out(v[i]) : ""), ""));

const P = {
  week: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", list: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2", book: "M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6", you: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18", more: "M12 5.5v.01M12 12v.01M12 18.5v.01", check: "M5 12.5l4.5 4.5L19 7", plus: "M12 5v14M5 12h14", minus: "M5 12h14", swap: "M4 8h14l-4-4M20 16H6l4 4", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3", unlock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2",
  heart: "M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z", trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13", move: "M4 7h10M4 12h7M4 17h10M16 9l4 3-4 3", people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M3 20c0-3.500 2.500-6 6-6s6 2.500 6 6M16 4.500a3.500 3.500 0 0 1 0 6M18 14.500c2 .8 3 2.800 3 5.500",
  cart: "M3 4h3l2.500 11h9L20 8H7M10 19.500v.01M17 19.500v.01", share: "M12 15V4M8 7.500L12 4l4 3.500M5 12v8h14v-8", dice: "M5 5h14v14H5zM9 9v.01M15 15v.01M12 12v.01", pan: "M4 11h12a6 6 0 0 1-12 0zM16 12h5M8 7V5M12 7V5", up: "M7 11l4-7c1.500 0 2.500 1 2.200 2.500L12.500 10H18a2 2 0 0 1 2 2.300l-1 5.700a2 2 0 0 1-2 2H7zM7 11H4v9h3", down: "M17 13l-4 7c-1.500 0-2.500-1-2.200-2.500l.7-3.500H6a2 2 0 0 1-2-2.300L5 6a2 2 0 0 1 2-2h10zM17 13h3V4h-3",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2", link: "M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1", camera: "M4 8h4l1.500-3h5L16 8h4v11H4zM12 16.500a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400", text: "M5 5h14M5 10h14M5 15h9M5 20h6", copy: "M9 9h11v11H9zM5 15H4V4h11v1", ext: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M16 16l4.500 4.500", edit: "M4 20l1-4L16 5l3 3L8 19z",
};
export const icon = (n, cls = "") => raw(`<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${P[n]}"/></svg>`);
export const $ = (s, r = document) => r.querySelector(s);

let toastTimer = 0, toastAt = 0;
/** On a change of screen, clear messages that belong to the last one. */
export const staleToast = () => { if (Date.now() - toastAt > 600) $("#toast").hidden = true; };
export function toast(msg, label, fn) {
  const t = $("#toast"); clearTimeout(toastTimer); toastAt = Date.now();
  t.innerHTML = html`<span class="grow">${msg}</span>${label && html`<button type="button">${label}</button>`}`; t.hidden = false; const host = document.querySelector("dialog[open]") || document.body; if (t.parentNode !== host) { host.append(t, $("#live")); }
  if (label) t.querySelector("button").onclick = () => { t.hidden = true; fn(); };
  $("#live").textContent = ""; setTimeout(() => $("#live").textContent = msg, 50);
  toastTimer = setTimeout(() => { if (t.contains(document.activeElement)) return void (toastTimer = setTimeout(() => t.hidden = true, 8000)); t.hidden = true; }, label ? 9000 : 4500);
}

// ---- sheets: one <dialog> at a time; Android's back button closes it ----
let open = null;
/** body is a function returning html``, so the sheet can redraw itself. */
export function sheet(title, body, { onClose } = {}) {
  if (open) { open.body = body; open.title = title; open.onClose = onClose; document.body.append($("#toast"), $("#live")); open.d.innerHTML = ""; drawSheet(); open.d.scrollTop = 0; $("#sheet-title").focus({ preventScroll: true }); return; }
  const from = document.activeElement?.dataset?.k || document.activeElement?.id;
  $("#layer").innerHTML = '<dialog aria-labelledby="sheet-title"></dialog>';
  const d = $("dialog"); open = { title, body, onClose, from, d };
  drawSheet(); d.showModal(); history.pushState({ sheet: 1 }, "");
  d.addEventListener("cancel", e => { e.preventDefault(); closeSheet(); });
  let down = false; d.addEventListener("pointerdown", e => down = e.target === d); d.addEventListener("click", e => { if (e.target === d && down) closeSheet(); });
}
export function drawSheet() {
  if (!open) return;
  const kept = [...open.d.querySelectorAll(":scope > #toast, :scope > #live")];
  keepFocus(open.d, () => open.d.innerHTML = html`<div class="sheet"><div class="head"><h2 id="sheet-title" tabindex="-1">${open.title}</h2><button class="icon" type="button" data-act="close" aria-label="Close" data-k="sheet-close">${icon("close")}</button></div>${open.body()}</div>`); open.d.append(...kept);
}
export const sheetOpen = () => !!open;
function finish() { const o = open; if (!o) return; open = null; document.body.append($("#toast"), $("#live")); o.d.close(); $("#layer").innerHTML = ""; o.onClose?.(); ((o.from && (document.querySelector(`[data-k="${CSS.escape(o.from)}"]`) || document.getElementById(o.from))) || $("#app")).focus({ preventScroll: true }); }
let afterPop = null;
export function closeSheet(then) { if (!open) { then?.(); return; } if (history.state?.sheet) { afterPop = then || null; history.back(); } else { finish(); then?.(); } }
/** Returns true when the back press only closed a sheet. */
export function popped() { if (!open) return false; finish(); const f = afterPop; afterPop = null; f?.(); return true; }

/** Redraw without losing the user's place: focus, caret and typed text survive. */
export function keepFocus(root, draw) {
  const a = document.activeElement, inside = a && root.contains(a), key = inside && (a.dataset.k ? `[data-k="${CSS.escape(a.dataset.k)}"]` : a.id ? "#" + CSS.escape(a.id) : null);
  const text = inside && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== "file" ? { v: a.value, s: a.type === "number" ? null : a.selectionStart } : null;
  const typed = [...root.querySelectorAll("form[data-form] [id]")].filter(e => e.type !== "file" && "value" in e && e.form).map(e => [e.form.dataset.form + "/" + (e.form.dataset.id || ""), e.id, e.value]);
  draw();
  for (const [f, id, v] of typed) { const e = document.getElementById(id); if (e?.form && root.contains(e) && e.form.dataset.form + "/" + (e.form.dataset.id || "") === f && e.value !== v) e.value = v; }
  const b = key && root.querySelector(key);
  if (b) { b.focus({ preventScroll: true }); if (text) { b.value = text.v; if (text.s !== null) try { b.setSelectionRange(text.s, text.s); } catch { /* not a text field */ } } }
}
