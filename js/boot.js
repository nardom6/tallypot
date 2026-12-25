// Plain script, loaded before the app: if the app hasn't started (a file failed to load), try once more, then offer a button.
(function () {
  var KEY = "tallypot.retry";
  function started() { return !document.getElementById("loading"); }
  function check() {
    if (started()) { try { sessionStorage.removeItem(KEY); } catch (e) { /* private mode */ } return; }
    var tried = true;
    try { tried = sessionStorage.getItem(KEY) === "1"; sessionStorage.setItem(KEY, "1"); } catch (e) { /* no automatic retry then */ }
    if (!tried) return location.reload();
    var p = document.getElementById("loading"), b = document.createElement("button");
    p.textContent = window.TallypotAndroid ? "Tallypot is having trouble loading. Update Android System WebView in the Play Store, then open Tallypot again. " : "Tallypot is having trouble loading. Check your connection. ";
    b.className = "btn"; b.type = "button"; b.textContent = "Try again"; b.onclick = function () { location.reload(); };
    p.appendChild(b);
  }
  // A failed script reports itself straight away; the timer covers a connection that just hangs.
  addEventListener("error", function (e) { if (e.target && e.target.tagName === "SCRIPT") setTimeout(check, 300); }, true);
  setTimeout(check, 15000);
})();
