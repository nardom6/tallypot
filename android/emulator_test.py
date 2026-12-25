"""Drive the release APK on a booted emulator through its real screens, with adb only.

    python android/emulator_test.py app.apk --out screenshots [--old-webview]

Prints PASS or FAIL for every check and exits with 1 if any failed. Only for a throwaway emulator: it erases the app's data,
turns on airplane mode and changes display settings. --old-webview: the phone's WebView is too old, so only the message is checked.
"""
import argparse, json, re, shlex, subprocess, sys, time
import xml.etree.ElementTree as ET
from pathlib import Path

PKG = "io.github.nardom6.tallypot"
DISH = "Eggs poached in spiced pepper"      # has a 1 minute timer, the shortest there is
results, out = [], Path("screenshots")


class Fail(Exception):
    pass


def adb(*args, timeout=90, ok=True):
    r = subprocess.run(["adb", *args], capture_output=True, timeout=timeout, stdin=subprocess.DEVNULL)
    if ok and r.returncode:
        raise Fail(f"adb {' '.join(args)[:120]}: {(r.stderr + r.stdout).decode(errors='replace').strip()[:300]}")
    return r.stdout


def sh(cmd, **kw):
    return adb("shell", cmd, **kw).decode("utf-8", "replace").replace("\r\n", "\n")


def key(code):
    sh(f"input keyevent {code}"); time.sleep(1)


def back():
    key("KEYCODE_BACK")


def need(cond, why):
    if not cond:
        raise Fail(why)


def note(text):
    print("NOTE", text, flush=True)


week, saved = [], {}


# ---- the screen ----
class Node:
    def __init__(self, e):
        self.text, self.desc = e.get("text") or "", e.get("content-desc") or ""
        self.label = re.sub(r"\s+", " ", self.text or self.desc).strip()
        self.id, self.cls = e.get("resource-id") or "", (e.get("class") or "").rsplit(".", 1)[-1]
        self.checked, self.click = e.get("checked") == "true", e.get("clickable") == "true"
        self.x1, self.y1, self.x2, self.y2 = map(int, re.findall(r"-?\d+", e.get("bounds")))
        self.x, self.y = (self.x1 + self.x2) // 2, (self.y1 + self.y2) // 2

    @property
    def value(self):
        """What a text field holds, without the label Android adds after it."""
        number = re.match(r"([\d.]+)(?:, .+)?$", self.label)
        return number[1] if number else re.sub(r",? ?(?:Name|Recipe text)$", "", self.label)

    def __repr__(self):
        return f"{self.cls}({self.label[:60]!r} {self.x1},{self.y1}-{self.x2},{self.y2})"


def dump(tries=6):
    """The only thing that is retried by itself: uiautomator gives up when the screen is still moving."""
    said = ""
    for _ in range(tries):
        said = sh("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml 2>&1", ok=False)
        raw = adb("exec-out", "cat /sdcard/ui.xml 2>/dev/null", ok=False)
        if raw.strip().startswith(b"<?xml"):
            try:
                saved["xml"] = raw
                return [n for n in map(Node, ET.fromstring(raw.decode("utf-8", "replace")).iter("node")) if n.x2 > n.x1 and n.y2 > n.y1]
            except ET.ParseError as e:
                said = str(e)
        time.sleep(1)
    raise Fail("uiautomator could not read the screen: " + said.strip()[-160:])


# The words above (or, for the search box, on) each field. Some WebViews don't pass a field's id on to uiautomator.
FIELDS = {"sstore": "Where do you shop\\?", "wstart": "Your week starts on", "pr": r".+, .+ of .+, at .+", "nf-kcal": "Calorie target per serving",
          "q": None, "it": None, "rn": None}


def field(nodes, id):
    """A text field reads "value, label"; a drop-down is a plain view named like the label above it."""
    boxes = sorted((n for n in nodes if n.cls in ("EditText", "Spinner", "AutoCompleteTextView")), key=lambda n: n.y1)
    if FIELDS[id] is None:
        return boxes[:1]
    named = [b for b in boxes if re.fullmatch(r"(?:.*, )?" + FIELDS[id], b.label)]
    same = sorted((n for n in nodes if n not in boxes and re.fullmatch(FIELDS[id], n.label)), key=lambda n: n.y1)
    if named or id not in ("sstore", "wstart"):
        return named[:1]
    return same[-1:] if len(same) > 1 else []


def match(nodes, pattern=None, id=None):
    if id in FIELDS and not any(n.id.rsplit("/", 1)[-1] == id for n in nodes):
        return field(nodes, id)
    hits = [n for n in nodes if (id is None or n.id.rsplit("/", 1)[-1] == id) and (pattern is None or re.fullmatch(pattern, n.label))]
    return sorted(hits, key=lambda n: not n.click)


def wait(pattern=None, id=None, secs=30):
    end = time.time() + secs
    while True:
        nodes = dump()
        hits = match(nodes, pattern, id)
        if hits:
            return hits[0]
        if time.time() > end:
            raise Fail(f"{pattern or id!r} did not appear. On screen: {[n.label[:40] for n in nodes if n.label][:25]}")
        time.sleep(1)


def gone(pattern, secs=10):
    end = time.time() + secs
    while match(dump(), pattern):
        need(time.time() < end, f"{pattern!r} is still on screen")
        time.sleep(1)


def size():
    raw = adb("exec-out", "screencap")
    return int.from_bytes(raw[:4], "little"), int.from_bytes(raw[4:8], "little"), raw


def swipe(down=True, part=0.35):
    w, h, _ = size()
    a, b = (int(h * (0.5 + part / 2)), int(h * (0.5 - part / 2)))
    sh(f"input swipe {w // 2} {a if down else b} {w // 2} {b if down else a} 500")
    time.sleep(1.2)


def find(pattern=None, id=None):
    """Scroll until the thing is clear of the bars at the top and bottom of the screen."""
    w, h, _ = size()
    dp = int(re.findall(r"density: (\d+)", sh("wm density"))[-1]) / 160
    for down in (True, False):
        last = None
        for _ in range(25):
            nodes = dump()
            tabs = [n for n in match(nodes, "List") if n.y > h * 0.6]
            floor = tabs[0].y1 - 80 * dp if tabs else h * 0.97       # 80: a message may be sitting above the tabs
            for n in match(nodes, pattern, id):
                if h * 0.12 < n.y < floor:
                    return n
            now = [(n.label, n.y1) for n in nodes]
            if now == last:
                break
            last = now
            swipe(down)
    raise Fail(f"{pattern or id!r} was not found by scrolling")


def tap(n):
    sh(f"input tap {n.x} {n.y}"); time.sleep(1.2)


def choose(field_id, value):
    """Pick from a drop-down: Android shows the choices in a window of their own."""
    tap(find(id=field_id))
    end = time.time() + 20
    while True:
        nodes = dump()
        if match(nodes, value) and not any(n.cls == "WebView" for n in nodes):
            break
        need(time.time() < end, f"the choices for {field_id} did not open")
        time.sleep(1)
    tap(match(nodes, value)[0])
    wait(id=field_id)       # the drop-down does not say what it holds; the next screen shows whether it was taken


def tab(name, heading=None):
    tap(wait(name)); wait(heading or name)


def everything(pattern):
    """All matching labels on the page, in order, from the top down."""
    seen, last = [], None
    for _ in range(25):
        nodes = dump()
        for n in sorted(match(nodes, pattern), key=lambda n: n.y1):
            if n.label not in seen:
                seen.append(n.label)
        now = [(n.label, n.y1) for n in nodes]
        if now == last:
            return seen
        last = now
        swipe()
    raise Fail("the page never stopped scrolling")


def ticked(n):
    """uiautomator reports no toggle on a web page as checked, so look for the green box at the start of the row."""
    w, h, raw = size()
    skip = len(raw) - w * h * 4
    for x in range(n.x1 + 20, n.x1 + 110, 3):
        i = skip + (n.y * w + x) * 4
        red, green, blue = raw[i:i + 3]
        if green > red + 40 and green > blue + 20:
            return True
    return False


def shot(name):
    n = len(list(out.glob("*.png"))) + 1
    (out / f"{n:02d}-{re.sub(r'[^a-z0-9]+', '-', name.lower())[:60]}.png").write_bytes(adb("exec-out", "screencap", "-p"))


def brightness():
    w, h, raw = size()
    px = raw[len(raw) - w * h * 4:]
    pts = [(y * w + x) * 4 for y in range(h // 5, h * 4 // 5, 23) for x in range(9, w, 41)]
    return sum(sum(px[p:p + 3]) / 3 for p in pts) / len(pts)


# ---- the phone ----
def resumed():
    return bool(re.search(r"ResumedActivity[:=]\s*[^\n]*?" + re.escape(PKG) + "/", sh("dumpsys activity activities")))


def stop():
    sh(f"am force-stop {PKG}")


def launch():
    said = sh(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1 2>&1", ok=False)
    need("Events injected: 1" in said, "the app has no launcher icon: " + said[-200:])
    time.sleep(2)


def relaunch():
    stop(); time.sleep(1); launch(); wait("Recipes", secs=60)


def alarms():
    return re.findall(r"Alarm\{[^}\n]*" + re.escape(PKG) + r"[^}\n]*\}", sh("dumpsys alarm"))


def notices():
    """The app's notifications now showing: each record's first line and the deeper lines under it."""
    found, text = [], sh("dumpsys notification --noredact")
    for m in re.finditer(r"^( *)NotificationRecord\([^\n]*pkg=" + re.escape(PKG) + r" [^\n]*(?:\n\1 +[^\n]*)*", text, re.M):
        found.append(m[0])
    return found


def until(fn, secs, why):
    end = time.time() + secs
    while not (got := fn()):
        need(time.time() < end, why)
        time.sleep(1)
    return got


def keyboard_top():
    tops = [int(y) for y, y2, seen in re.findall(
        r"type=(?:ITYPE_IME|ime)\b[^\n]*?[fF]rame=\[\d+,(\d+)\]\[\d+,(\d+)\][^\n]*?visible=(true|false)", sh("dumpsys window")) if seen == "true" and int(y2) > int(y) > 0]
    return min(tops) if tops else None


def type_in(field_id, value):
    n = find(id=field_id); tap(n)
    top = until(keyboard_top, 15, "the keyboard did not open")
    time.sleep(1.5)
    n = wait(id=field_id)
    need(n.y2 - n.y1 >= 20 and 0 <= n.y1 and n.y2 <= top, f"the keyboard (from {top}) covers the field: {n}")
    sh("input keyevent KEYCODE_MOVE_END" + " KEYCODE_DEL" * 8 + f"; input text {shlex.quote(value)}"); time.sleep(1)
    n = wait(id=field_id)
    need(n.value == value, f"the field shows {n.label!r}, not {value!r}")
    need(n.y2 <= (keyboard_top() or 10 ** 6), f"the field went behind the keyboard while typing: {n}")
    shot("keyboard " + field_id)


def basket():
    return find(r"\d+ of \d+ in the basket").label


# ---- the checks ----
def check(name, fn):
    began = time.time()
    try:
        fn(); ok, why = True, ""
    except (Fail, subprocess.TimeoutExpired, ValueError, IndexError, KeyError) as e:
        ok, why = False, f": {type(e).__name__} {e}"
    results.append(ok)
    if not ok and "xml" in saved:
        (out / f"FAIL-{len(results):02d}.xml").write_bytes(saved["xml"])
        nodes = [Node(e) for e in ET.fromstring(saved["xml"]).iter("node")]
        why += "\n     screen: " + "; ".join(f"{n.cls}#{n.id}[{n.text[:40]}|{n.desc[:40]}]@{n.y1}" for n in nodes if n.text or n.desc or n.cls in ("EditText", "Spinner"))[:2500]
    print(f"{'PASS' if ok else 'FAIL'} {name} ({time.time() - began:.0f}s){why}", flush=True)
    try:
        shot(("" if ok else "FAIL ") + name)
    except (Fail, subprocess.TimeoutExpired) as e:
        note(f"no screenshot: {e}")




def t_install():
    need("Success" in adb("install", "-r", apk, timeout=240).decode(), "adb install did not succeed")
    info = sh(f"dumpsys package {PKG}")
    need("DEBUGGABLE" not in info, "this is a debuggable build, not the release one")
    need("android.permission.INTERNET" not in info, "the app has internet access")


def t_airplane():
    if api >= 30:
        sh("cmd connectivity airplane-mode enable")
    else:
        sh("settings put global airplane_mode_on 1; su 0 am broadcast -a android.intent.action.AIRPLANE_MODE --ez state true")
    need(sh("settings get global airplane_mode_on").strip() == "1", "airplane mode did not turn on")


def t_first_run():
    sh(f"pm clear {PKG}"); launch()
    wait("A week of dinners that adds up", secs=90); shot("welcome")
    tap(find("Set up my week")); wait("The shop")
    tap(find("Continue")); wait("Choose a store to carry on.*")
    choose("sstore", "Walmart")
    tap(find("Continue")); wait("The food")
    tap(find("Continue")); wait("The kitchen")
    today = sh("date +%A").strip()              # start the week today, so all seven dinners get planned
    choose("wstart", today)
    tap(find("Continue")); wait("The cupboard")
    tap(find("Plan my first week")); wait("This week")


def t_week():
    week[:] = everything("Change .+")
    need(len(week) == 7, f"{len(week)} dinners planned, not 7: {week}")


def t_relaunch():
    need(week, "there is no plan to compare with")
    relaunch(); wait("This week")
    again = everything("Change .+")
    need(again == week, f"the plan changed: {week} -> {again}")


def t_list():
    relaunch(); tab("List", "Shopping list")
    done, n = map(int, re.findall(r"\d+", basket())[:2])
    need(done == 0 and n > 5, f"unexpected list: {done} of {n}")
    item = find(r".+ × .+")
    need(not ticked(item), "the first item already looks ticked")
    tap(item)
    relaunch(); tab("List", "Shopping list")
    need(basket() == f"1 of {n} in the basket", f"the tick was lost: {basket()}")
    box = find(re.escape(item.label))
    need(ticked(box), "the ticked item shows as not ticked")
    others = [n for n in match(dump(), r".+ × .+") if n.label != box.label and box.y2 <= n.y1 + 9 and n.y2 < size()[1] * 0.85]
    need(others and not any(map(ticked, others)), "another item shows as ticked")


def t_copy_share():
    relaunch(); tab("List", "Shopping list")
    tap(wait("Send or shop"))
    tap(wait("Copy the list")); wait("List copied.")
    tap(wait("Send it"))
    until(lambda: re.search(r"ResumedActivity[^\n]*(Chooser|Resolver)", sh("dumpsys activity activities")), 20, "the phone's share sheet did not open")
    shot("share sheet"); back()
    until(resumed, 15, "Back from the share sheet did not return to the app")


def t_price():
    relaunch(); tab("List", "Shopping list")
    p = find(r".+, \$[\d.]+\. Correct the price"); name = p.label.rsplit(", $", 1)[0]
    tap(p); wait("What do you pay\\?")
    type_in("pr", "4.25")
    tap(wait("Save price"))
    gone("What do you pay\\?")
    find(re.escape(name) + r", \$\d+\.\d\d\. Correct the price")
    tap(find(re.escape(name) + r", \$\d+\.\d\d\. Correct the price"))
    need(wait(id="pr").value == "4.25", "the price was not kept")
    wait("Go back to the estimate"); back(); gone("What do you pay\\?")


def t_settings_number():
    relaunch(); tab("Settings")
    type_in("nf-kcal", "650"); key("KEYCODE_ENTER")
    relaunch(); tab("Settings")
    need(find(id="nf-kcal").value == "650", "the number was not kept")
    find("Works without internet\\. .*")


def t_back():
    relaunch()
    more = find("Change .+"); dish = more.label[7:]
    tap(more); wait("Swap for something else"); back()
    gone("Swap for something else")
    need(resumed(), "Back closed the app instead of the sheet"); wait("This week")
    sh(f"input tap {more.x1 - 200} {more.y}"); time.sleep(1)
    wait("Ingredients"); wait(re.escape(dish)); shot("recipe"); back()
    wait("This week")
    need(resumed(), "Back left the app from a recipe")
    back()
    until(lambda: not resumed(), 10, "Back on the first screen did not leave the app")
    launch(); wait("This week")


def t_back_setup():
    for _ in range(2):                      # straight after setup, without a restart in between
        if resumed():
            back(); time.sleep(1.5)
    need(not resumed(), "Back is stuck on the week screen after setup")
    launch(); wait("Recipes", secs=60)


def t_link():
    relaunch(); tab("List", "Shopping list"); tap(wait("Send or shop"))
    wait("Shop online at .+"); n = [x for x in dump() if re.search(r"\d+ × ", x.label)]
    need(n, "no items to shop for online"); tap(n[0]); time.sleep(3)
    if resumed():
        wait("No app on this phone can open that\\.", secs=5); note("this emulator has no browser, so the app said so")
    else:
        note("opened in " + (re.search(r"ResumedActivity[^\n]*?u0 (\S+)", sh("dumpsys activity activities")) or ["", "another app"])[1])
        shot("store link"); launch()
    need(resumed(), "the app did not come back")


def open_dish():
    relaunch(); tab("Recipes")
    tap(wait(id="q")); sh("input text " + shlex.quote("Eggs%spoached")); time.sleep(1.5)
    if keyboard_top():
        back()
    tap(find(DISH + ".*")); wait("Ingredients")


def open_timer_step():
    tap(find("Start cooking")); wait(r"Step 1 of \d+")
    for _ in range(9):
        if match(dump(), "Start 1 minute timer"):
            return wait("Start 1 minute timer")
        tap(wait("Next step"))
    raise Fail("no step with a 1 minute timer")


def awake():
    text = sh("dumpsys window windows")
    if re.search(r"mHoldScreenWindow=Window\{[^}\n]*" + re.escape(PKG), text):
        return True
    return any(PKG + "/" in b.split("\n")[0] and "KEEP_SCREEN_ON" in b for b in re.split(r"\n  (?=Window #)", text))


def t_cook():
    open_dish()
    need(not awake(), "the screen is kept on outside cook mode")
    open_timer_step()
    need(awake(), "the screen is not kept on in cook mode")
    back(); gone("Next step"); wait("Ingredients")
    need(not awake(), "the screen is still kept on after leaving cook mode")


def allow_notifications():
    if api < 33:
        return
    until(lambda: "GrantPermissions" in sh("dumpsys window | grep mCurrentFocus"), 15, "the app did not ask to show notifications")
    shot("permission")
    # The ticking timer behind the question keeps uiautomator from reading it, so the app is paused for a moment.
    pid = sh(f"pidof {PKG}").strip()
    sh(f"su 0 kill -STOP {pid}")
    try:
        yes = match(dump(), id="permission_allow_button")
    finally:
        sh(f"su 0 kill -CONT {pid}")
    need(yes, "the permission question has no Allow button")
    tap(yes[0])
    until(lambda: re.search(r"POST_NOTIFICATIONS: granted=true", sh(f"dumpsys package {PKG}")), 10, "the permission was not granted")


def ring(began):
    """Wait for the notification and check it is a proper alarm."""
    n = until(notices, 60 - (time.time() - began) + 20, "no notification when the timer ended")[0]
    took = time.time() - began
    need(took > 50, f"the timer rang after only {took:.0f}s")
    need("usage=USAGE_ALARM" in n, "the notification does not use the alarm sound channel")
    need(not re.search(r"mSound=null", n), "the notification channel has no sound")
    title = re.search(r"android\.title=\w+ \((.*)\)", n)
    need(title, "the notification has no title")
    note(f"rang {took:.0f}s after the tap: {title[1]!r}")
    return title[1]


def t_timer_open():
    open_dish(); start = open_timer_step()
    need(not alarms(), "an alarm was already set")
    began = time.time(); tap(start)
    if "permission" not in saved:
        allow_notifications(); saved["permission"] = True
    a = until(alarms, 10, "no alarm in dumpsys alarm")
    note("alarm: " + a[0][:160]); shot("timer running")
    ring(began); wait(".*time's up.*")
    dismiss = wait("Dismiss timer for .+"); saved["cross"] = dismiss
    tap(dismiss); gone(".*time's up.*")
    until(lambda: not notices(), 10, "the notification stayed after Dismiss")


def t_timer_cancel():
    need("cross" in saved, "the first timer check has to pass first")
    open_dish(); tap(open_timer_step())
    until(alarms, 10, "no alarm in dumpsys alarm")
    tap(saved["cross"])                     # same place as Dismiss: a ticking screen can't be read
    until(lambda: not alarms(), 10, "the alarm is still set after Cancel")
    wait("Start 1 minute timer")


def t_timer_stopped():
    open_dish(); tap(open_timer_step())
    until(alarms, 10, "no alarm in dumpsys alarm")
    stop(); time.sleep(1); need(not alarms(), "a force stop should have dropped the alarm")
    launch(); until(alarms, 40, "the timer was not set again when the app opened")
    until(notices, 80, "the timer did not ring after the app was stopped and reopened")
    open_dish(); tap(find("Start cooking"))     # timers are listed in cook mode, also after another restart
    tap(wait("Dismiss timer for .+")); gone(".*time's up.*")
    until(lambda: not notices(), 10, "the notification stayed after Dismiss")


def t_timer_closed():
    open_dish(); start = open_timer_step()
    began = time.time(); tap(start)
    until(alarms, 10, "no alarm in dumpsys alarm")
    key("KEYCODE_HOME"); key("KEYCODE_SLEEP")
    until(lambda: "mWakefulness=Awake" not in sh("dumpsys power"), 10, "the screen did not turn off")

    def dead():
        sh(f"am kill {PKG}")
        return not sh(f"pidof {PKG}", ok=False).strip()
    until(dead, 30, "Android did not close the app in the background")
    need(alarms(), "the alarm went away with the app")
    title = ring(began)
    key("KEYCODE_WAKEUP"); sh("wm dismiss-keyguard"); time.sleep(1)
    need(not resumed(), "the app opened by itself")
    sh("cmd statusbar expand-notifications"); time.sleep(2); shot("notification")
    tap(wait(".*" + re.escape(re.sub(r"\s+", " ", title)) + ".*", secs=15))
    until(resumed, 20, "tapping the notification did not open the app")


def send(text):
    said = sh(f"am start -a android.intent.action.SEND -t text/plain -p {PKG} --es android.intent.extra.TEXT {shlex.quote(text)} 2>&1")
    need("Error" not in said, said[-200:])


def t_share_in():
    recipe = "Lemon {} rice\n\nServes 2\n\nIngredients\n200 g rice\n1 lemon\n1 tbsp olive oil\n\nMethod\nBoil the rice.\nStir in the lemon."
    for state in ("cold", "warm"):
        if state == "cold":
            stop(); time.sleep(1)
        else:
            relaunch()
        send(recipe.format(state)); time.sleep(2)
        wait("Add your own recipe", secs=60)
        box = wait(id="it")
        need(f"Lemon {state} rice" in box.label and "olive oil" in box.label, f"the shared text is missing ({state}): {box}")
        shot("shared " + state)
        tap(wait("Read it")); wait("Check the recipe")
        need(wait(id="rn").value == f"Lemon {state} rice", "the recipe name was not read")
    tap(find("Save recipe")); wait("Lemon warm rice", secs=15)
    relaunch(); need(not match(dump(), "Add your own recipe"), "the old shared text came back")


def t_backup():
    sh("rm -f /sdcard/Download/tallypot-*.json")
    relaunch(); tab("Settings")
    tap(find("Save a backup")); wait("(?i)save", secs=30); shot("save dialog")
    tap(wait("(?i)save")); wait("Backup saved\\.", secs=20)
    name = sh("ls /sdcard/Download").split(); name = [n for n in name if re.fullmatch(r"tallypot-[\d-]+\.json", n)]
    need(len(name) == 1, "no backup in Downloads")
    text = adb("exec-out", f"cat /sdcard/Download/{name[0]}").decode("utf-8")
    held = json.loads(text)
    need(held.get("app") == "tallypot" and len(held["entries"]) > 10, "the backup is not complete")
    need("Lemon warm rice" in text, "the saved recipe is missing from the backup")
    tap(find("Save a backup")); wait("(?i)save", secs=30)
    for _ in range(3):
        if not resumed():
            back()
    until(resumed, 10, "cancelling did not return to the app"); wait("Settings")
    tap(find("Restore a backup"))
    until(lambda: not resumed(), 20, "the file picker did not open")
    tap(wait(re.escape(name[0]) + ".*", secs=30)); wait(r"Backup restored: \d+ entries\.", secs=20)


def t_dark():
    relaunch()
    light = brightness()
    try:
        sh("cmd uimode night yes"); time.sleep(3); wait("This week", secs=30)
        dark = brightness(); shot("dark")
    finally:
        sh("cmd uimode night no"); time.sleep(3)
    wait("This week", secs=30); again = brightness()
    need(light > 150 and again > 150, f"the light look is too dark ({light:.0f}, {again:.0f})")
    need(dark < 90, f"the dark look is too bright ({dark:.0f})")


def t_font():
    try:
        sh("settings put system font_scale 1.3"); relaunch()
        w, h, _ = size()
        for t in ("Week", "List", "Recipes", "Settings"):
            n = wait(t)
            need(n.x1 >= 0 and n.x2 <= w and n.y2 <= h, f"{t} does not fit: {n}")
        need(everything("Change .+") == week, "dinners are missing with large text")
        tab("List", "Shopping list"); shot("large text list")
    finally:
        sh("settings put system font_scale 1.0"); time.sleep(2)


def t_rotate():
    open_dish()
    try:
        sh("settings put system accelerometer_rotation 0; settings put system user_rotation 1"); time.sleep(4)
        w, h, _ = size()
        need(w > h, "the screen did not turn")
        wait(DISH + ".*", secs=30); need(resumed(), "the app closed"); shot("landscape")
        tab("List", "Shopping list"); find(r"\d+ of \d+ in the basket")
    finally:
        sh("settings put system user_rotation 0"); time.sleep(4)
    wait("Shopping list – Tallypot", secs=30); find(r"\d+ of \d+ in the basket")


def t_old():
    sh(f"pm clear {PKG}"); launch()
    n = wait(r"(?i).*webview.*", secs=60)
    need(re.search(r"(?i)update", " ".join(x.label for x in dump())), f"the message does not say what to do: {n}")
    need(resumed(), "the app closed")


def t_log():
    log = adb("logcat", "-d", "-v", "threadtime", timeout=120).decode("utf-8", "replace")
    (out / "logcat.txt").write_text(log, encoding="utf-8")
    bad = re.findall(r"^.*(?:FATAL EXCEPTION|Fatal signal|ANR in ).*$", log, re.M)
    ours = [m[0] for m in re.finditer(r"^.*(?:Process: |ANR in |>>> )" + re.escape(PKG) + r".*$", log, re.M)]
    page = [m[0] for m in re.finditer(r"^.*CONSOLE.*(?:Uncaught|SyntaxError|TypeError|ReferenceError|Refused to).*$", log, re.M)]
    if bad and not ours:
        note(f"{len(bad)} crash lines from other programs on the emulator, such as {bad[0][:140]}")
    need(not ours, "crash or freeze: " + " | ".join(ours[:3]))
    need(old or not page, "page errors: " + " | ".join(p[-250:] for p in page[:3]))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("apk"); p.add_argument("--out", default="screenshots"); p.add_argument("--old-webview", action="store_true")
    a = p.parse_args()
    apk, out, old = a.apk, Path(a.out), a.old_webview
    out.mkdir(parents=True, exist_ok=True)
    if sh("getprop ro.kernel.qemu").strip() != "1" and sh("getprop ro.boot.qemu").strip() != "1":
        sys.exit("This only runs on an emulator, because it erases and changes things.")
    api = int(sh("getprop ro.build.version.sdk"))
    webview = re.search(r"Current WebView package[^\n]*", sh("dumpsys webviewupdate"))
    note(f"Android API {api}. {webview[0] if webview else 'WebView version unknown'}")
    # Pop-ups about other programs on a slow emulator would cover the app. Tallypot's own are still found in the log.
    sh("settings put global hide_error_dialogs 1; settings put secure show_ime_with_hard_keyboard 1; settings put system accelerometer_rotation 0; "
       "settings put system user_rotation 0; svc power stayon true; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; logcat -G 16M; logcat -c", ok=False)
    checks = [("installs as a release app without internet access", t_install)]
    if old:
        checks += [("an old WebView gets a clear message", t_old)]
    else:
        checks += [
            ("airplane mode is on", t_airplane), ("first launch and setup, offline", t_first_run), ("seven dinners are planned", t_week),
            ("Back right after setup leaves the app", t_back_setup), ("the plan survives a force-stop", t_relaunch), ("shopping list, and a tick survives a restart", t_list),
            ("copy and share the list", t_copy_share), ("store links open outside the app", t_link), ("price field stays above the keyboard", t_price),
            ("settings field stays above the keyboard", t_settings_number), ("Back button", t_back),
            ("recipe and cook mode, screen kept on", t_cook), ("timer rings with the app open", t_timer_open),
            ("cancelling a timer cancels the alarm", t_timer_cancel), ("a running timer survives a force-stop", t_timer_stopped), ("timer rings with the phone locked and the app closed", t_timer_closed),
            ("text shared from another app reaches the import screen", t_share_in), ("save and restore a backup", t_backup),
            ("dark mode", t_dark), ("large text", t_font), ("rotation", t_rotate)]
    for c in checks:
        check(*c)
        if c[1] is t_first_run and not results[-1]:
            note("setup did not finish, so the other checks can't mean anything and are skipped"); break
    for c in [("no crash, freeze or page error in the log", t_log)]:
        check(*c)
    print(f"{sum(results)} of {len(results)} checks passed", flush=True)
    sys.exit(0 if all(results) else 1)
