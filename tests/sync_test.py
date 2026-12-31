"""The phone and a computer at the same time, on the real WebServer and FinanceDb: python3 tests/sync_test.py

"Phone" is the phone's page with the Java bridge of tests/stub.js whose database calls go to the same
FinanceDb the server uses; "pc" is the computer's page as the server serves it. Covers what each sees of
the other's changes, edits of different and of the same things, deletions, two browser tabs, a lost
connection, an answer lost after the write, a new code, and that nothing is lost or doubled.
"""
import json, sqlite3, subprocess, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

APP = Path(__file__).resolve().parent.parent
JVM = APP / "tests/jvm"
CP = "/usr/share/java/com.android.json.jar:/usr/share/java/sqlite-jdbc.jar:/usr/share/java/slf4j-api.jar"
OUT = Path(tempfile.mkdtemp())
SRC = "../../src/by/finance/app/"
subprocess.run(["javac", "-encoding", "utf-8", "-cp", CP, "-d", str(OUT), "android/content/Context.java", "android/database/Cursor.java", "android/database/DatabaseErrorHandler.java",
                "android/database/sqlite/SQLiteDatabase.java", "by/finance/app/DbAccess.java", "by/finance/app/PcAccess.java",
                SRC + "FinanceDb.java", SRC + "WebServer.java", SRC + "LockPolicy.java", "PcHarness.java", "LockTest.java"],
               cwd=JVM, check=True, capture_output=True)
r = subprocess.run(["java", "-cp", f"{OUT}:{CP}", "by.finance.app.LockTest"], capture_output=True, text=True)
assert r.stdout.strip() == "lock policy: ok", r.stderr
print(r.stdout.strip())

# a database of version 55, before revisions: opened as it is, everything still there, stale writes refused
old_file = OUT / "old.db"
q = sqlite3.connect(old_file)
q.executescript("""create table tx(id text primary key, date text, t integer, type integer, acc text, to_acc text, cat text, byn integer, amt integer, to_amt integer, note text, extra text);
create table accounts(id text primary key, ord integer, data text); create table cats(id text primary key, ord integer, data text); create table meta(key text primary key, value text);
insert into tx values('x','2026-01-01',1,1,'a',null,'c',5,5,null,'old',null); insert into accounts values('a',0,'{"id":"a"}'); insert into meta values('v','2');""")
q.commit(); q.close()
p55 = subprocess.Popen(["java", "-cp", f"{OUT}:{CP}", "PcHarness", str(old_file), "."], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
p55.stdout.readline()


def ask55(line):
    p55.stdin.write(line + "\n"); p55.stdin.flush(); return json.loads(p55.stdout.readline())


d = ask55("load"); empty = {"tx": [], "del": [], "meta": {}, "delMeta": []}
assert [t["note"] for t in d["tx"]] == ["old"] and d["rev"] > 1.7e12
assert ask55("write " + json.dumps({**empty, "del": ["x"]}))["ok"] is False and ask55("write " + json.dumps({**empty, "del": ["x"], "base": d["rev"] - 1}))["ok"] is False
assert ask55("write " + json.dumps({**empty, "meta": {"hide": "true"}, "base": d["rev"]})) == {"ok": True, "rev": d["rev"] + 1}
assert ask55(f"since {d['rev']}") == {"rev": d["rev"] + 1, "tx": [], "del": [], "meta": {"hide": "true"}, "delMeta": []} and ask55("since 5")["full"] is True
p55.kill(); print("a database from before revisions: ok")

server = subprocess.Popen(["java", "-Dfile.encoding=UTF-8", "-cp", f"{OUT}:{CP}", "PcHarness", str(OUT / "db"), str(APP / "assets")],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
host, code = server.stdout.readline().split()
port = host.split(":")[1]
lock = threading.Lock()


def java(line):
    with lock:
        server.stdin.write(line + "\n"); server.stdin.flush()
        a = server.stdout.readline().rstrip("\n")
        assert not a.startswith("ERR"), a
        return a


class PhoneDb(BaseHTTPRequestHandler):
    """The phone page's database calls."""
    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"])).decode()
        a = java(body).encode()
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Length", str(len(a)))
        self.end_headers(); self.wfile.write(a)

    def log_message(self, *a): pass


bridge = ThreadingHTTPServer(("127.0.0.1", 0), PhoneDb)
threading.Thread(target=bridge.serve_forever, daemon=True).start()
PHONE = (APP / "tests/stub.js").read_text() + """
(() => {
  const ask = line => {
    const x = new XMLHttpRequest();
    x.open("POST", "http://127.0.0.1:%d/", false);
    x.send(line);
    return x.responseText;
  };
  Object.assign(window.Store, {
    dbLoad: () => ask("load"),
    dbRev: () => ask("rev"),
    dbSince: r => ask("since " + r),
    dbWrite: d => (window.__failWrite ? "" : ask("write " + d)),
    pcStatus: () => (window.__pcOff ? "" : '{"url":"http://%s","code":"%s"}'),
  });
})();
""" % (bridge.server_port, host, code)

DATA = {
    "v": 2, "rates": {"BYN": 1, "USD": 3}, "budgets": {}, "favs": ["donut"], "custom": [], "drawerSeen": True,
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"}, {"id": "cash", "name": "Cash", "group": "Cash", "cur": "BYN"}],
    "cats": [{"id": "food", "name": "food", "type": 1, "parent": ""}, {"id": "car", "name": "car", "type": 1, "parent": ""},
             {"id": "pay", "name": "salary", "type": 0, "parent": ""}],
    "tx": [{"id": k, "date": "2026-12-0%d" % (i + 1), "t": i, "type": 1, "acc": "card", "cat": "food", "amt": 1000 * (i + 1), "byn": 1000 * (i + 1), "note": k}
           for i, k in enumerate(["a", "b", "c", "d"])],
}


def until(what, f, limit=12):
    end = time.time() + limit
    while time.time() < end:
        if f(): return
        time.sleep(0.15)
    raise AssertionError(what)


def started(g):
    """The page is up; asked from outside, the server's Content-Security-Policy allows no eval in the page."""
    until("the page starts", lambda: g.locator("#tabs button").count() > 5)
    g.wait_for_timeout(300)


def database():
    d = json.loads(java("load"))
    return {**{k: json.loads(v) for k, v in d["meta"].items()}, "tx": {x["id"]: x for x in d["tx"]}, "accounts": d["accounts"], "cats": d["cats"]}


def put(g, id, **k):
    g.evaluate("([id, k]) => { Object.assign(db.tx.find(x => x.id === id), k); save() }", [id, k])


def note(g, id):
    return g.evaluate("id => db.tx.find(x => x.id === id)?.note", id)


def same(*pages):
    """Everyone holds what the database holds."""
    def ok():
        want = {k: json.dumps(v, sort_keys=True) for k, v in database()["tx"].items()}
        return all({k: json.dumps(v, sort_keys=True) for k, v in g.evaluate("Object.fromEntries(db.tx.map(x => [x.id, x]))").items()} == want for g in pages)
    try:
        until("the same data everywhere", ok)
    except AssertionError:
        print(java("load"), *[g.evaluate("[db.tx, db.conflicts, occupied(), revision, saveState, $('sheet').innerText]") for g in pages], sep="\n")
        raise


try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        errors = []
        # the stand-in for window.Store asks the JVM over HTTP, which the page's own policy forbids
        phone = b.new_page(viewport={"width": 390, "height": 850}, bypass_csp=True)
        phone.on("pageerror", lambda e: errors.append("phone: " + str(e)))
        phone.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + PHONE)
        phone.goto((APP / "assets/index.html").as_uri()); phone.wait_for_timeout(500)
        assert sorted(database()["tx"]) == ["a", "b", "c", "d"], "the phone wrote its data to the real database"
        ctx = b.new_context(viewport={"width": 1440, "height": 900})

        def tab():
            g = ctx.new_page()
            g.on("pageerror", lambda e: errors.append("pc: " + str(e)))
            g.goto(f"http://{host}/")
            if g.locator("input[name=code]").count():
                g.fill("input[name=code]", code); g.click("button")
            started(g)
            return g
        pc = tab()

        # ---- the phone stays usable: no screen over it, a mark in the title bar
        phone.evaluate("pcResume()")
        assert phone.evaluate("$('lock').hidden") and phone.is_visible(".pc-mark")
        phone.click(".pc-mark"); assert code in phone.inner_text("#sheet"); phone.evaluate("closeSheet()")

        # ---- each sees what the other adds, without reloading; the screen shows it too
        phone.evaluate("window.__here = 1"); pc.evaluate("window.__here = 1")
        pc.evaluate("pcGo('records');setPcPeriod('all');draw()")
        phone.evaluate("saveEntry(entryDefaults({type:1,amt:'12,50',cat:'food',note:'from the phone',date:'2026-12-10'}))")
        until("phone -> pc", lambda: pc.evaluate("db.tx.some(x => x.note === 'from the phone')"))
        until("on the pc's screen", lambda: "from the phone" in pc.inner_text("#view"))
        phone.evaluate("S.tab='records';S.sub='days';S.anchor='2026-12-10';draw()")
        pc.evaluate("saveEntry(entryDefaults({type:1,amt:'7',cat:'car',note:'from the pc',date:'2026-12-10'}))")
        until("pc -> phone", lambda: phone.evaluate("db.tx.some(x => x.note === 'from the pc')"))
        until("on the phone's screen", lambda: "from the pc" in phone.inner_text("#view"))
        same(phone, pc)

        # ---- a deletion taken back reaches the computer too, from either side
        for here, there in ((phone, pc), (pc, phone)):
            here.evaluate("askDelete(db.tx.find(x => x.id === 'd'), () => draw())"); here.click("#pop .main")
            until("the deletion reaches the other", lambda: not there.evaluate("db.tx.some(x => x.id === 'd')"))
            here.click("#toast button")
            until("and so does the way back", lambda: there.evaluate("db.tx.some(x => x.id === 'd' && x.note === 'd')"))
            same(phone, pc)

        # ---- different records at once; different fields of one record
        put(phone, "a", note="A phone"); put(pc, "b", note="B pc")
        same(phone, pc)
        assert note(phone, "b") == "B pc" and note(pc, "a") == "A phone"
        put(phone, "c", note="C phone"); put(pc, "c", cat="car")
        same(phone, pc)
        x = database()["tx"]["c"]; assert (x["note"], x["cat"]) == ("C phone", "car"), x
        assert not database().get("conflicts")

        # ---- the same field differently: both versions are kept until the user chooses
        put(phone, "a", note="one"); put(pc, "a", note="two")
        until("a clash is noted", lambda: database().get("conflicts"))
        same(phone, pc)
        c = database()["conflicts"]
        assert len(c) == 1 and {c[0]["mine"]["note"], database()["tx"]["a"]["note"]} == {"one", "two"}, c
        loser = pc if pc.locator("#sheet .clash >> visible=true").count() else phone
        until("the choice is shown", lambda: loser.locator("#sheet .clash >> visible=true").count() == 1)
        lost = c[0]["mine"]["note"]
        assert "Комментарий" in loser.inner_text("#sheet") and lost in loser.inner_text("#sheet")
        loser.click("#sheet .clash .main")
        until("the chosen version is saved", lambda: database()["tx"]["a"]["note"] == lost and not database()["conflicts"])
        same(phone, pc)

        # ---- one deletes while the other changes: nothing disappears silently, both orders
        phone.evaluate("db.tx = db.tx.filter(x => x.id !== 'd'); save()"); put(pc, "d", note="still needed")
        until("delete against edit", lambda: database().get("conflicts"))
        c = database()["conflicts"][0]; kept = database()["tx"].get("d")
        assert (c["mine"] and c["mine"]["note"] == "still needed" and kept is None) or (c["mine"] is None and kept["note"] == "still needed"), (c, kept)
        until("both know", lambda: all(len(g.evaluate("db.conflicts||[]")) == 1 for g in (phone, pc)))
        who = pc if pc.locator("#sheet .clash >> visible=true").count() else phone
        who.evaluate("resolveConflict(db.conflicts[0].id, db.conflicts[0].mine ? 'mine' : 'theirs'); closeSheet(); draw()")
        until("the record is back", lambda: (database()["tx"].get("d") or {}).get("note") == "still needed")
        same(phone, pc)

        # ---- accounts, categories, budgets, a new record together
        phone.evaluate("A.card.name='Visa'; save()"); pc.evaluate("A.card.excluded=true; A.cash.name='Wallet'; save()")
        until("account properties combine", lambda: [(a["name"], a.get("excluded", False)) for a in database()["accounts"]] == [("Visa", True), ("Wallet", False)])
        phone.evaluate("C.food.name='meals'; save()")
        pc.evaluate("saveEntry(entryDefaults({type:1,amt:'3',cat:'food',note:'in a renamed category'})); (db.budgets['2026-12'] ??= {}).food = 5000; save()")
        until("a category and a record", lambda: database()["cats"][0]["name"] == "meals" and any(x["note"] == "in a renamed category" for x in database()["tx"].values()))
        phone.evaluate("syncNow(); (db.budgets['2026-12'] ??= {}).car = 7000; save()")
        until("budgets", lambda: database()["budgets"].get("2026-12") == {"food": 5000, "car": 7000})
        until("phone account", lambda: phone.evaluate("A.cash.name") == "Wallet")
        phone.evaluate("(db.budgets['2026-12']).food = 1; save()"); pc.evaluate("(db.budgets['2026-12']).food = 2; save()")
        until("a budget changed twice", lambda: len(database().get("conflicts") or []) == 1)
        c = database()["conflicts"][0]; assert c["kind"] == "budgets" and c["path"] == ["2026-12", "food"], c
        until("both know", lambda: all(len(g.evaluate("db.conflicts||[]")) == 1 for g in (phone, pc)))
        pc.evaluate("resolveConflict(db.conflicts[0].id,'mine'); closeSheet(); draw()"); phone.evaluate("closeSheet()")
        until("resolved", lambda: database()["budgets"]["2026-12"]["food"] == c["mine"] and not database()["conflicts"])
        until("resolved on the phone", lambda: not phone.evaluate("(db.conflicts||[]).length"))

        # ---- an open form keeps what is typed while changes arrive, and notices that its record changed
        phone.evaluate("openEntry(db.tx.find(x => x.id === 'b'))"); phone.fill("main input[placeholder='Комментарий']", "typed on the phone")
        put(pc, "b", cat="car")
        until("arrived", lambda: phone.evaluate("db.tx.find(x => x.id === 'b').cat") == "car")
        phone.wait_for_timeout(2500)
        assert phone.input_value("main input[placeholder='Комментарий']") == "typed on the phone" and phone.evaluate("S.tab") == "add"
        phone.click("main .actions .main")
        until("both changes", lambda: [database()["tx"]["b"][k] for k in ("note", "cat")] == ["typed on the phone", "car"])
        same(phone, pc)
        phone.evaluate("openEntry(db.tx.find(x => x.id === 'b'))"); phone.fill("main input[placeholder='Комментарий']", "again")
        put(pc, "b", note="meanwhile on the pc")
        until("arrived", lambda: note(phone, "b") == "meanwhile on the pc")
        phone.click("main .actions .main")
        until("asked", lambda: phone.locator("#sheet .clash >> visible=true").count() == 1)
        assert database()["tx"]["b"]["note"] == "meanwhile on the pc"
        phone.click("#sheet .clash .sec:has-text('Сохранить обе')")
        until("both kept", lambda: sorted(x["note"] for x in database()["tx"].values() if x["note"] in ("again", "meanwhile on the pc")) == ["again", "meanwhile on the pc"])
        same(phone, pc)

        # ---- a window open on the phone is not changed under the user; its save still merges
        phone.evaluate("S.tab='home';draw();sheet('x', el('input', {value:'draft'}))")
        put(pc, "c", note="while a window is open"); phone.wait_for_timeout(3000)
        assert note(phone, "c") != "while a window is open" and phone.input_value("#sheet input") == "draft"
        put(phone, "d", note="saved from the window")
        assert note(phone, "c") == "while a window is open", "saving takes over what is new"
        phone.evaluate("closeSheet()"); same(phone, pc)

        # ---- the same recurring payment confirmed on both: one record
        phone.evaluate("addRule({name:'Rent',type:1,amount:5000,acc:'card',cat:'food',repeat:{unit:'month',every:1,start:'2026-12-05'},remind:[]});save()")
        until("rule", lambda: pc.evaluate("rules().length") == 1)
        n = len(database()["tx"])
        pay = "(() => { const o = occurrences('2026-12-05','2026-12-05')[0]; return confirm(o, {...expected(o)}, persist).error })()"
        assert [g.evaluate(pay) for g in (phone, pc)] == ["", ""]
        same(phone, pc); time.sleep(2.5)
        assert len(database()["tx"]) == n + 1 and not database().get("conflicts"), database().get("conflicts")

        # ---- two tabs in the browser: both may write, a stale write from outside is refused
        two = tab()
        put(two, "a", note="second tab")
        until("tab -> tab", lambda: note(pc, "a") == "second tab")
        put(pc, "a", note="first tab again"); until("back", lambda: note(two, "a") == "first tab again")
        rev = int(java("rev"))
        a = json.loads(java("write " + json.dumps({"tx": [], "del": ["a"], "meta": {}, "delMeta": [], "base": rev - 1})))
        assert a == {"ok": False, "rev": rev} and "a" in database()["tx"]
        assert json.loads(java('write {"tx":[],"del":["a"],"meta":{},"delMeta":[]}'))["ok"] is False, "a write without a base"
        two.close()

        # ---- the connection breaks: work goes on, nothing is lost, everything arrives later
        java("stop")
        pc.evaluate("saveEntry(entryDefaults({type:1,amt:'99',cat:'food',note:'typed offline'}))"); put(pc, "b", note="edited offline")
        until("the page says so", lambda: pc.evaluate("saveState") == "offline")
        assert pc.is_visible("#pc-link") and pc.evaluate("sessionStorage.getItem('talers-unsent')")
        put(phone, "b", cat="food"); put(phone, "d", note="phone while the pc was away")
        assert not any(x["note"] == "typed offline" for x in database()["tx"].values())
        code = java("start " + port).split()[1]
        until("asks for the new code", lambda: pc.evaluate("saveState") == "login", 25)
        pc.fill("#pc-link input", "000000"); pc.click("#pc-link button.main"); pc.wait_for_timeout(300)
        assert pc.evaluate("saveState") == "login" and pc.evaluate("window.__here") == 1
        pc.fill("#pc-link input", code); pc.click("#pc-link button.main")
        until("sent after the code", lambda: any(x["note"] == "typed offline" for x in database()["tx"].values()))
        same(phone, pc)
        t = database()["tx"]; assert (t["b"]["note"], t["b"]["cat"], t["d"]["note"]) == ("edited offline", "food", "phone while the pc was away")
        until("saved", lambda: pc.evaluate("saveState") == "saved" and not pc.evaluate("sessionStorage.getItem('talers-unsent')"))

        # ---- the answer is lost after the write was done: sent again without a second record or a false clash
        java("lose"); n = len(database()["tx"])
        pc.evaluate("saveEntry(entryDefaults({type:1,amt:'5',cat:'food',note:'lost answer'}))")
        until("written though unanswered", lambda: any(x["note"] == "lost answer" for x in database()["tx"].values()))
        until("noticed", lambda: pc.evaluate("saveState") in ("offline", "error"))
        pc.evaluate("(() => { db.tx.find(x => x.note === 'lost answer').note = 'lost answer, then edited'; save() })()")
        code = java("start " + port).split()[1]
        until("asks", lambda: pc.evaluate("saveState") == "login", 25)
        # a reload in the same tab: what was not sent comes back
        pc.reload(); pc.fill("input[name=code]", code); pc.click("button")
        started(pc)
        until("the edit arrives", lambda: any(x["note"] == "lost answer, then edited" for x in database()["tx"].values()))
        same(phone, pc)
        assert len(database()["tx"]) == n + 1 and not database().get("conflicts"), database().get("conflicts")

        # ---- the same, the code typed in the page itself: the open page knows what it had sent
        java("lose"); n = len(database()["tx"])
        pc.evaluate("saveEntry(entryDefaults({type:1,amt:'6',cat:'food',note:'no answer'}))")
        until("written though unanswered too", lambda: any(x["note"] == "no answer" for x in database()["tx"].values()))
        until("noticed again", lambda: pc.evaluate("saveState") in ("offline", "error"))
        pc.evaluate("(() => { db.tx.find(x => x.note === 'no answer').note = 'no answer, then edited'; save() })()")
        code = java("start " + port).split()[1]
        until("asks in the page", lambda: pc.locator("#pc-link input").count() == 1, 25)
        pc.fill("#pc-link input", code); pc.press("#pc-link input", "Enter")
        until("the second edit arrives", lambda: any(x["note"] == "no answer, then edited" for x in database()["tx"].values()))
        same(phone, pc)
        assert len(database()["tx"]) == n + 1 and not database().get("conflicts"), database().get("conflicts")

        # ---- a failed save on the phone changes nothing in the database and is told
        phone.evaluate("window.__failWrite = true"); before = java("rev")
        put(phone, "a", note="not saved"); assert java("rev") == before and "Не удалось сохранить" in phone.inner_text("#pop")
        phone.evaluate("closePop(); window.__failWrite = false; syncNow()")
        until("saved at the next chance", lambda: database()["tx"]["a"]["note"] == "not saved")

        # ---- the end of the connection: no reload, a form stays
        phone.evaluate("openEntry(null)"); phone.fill("main input[placeholder='Комментарий']", "half typed")
        put(pc, "c", note="last change"); until("in", lambda: database()["tx"]["c"]["note"] == "last change")
        phone.evaluate("window.__pcOff = true; pcEnded()")
        assert note(phone, "c") == "last change" and phone.input_value("main input[placeholder='Комментарий']") == "half typed"
        assert phone.locator(".pc-mark").count() == 0 and phone.evaluate("window.__here") == 1

        # ---- an old installation: the same file without the service tables' rows; a reset is not taken for deletions
        java("reset"); pc.wait_for_timeout(3000)
        assert pc.evaluate("db.accounts.length") == 2, "an emptied database is not shown until the phone has started anew"
        assert errors == [], errors
    print("phone and computer together: ok")
finally:
    server.kill()
