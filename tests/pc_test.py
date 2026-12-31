# The computer connection end to end: the real WebServer and FinanceDb, a real browser.
import time, json, subprocess, tempfile, http.client, os, sys, socket, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

APP = Path(__file__).resolve().parent.parent
JVM = APP / "tests/jvm"
CP = "/usr/share/java/com.android.json.jar:/usr/share/java/sqlite-jdbc.jar:/usr/share/java/slf4j-api.jar"
OUT = Path(tempfile.mkdtemp())
subprocess.run(["javac", "-encoding", "utf-8", "-cp", CP, "-d", str(OUT), "android/content/Context.java", "android/database/Cursor.java", "android/database/DatabaseErrorHandler.java",
                "android/database/sqlite/SQLiteDatabase.java", "by/finance/app/DbAccess.java", "by/finance/app/PcAccess.java",
                "../../src/by/finance/app/FinanceDb.java", "../../src/by/finance/app/WebServer.java", "PcHarness.java"],
               cwd=JVM, check=True, capture_output=True)
server = subprocess.Popen(["java", "-Dfile.encoding=UTF-8", "-cp", f"{OUT}:{CP}", "PcHarness", str(OUT / "db"), str(APP / "assets")],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
host, code = server.stdout.readline().split()

def java(line):
    server.stdin.write(line + "\n"); server.stdin.flush()
    # "STOPPED" is said again for every wrong code after the fifth
    while (r := server.stdout.readline().strip()) == "STOPPED":
        pass
    return r

def req(method, path, body=None, headers={}):
    c = http.client.HTTPConnection(host, timeout=10)
    c.request(method, path, body, headers)
    r = c.getresponse()
    return r.status, r.read(), dict(r.getheaders())

try:
    status, page, headers = req("GET", "/")
    assert "Введите код" in page.decode() and "script-src 'self'" in headers["Content-Security-Policy"]
    # the page of the code speaks the app's language
    assert '<html lang="ru">' in page.decode() and java("lang be") == "ok"
    assert '<html lang="be">' in req("GET", "/")[1].decode() and java("lang ru") == "ok"
    assert req("GET", "/pc/login.js")[0] == 200 and req("GET", "/pc/pc.css")[0] == 401
    assert req("GET", "/js/app.js")[0] == 401
    assert req("POST", "/api", '{"m":"dbLoad","a":[]}', {"X-Talers": "1"})[0] == 401
    assert req("GET", "/", headers={"Host": "evil.example"})[0] == 403
    assert req("POST", "/login", "code=" + code, {"Origin": "http://evil.example"})[0] == 403
    with sync_playwright() as p:
        g = p.chromium.launch().new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        errors = []
        g.on("pageerror", lambda e: errors.append(str(e)))
        # the Content-Security-Policy must not block anything the app does
        g.on("console", lambda m: "Content Security Policy" in m.text and errors.append(m.text))
        g.goto(f"http://{host}/wrong")
        g.goto(f"http://{host}/?wrong"); assert g.locator("#bad").is_visible(), "login page script blocked"
        java("lang en"); g.goto(f"http://{host}/")
        assert g.inner_text("button") == "Log in" and "code from the phone" in g.inner_text("p:not([id])"); java("lang ru")
        g.goto(f"http://{host}/")
        g.fill("input[name=code]", code); g.click("button"); g.wait_for_timeout(1500)
        assert g.evaluate("[window.PC,S.tab,$('tabs').querySelectorAll('button').length]") == [True, "board", 17], errors
        # a code lets in once: the phone has another one now and was told about the login
        assert java("code") != code and java("events") == "1 false"
        assert req("POST", "/login", "code=" + code)[2]["Location"] == "/?wrong", "the same code let a second one in"
        jar = g.context.cookies()[0]
        cookie = "talers=" + jar["value"]
        assert jar["httpOnly"] and jar["sameSite"] == "Strict" and 0 < jar["expires"] - time.time() <= 12 * 3600 + 60
        assert req("GET", "/../AndroidManifest.xml", headers={"Cookie": cookie})[0] == 404
        assert req("GET", "/js/..%2f..%2fx.js", headers={"Cookie": cookie})[0] == 404
        assert req("POST", "/api", '{"m":"dbLoad","a":[]}', {"Cookie": cookie})[0] == 403          # no X-Talers
        for m in ("dbReset", "forget", "lockRemove", "setApiKey", "driveList"):
            assert req("POST", "/api", json.dumps({"m": m, "a": []}), {"Cookie": cookie, "X-Talers": "1"})[0] == 404, m
        # a write that does not say what data it was made on changes nothing (tests/sync_test.py has the rest)
        r = req("POST", "/api", json.dumps({"m": "dbWrite", "a": ['{"tx":[],"del":["x"],"meta":{},"delMeta":[]}']}), {"Cookie": cookie, "X-Talers": "1"})
        assert r[0] == 200 and json.loads(json.loads(r[1])["r"])["ok"] is False, r
        data = os.environ.get("PC_DATA")
        if data:
            d = json.loads(Path(data).read_text())
        else:
            # test_app.py runs its tests on import: take only its data generator
            ns = {"__file__": str(APP / "tests/test_app.py")}
            exec((APP / "tests/test_app.py").read_text().split("with sync_playwright()")[0], ns)
            d = ns["synthetic"](300)
            # a parent with two subcategories, so choosing one of them does not stand for the parent
            kid = next(c for c in d["cats"] if c.get("parent"))
            d["cats"].append(dict(kid, id="kid2", name="Сок"))
        g.evaluate("d=>{db=d;db.budgets??={};db.favs??=['donut','flow','balance'];db.custom??=[];db.cur??={};index();ensureCurrencies();save()}", d)
        g.reload(); g.wait_for_timeout(1500)
        assert g.evaluate("db.tx.length") == len(d["tx"]) and g.locator(".board canvas").count() == 7, errors
        def choose(box, v):
            b = g.locator(box); b.locator("> button").click(); b.locator(f".dd-list [data-v='{v}']").click()
        def shot(name):
            g.wait_for_timeout(700); g.screenshot(path=f"/tmp/{name}.png")
        # an own chart with a filter, a hidden ready one, a saved filter: all survive a reload
        g.click("#pc-do"); g.fill("#sheet .pc-form input >> nth=0", "Мой график"); choose("#sheet .pc-form .dd.one >> nth=2", "month")
        shot("pc_editor"); g.click("#sheet .pc-editor .main")
        g.locator(".pc-widget", has_text="Дни недели").locator(".tool[title=Скрыть]").click()
        choose(".pc-filters .dd.one >> nth=0", "1"); g.fill(".pc-filters .pc-name", "Расходы"); g.click("text=Сохранить фильтр")
        g.locator(".pc-widget").first.locator(".tool[title=Ширина]").click()
        g.reload(); g.wait_for_timeout(1500)
        assert g.evaluate("[pcs().widgets[0].name,pcs().filters[0].name,pcLayout()[0].w,pcLayout().filter(x=>x.off).length]") == ["Мой график", "Расходы", 2, 1], errors
        assert g.locator(".board canvas").count() == 7 and g.locator(".pc-widget h2", has_text="Мой график").count() == 1, errors
        g.locator(".pc-filters .apply").click(); assert g.evaluate("pcF.type") == "1"
        g.evaluate("Object.assign(pcF,pcBlank())")
        g.evaluate("pcGo('records')"); assert g.locator(".pc-records tbody tr").count() > 0
        g.locator(".pc-records th button").last.click(); shot("pc_table")
        n = g.locator(".pc-records tbody tr").count(); g.fill(".pc-q", "zzzzzz"); g.locator(".pc-q").press("Tab")
        assert g.locator(".pc-records tbody tr").count() == 0 and n > 0; g.evaluate("Object.assign(pcR,pcBlank())")
        assert g.locator("select").count() == 0
        # categories open as a tree; a parent stands for its subcategories
        g.evaluate("Object.assign(pcR,pcBlank());pcPeriod='all';draw()")
        g.evaluate("window.scrollTo(0,0)"); g.locator(".pc-filters .cats-dd > button").click()
        g.locator(".cats-dd .twist:not([disabled])").first.click(); shot("pc_tree")
        parent = g.locator(".cats-dd .tree-row:has(.twist:not([disabled])) input").first.get_attribute("value")
        kid = g.locator(".cats-dd .tree-row.kid input").first
        kid_id = kid.get_attribute("value"); kid.click()
        assert g.evaluate("pcR.cats") == [kid_id] and g.locator(".cats-dd .tree-row.kid").count() > 0, errors
        g.locator(f".cats-dd input[value='{parent}']").click()
        assert g.evaluate("pcR.cats") == [parent]
        g.locator(f".cats-dd .tree-row.kid input[value='{kid_id}']").click()
        assert kid_id not in g.evaluate("pcR.cats") and parent not in g.evaluate("pcR.cats")
        g.keyboard.press("Escape"); assert g.locator(".dd.open").count() == 0
        g.evaluate("Object.assign(pcR,pcBlank());pcPeriod='month';draw()")
        g.evaluate("goNav('cal');S.sub='months';draw()"); assert g.locator(".cal.year > div").count() == 12
        g.locator(".cal.year > div").nth(0).click(); assert g.evaluate("S.month").endswith("-01"); shot("pc_months")
        g.evaluate("window.scrollTo(0,0)")
        g.evaluate("setStyle('pirate')"); shot('pc_pirate'); g.evaluate("setStyle('classic')")
        for tab, pic in (("accounts", "pc_accounts"), ("budget", "pc_budget"), ("stats", "pc_stats"), ("marks", "pc_marks")):
            g.evaluate(f"pcGo({tab!r})"); shot(pic); assert not errors, (tab, errors)
        # the computer's look leaves the phone's alone
        phone = g.evaluate("JSON.stringify([db.dark,db.black,db.ui])")
        g.evaluate("pcGo('settings')"); choose(".pc-own .dd >> nth=0", "light"); g.wait_for_timeout(200)
        assert g.evaluate("document.body.classList.contains('dark')") is False and g.evaluate("JSON.stringify([db.dark,db.black,db.ui])") == phone
        assert g.locator("main", has_text="Нижнее меню").count() == 0; shot("pc_settings")
        choose(".pc-own .dd >> nth=0", "dark")
        g.click("nav .plus"); shot("pc_add"); g.keyboard.press("Escape")
        g.evaluate("pcGo('home')"); shot("pc_home")
        g.evaluate("pcGo('board')"); shot("pc_board")
        for tab in ("home", "records", "cal", "stats", "budget", "accounts", "search", "marks", "settings", "payments"):
            g.evaluate(f"pcGo({tab!r})")
            g.wait_for_timeout(150)
            assert not errors, (tab, errors)
        assert g.locator("main", has_text="Удалить записи, настройки или всё").count() == 0 and g.locator("main", has_text="Подключить компьютер").count() == 0
        g.evaluate("goNav('cal')"); g.wait_for_timeout(300); g.screenshot(path="/tmp/pc_cal.png")
        # a record typed with the keyboard survives a reload
        before = g.evaluate("db.tx.length")
        g.evaluate("closePanel()"); g.keyboard.press("n"); g.wait_for_timeout(100); g.keyboard.type("12.5*2")
        g.keyboard.press("Tab"); g.keyboard.press("Tab"); g.keyboard.type(g.evaluate("catName(db.cats.find(c=>c.type==EXP&&!hasKids(c.id)&&!c.gone))")); g.keyboard.press("Enter"); g.keyboard.press("Enter")
        g.wait_for_timeout(300); g.reload(); g.wait_for_timeout(1200)
        assert g.evaluate("[db.tx.length,db.tx.filter(x=>x.amt==2500&&x.date==today).length]") == [before + 1, 1], errors
        # savings goals and loans open from the side menu and work on the computer too
        g.evaluate("saveGoal({name:'Цель',target:50000,cur:'BYN'});saveLoan({name:'Кредит',cur:'BYN',principal:1000000,rateBp:1000,kind:'annuity',start:'2026-01-01',first:'2026-02-01',term:24,day:1,fee:0,initialFee:0,acc:'',cat:''});save()")
        for k in ("goals", "loans"):
            g.locator(f"#tabs button[title='{ {'goals': 'Цели', 'loans': 'Кредиты'}[k] }']").click(); g.wait_for_timeout(300)
            g.locator("main tr.go").first.click(); g.wait_for_timeout(300)
        assert g.locator("main .plan-table").count() >= 1 and not errors, errors
        with g.expect_download() as dl:
            g.evaluate("exportFile('a.json','{}')")
        assert dl.value.suggested_filename == "a.json" and not errors
    # ---- while somebody is logged in, strangers cannot take the connection away
    ask = '{"m":"dbRev","a":[]}'
    mine = {"Cookie": cookie, "X-Talers": "1"}
    assert java("slow 1500") == "ok"
    # a form of another site: the browser names no origin, and it has no value from our page
    for i in range(7):
        assert req("POST", "/login", "code=x", {"Origin": "null"})[0] == 403
        assert req("POST", "/login", "code=x&once=" + "0" * 32, {"Origin": "null"})[0] == 403
    for i in range(4):      # the fifth: the same code tried again above
        assert req("POST", "/login", "code=x")[2]["Location"] == "/?wrong"
    assert req("POST", "/api", ask, mine)[0] == 200, "wrong codes ended the session"
    # further logins wait, the right code too; the session goes on
    now = java("code")
    assert req("POST", "/login", "code=" + now)[2]["Location"] == "/?wait"
    time.sleep(1.7)
    assert req("POST", "/login", "code=" + now)[2]["Location"] == "/"
    assert java("events") == "2 false"

    # ---- nobody logged in: five wrong codes end the server, as before
    host, code = java("start 0").split()
    for i in range(5):
        req("POST", "/login", "code=x")
    assert server.stdout.readline().strip() == "STOPPED"
    assert req("POST", "/login", "code=" + code)[2]["Location"] == "/?wrong"
    assert java("stop") == "ok"

    # ---- slow senders, endless headers, open connections after the end
    host, code = java("start 0").split()
    address = (host.split(":")[0], int(host.split(":")[1]))

    def slow(source, n):
        all = [socket.create_connection(address, timeout=10, source_address=(source, 0)) for _ in range(n)]
        for c in all:
            c.sendall(b"GET / HTTP/1.1\r\n")
        return all

    def trickle(all):
        for c in all:
            try: c.sendall(b"a: b\r\n")
            except OSError: pass

    def dropped(c):
        c.settimeout(.05)
        try: return c.recv(1) == b""
        except socket.timeout: return False
        except OSError: return True

    def answers(limit):
        start = time.time()
        while time.time() - start < limit:
            try:
                c = http.client.HTTPConnection(host, timeout=1); c.request("GET", "/")
                if c.getresponse().status == 200: return True
            except (OSError, http.client.HTTPException):
                time.sleep(.3)
        return False

    for source in ("127.0.0.2", address[0]):
        held = slow(source, 16)
        stop_at = time.time() + 8
        def keep():
            while time.time() < stop_at:
                trickle(held); time.sleep(.5)
        t = threading.Thread(target=keep, daemon=True); t.start()
        # from another address at once, from the same one as soon as the deadline has passed
        assert answers(2 if source != address[0] else 8), source + ": slow connections hold up the page"
        t.join()
        assert all(dropped(c) for c in held), "a request may take for ever"

    # every header line counts, a repeated one too
    c = socket.create_connection(address, timeout=3)
    try:
        c.sendall(b"GET / HTTP/1.1\r\nHost: " + host.encode() + b"\r\n" + b"a: b\r\n" * 100 + b"\r\n")
        reply = c.recv(100)
    except OSError:
        reply = b""
    assert reply == b"", reply

    held = slow(address[0], 3)
    time.sleep(.3)
    assert java("stop") == "ok"
    time.sleep(.5)
    assert all(dropped(c) for c in held), "connections stay open after the end"

    # ---- a session ends: by logging out, and by itself when nothing is done on the computer
    def connect(g):
        host, code = java("start 0").split()
        g.goto(f"http://{host}/"); g.fill("input[name=code]", code); g.click("button")
        g.wait_for_timeout(1500)
        return host, {"Cookie": "talers=" + g.context.cookies()[0]["value"], "X-Talers": "1"}

    def closed(host):
        try:
            http.client.HTTPConnection(host, timeout=2).request("GET", "/")
            return False
        except OSError:
            return True
    with sync_playwright() as p:
        g = p.chromium.launch().new_page(viewport={"width": 1440, "height": 900})
        errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
        host, headers = connect(g)
        assert req("POST", "/logout", "", {"Cookie": headers["Cookie"]})[0] == 403          # no X-Talers
        assert req("POST", "/logout", "", {"X-Talers": "1"})[0] == 401                      # not logged in
        g.click("#tabs .leave"); g.wait_for_selector("#pc-left")
        assert g.evaluate("[!!window.S, document.querySelectorAll('#tabs').length]") == [False, 0] and not errors, errors
        assert closed(host) and java("events").endswith("true")

        # the open page asks for changes all the time: that alone must not keep the session
        host, headers = connect(g)
        java("idle 4000")      # the open page asks every two seconds
        for _ in range(14):     # somebody is working: longer than the limit, and still connected
            g.mouse.move(10 + _, 10); g.wait_for_timeout(500)
        assert not closed(host)
        g.wait_for_timeout(7000)
        assert closed(host), "an untouched open page kept the session"
        # a request that says nothing about its user does not prolong a session either
        host, headers = connect(g); g.goto("about:blank"); java("idle 1500")
        for _ in range(8):
            try: req("POST", "/api", ask, headers)
            except OSError: break
            time.sleep(.4)
        assert closed(host)
    print("computer connection: ok")
finally:
    server.kill()
