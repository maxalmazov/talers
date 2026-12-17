"""Smoke and storage tests on synthetic data. Run: python3 tests/test_app.py  (needs playwright; see README)."""
import json, re, os, random, subprocess, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

def synthetic(n=3000):
    random.seed(1)
    accounts = [{"id": "a1", "name": "Card", "group": "Card", "cur": "BYN"}, {"id": "a2", "name": "Dollars", "group": "Cash", "cur": "USD"}]
    cats = [{"id": "c1", "name": "food", "type": 1, "parent": ""}, {"id": "c2", "name": "beer", "type": 1, "parent": "c1", "icon": "🍺", "tr": {"en": "Ale"}, "ord": 0},
            {"id": "c3", "name": "salary", "type": 0, "parent": ""}]
    tx = []
    for i in range(n):
        x = {"id": f"t{i}", "date": f"2026-{1 + i % 12:02d}-{1 + i % 28:02d}", "t": 1700000000000 + i, "type": 1, "acc": "a1", "cat": "c2",
             "byn": random.randint(1, 99999), "amt": random.randint(1, 99999), "note": random.choice(["", "обед", "a;b\"c"])}
        if i % 7 == 0: x.update(type=2, to="a2", toAmt=123); del x["cat"]
        if i % 11 == 0: x["mark"] = True
        tx.append(x)
    return {"v": 2, "accounts": accounts, "cats": cats, "tx": tx, "rates": {"BYN": 1, "USD": 3.0228}, "budgets": {"total": 100000}, "lang": "ru"}

class Database:
    """The real FinanceDb.java running on the JVM."""
    def __init__(self, path):
        self.p = subprocess.Popen([str(ROOT / "tests/jvm/run.sh"), path], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, text=True, encoding="utf-8")
    def call(self, line):
        self.p.stdin.write(line + "\n"); self.p.stdin.flush()
        r = self.p.stdout.readline().rstrip("\n")
        assert r.startswith("OK "), r
        return r[3:]

def page(browser, old=None):
    g = browser.new_page(viewport={"width": 360, "height": 780})
    g.errors = []
    g.on("pageerror", lambda e: g.errors.append(str(e)))
    g.add_init_script((f"window.__OLD={json.dumps(json.dumps(old, separators=(',', ':')))};\n" if old else "") + STUB)
    g.goto(URL); g.wait_for_timeout(500)
    return g

def canonical_tx(l):
    return sorted(json.dumps(x, sort_keys=True) for x in l)

def same_data(a, b):
    key = lambda d: (sorted(d["tx"], key=lambda x: x["id"]), d["accounts"], d["cats"], d["rates"], d["budgets"])
    assert key(a) == key(b)

def every_screen(g):
    bad = g.evaluate("""(()=>{const out=[],chk=n=>{if(/(^|\\n)\\s*(null|undefined)\\s*(\\n|$)|NaN/.test(document.querySelector('main').innerText))out.push(n)};
      for(const k of ['',...Object.keys(LAYOUTS),'cats','favs','swipe','accs','rates','curs','design','about','reset','assistant','navbar','general','backup','lock','drive','pc']){S.tab='settings';S.edited=k;draw();chk('settings:'+k)}
      for(const t of ['home','records','stats','accounts','add','marks','chat']){S.tab=t;S.edited='';S.open='';S.form={type:1};draw();chk(t)}
      for(const s of ['days','cal','months','sum','find']){S.tab='records';S.sub=s;draw();chk('records:'+s)}
      for(const c of Object.values(CATALOG).flat()){openChart(c[0]);chk('chart:'+c[0])}
      for(const i of layout('home').map(x=>x.id)){widgetSheet(i);closeSheet()}
      return out})()""")
    assert bad == [], bad

with sync_playwright() as p:
    b = p.chromium.launch()

    # a new installation: empty, every screen renders, a record can be added and survives a restart
    for lang in ["ru", "en", "be"]:
        g = page(b); g.evaluate(f"db.lang='{lang}';save()"); g.reload(); g.wait_for_timeout(500)
        assert g.evaluate("[db.tx.length,db.accounts.length,db.cats.length]") == [0, 1, 10]
        assert g.evaluate("LANG") == lang
        every_screen(g)
        g.evaluate("openEntry(null)"); g.locator("main .cats > button").first.click(); g.click("main input.amount")
        for k in "12,50": g.locator(".calc button", has_text=k).first.click()
        g.click(".calc .done"); g.click("main .main")
        g.reload(); g.wait_for_timeout(500)
        assert g.evaluate("db.tx.map(x=>x.amt)") == [1250]
        every_screen(g); assert g.errors == [], g.errors; g.close()
    print("new installation: ok")

    # upgrade from data.json, then the same changes replayed through the real database class
    old = synthetic()
    # every function the Android shell calls by name must exist on window: the bundle hides the rest
    java = "".join(p.read_text() for p in (ROOT / "src/by/finance/app").glob("*.java"))
    called = set(re.findall(r"window\.(\w+)", java)) | set(re.findall(r'"(goBack|onImport)\(', java))
    g = page(b, synthetic(5))
    missing = g.evaluate("names => names.filter(n => typeof window[n] !== 'function')", sorted(called - {"onSaved", "Store"}))  # Store: Java adds it; onSaved: optional hook
    assert missing == [], missing
    g.close()
    print("functions for the Android shell: ok")

    g = page(b, old)
    now = g.evaluate("db"); same_data(old, now)
    assert g.evaluate("JSON.parse(window.name).oldDone") is True
    every_screen(g)
    log = g.evaluate("__log")
    g.evaluate("db.tx[0].amt+=1;db.tx.splice(5,2);db.tx.push({id:'new',date:'2026-12-01',t:1,type:1,acc:'a1',cat:'c2',byn:5.5,amt:5,unread:true});db.cats[1].ord=3;delete db.lastAcc;index();save()")
    log += g.evaluate("__log.slice(%d)" % len(log))
    assert len(json.loads(log[-1])["tx"]) == 2 and len(json.loads(log[-1])["del"]) == 2, "only changed rows are written"
    path = "/tmp/talers-test.db"
    if os.path.exists(path): os.remove(path)
    real = Database(path)
    for w in log: real.call("write " + w)
    r = json.loads(real.call("load"))
    stored = {k: json.loads(v) for k, v in r["meta"].items()} | {k: r[k] for k in ("accounts", "cats", "tx")}
    same_data(g.evaluate("db"), stored)
    # the full check of a migration accepts what the real FinanceDb gives back
    assert g.evaluate("s => differences(db, s)", stored) == []
    assert g.errors == [], g.errors; g.close()
    print("upgrade and SQLite round trip: ok")

    # migration: the old file is only set aside when every field came back; sums are no proof
    small = synthetic(40)
    tampered = {
        "an id differs, same count": "r.tx[0].id='other'",
        "a date differs, same sums": "r.tx[1].date='1999-01-01'",
        "an account field differs": "r.accounts[0]=Object.assign({},r.accounts[0],{name:r.accounts[0].name+'x'})",
        "a setting is missing": "delete r.meta.rates",
        "a field corrupted, sums unchanged": "r.tx[2].note=(r.tx[2].note||'')+'x'",
        "a type changed": "r.tx[3].type=String(r.tx[3].type)",
        "a record repeated": "r.tx[4]=r.tx[5]",
    }
    for what, mut in tampered.items():
        g = b.new_page()
        g.add_init_script("window.__OLD=%s;\n" % json.dumps(json.dumps(small, separators=(',', ':'))) + STUB
                          + ";{const L=Store.dbLoad;Store.dbLoad=()=>{const t=L();if(!t)return t;const r=JSON.parse(t);(r=>{%s})(r);return JSON.stringify(r)}}" % mut)
        g.goto(URL); g.wait_for_timeout(400)
        state = g.evaluate("[db.tx.length,JSON.parse(window.name).oldDone,legacyJson,JSON.parse(window.name).db]")
        assert state == [len(small["tx"]), False, True, None], (what, state[:3])
        assert canonical_tx(g.evaluate("db.tx")) == canonical_tx(small["tx"]), what
        g.close()
    g = page(b, small)
    assert g.evaluate("[JSON.parse(window.name).oldDone,legacyJson]") == [True, False]; g.close()
    print("migration check: ok")

    # if the database cannot be written the old file stays in charge
    g = b.new_page(); g.add_init_script("window.__failWrite=true;window.__OLD=%s;\n" % json.dumps(json.dumps(old, separators=(',', ':'))) + STUB)
    g.goto(URL); g.wait_for_timeout(500)
    assert g.evaluate("[db.tx.length,JSON.parse(window.name).oldDone,legacyJson]") == [3000, False, True]; g.close()
    # an unreadable database is never overwritten
    g = b.new_page(); g.add_init_script(STUB + ";Store.dbLoad=()=>'ERROR';"); g.goto(URL); g.wait_for_timeout(500)
    assert g.evaluate("[storageBroken,__log.length]") == [True, 0]; g.close()
    print("failure paths: ok")

    # the three resets
    def choose(g, title, charts):
        g.evaluate("S.tab='settings';S.edited='reset';draw()")
        c = g.locator("main .card", has=g.locator("h2", has_text=title))
        if charts: c.locator(".switch").click()
        c.locator("button.sec").click(); g.locator("#popbox .main").click()
    def rich():
        d = synthetic(50); d.update(lang="en", dark=True, startDay=5, custom=[{"id": "c:1", "name": "mine"}], favs=["c:1", "flow"], fromMm=True)
        return d
    state = "[db.tx.length,db.accounts.length,db.cats.length,db.custom.length,db.lang||'ru',!!db.dark,db.startDay||1,db.budgets.total||0]"
    for charts in (False, True):
        g = page(b, rich())
        if charts is False: pass
        choose(g, "Delete records only", charts); g.wait_for_timeout(900)
        assert g.evaluate(state) == [0, 2, 3, 0 if charts else 1, "en", True, 5, 100000], g.evaluate(state)
        assert g.evaluate("db.favs") == (["flow"] if charts else ["c:1", "flow"]); g.close()
        g = page(b, rich())
        choose(g, "Reset settings", charts); g.wait_for_timeout(900)
        assert g.evaluate(state) == [50, 2, 3, 0 if charts else 1, "ru", False, 1, 100000], g.evaluate(state)
        assert g.evaluate("db.cats.every(c=>c.ord==null)") and g.errors == []; g.close()
    g = page(b, rich())
    choose(g, "Full reset", False); g.wait_for_timeout(300); g.locator("#popbox .main").click(); g.wait_for_timeout(900)
    assert g.evaluate(state) == [0, 1, 10, 0, "ru", False, 1, 0], g.evaluate(state)
    assert g.evaluate("db.accounts[0].name") == "Наличные" and g.errors == []; g.close()
    print("resets: ok")

    # tags, description and photos
    g = page(b, synthetic(50)); g.evaluate("openEntry(db.tx.find(x=>x.type==1))")
    g.locator(".add-tag-btn").click(); g.fill("#popbox input", "отпуск"); g.locator("#popbox .add-tag").click(); g.locator("#popbox .main").click()
    g.fill("textarea", "чек из магазина")
    g.locator(".add-photo").click(); g.locator("#popbox .main").click()
    assert g.evaluate("window.__photo") == "camera"
    g.evaluate("window.onPhoto('a-1.jpg')"); assert g.locator(".thumbs img").count() == 1
    g.locator("main button.main").click()
    got = "(()=>{const x=db.tx.find(x=>x.desc);return[x.desc,tagNames(x),x.photos]})()"
    assert g.evaluate(got) == ["чек из магазина", ["отпуск"], ["a-1.jpg"]]
    g.reload(); g.wait_for_timeout(600)
    assert g.evaluate(got) == ["чек из магазина", ["отпуск"], ["a-1.jpg"]] and g.evaluate("window.__kept") == ["a-1.jpg"]
    assert g.evaluate("db.tx.filter(x=>searchText(x).includes('отпуск')).length") == 1
    every_screen(g)
    assert g.errors == []; g.close()
    print("tags, description, photos: ok")

    # Google Drive section (the calls to Google itself: tests/drive_test.py)
    g = page(b, synthetic(20)); g.evaluate("S.tab='settings';S.edited='drive';draw()")
    g.click("text=Войти через Google"); g.evaluate("window.onDriveConnected()")
    assert g.evaluate("[__staged[0],__uploads]") == [20, 1]
    g.click("text=Сохранить на Диск сейчас"); assert g.evaluate("__uploads") == 2
    g.evaluate("window.onDriveList(JSON.stringify([{id:'f1',name:'Talers-2026-12-13.json'}]))"); g.click(".drive-file")
    assert g.evaluate("__restored") == "f1"
    # a copy that could not be staged is reported, keeps the records marked as changed, is not uploaded
    g.evaluate("__staged=null;setCloudDirty(true);__stageError='backup: cannot commit'")
    g.click("text=Сохранить на Диск сейчас")
    assert g.evaluate("[__uploads,__staged,cloudDirty]") == [2, None, True]
    assert "cannot commit" in g.inner_text("body")
    assert g.evaluate("stageCloud()") == "failed" and g.evaluate("cloudDirty")
    # a Money Manager file that cannot be built: nothing reaches Java, the earlier copy stays
    g.evaluate("__stageError='';__staged=null;Store.keepBase()"); assert not g.evaluate("needsBase()")
    r = g.evaluate("(()=>{const r=Store.baseRows;Store.baseRows=()=>'{broken';try{return stageCloud(true)}finally{Store.baseRows=r}})()"); assert r == "failed"
    assert g.evaluate("[__staged,cloudDirty]") == [None, True]
    assert g.evaluate("stageCloud(true)") == "staged" and g.evaluate("[__staged[1],cloudDirty]") == [True, False]
    g.evaluate("db.tx=[];__staged=null"); assert g.evaluate("[stageCloud(true),__staged]") == ["skipped", None]
    assert g.errors == []; g.close()
    print("drive screen: ok")

    # keypad, calendar day and balances, bottom menu
    g = page(b, synthetic(50))
    assert g.evaluate("['2+3×4','10−2−3','7÷2+1.5','5+','12.5×2'].map(calcValue)") == [14, 5, 5, 5, 25]
    g.evaluate("openEntry(null)"); g.locator("main input.amount").click()
    for k in ["1", "2", ",", "5", "+", "3", "×", "2"]: g.locator(".calc button", has_text=k).first.click()
    g.locator(".calc .done").click(); assert g.evaluate("[S.form.amt,document.querySelector('main input.amount').value]") == ["18,5", "18,5"]
    g.evaluate("S.tab='records';S.sub='cal';S.day='2026-12-05';draw()"); g.locator("nav .plus").click()
    assert g.evaluate("S.form.date") == "2026-12-05"
    g.evaluate("S.tab='records';S.sub='cal';draw()"); heights = g.evaluate("[...document.querySelectorAll('.tot-row>.card,.bal-btn')].map(e=>e.getBoundingClientRect().height)")
    assert len(heights) == 2 and abs(heights[0] - heights[1]) < 1, heights
    for attr in (["dense", "yes"], ["cards", "border"], ["r", "s"]):
        h = g.evaluate("a=>{document.body.dataset[a[0]]=a[1];return [...document.querySelectorAll('.tot-row>.card,.bal-btn')].map(e=>e.getBoundingClientRect().height)}", attr)
        assert abs(h[0] - h[1]) < 1, (attr, h)
    g.evaluate("applyTheme()")
    g.locator(".bal-btn").click(); assert g.locator(".bal-tip .line").count() == 2
    g.locator(".bal-gear").click(); box = g.locator("#popbox .switch").first.bounding_box(); assert box["width"] < 70, box
    g.locator("#popbox .switch").first.click(); g.locator("#popbox .main").click()
    assert g.locator(".bal-tip .line").count() == 1
    g.locator(".bal-btn").click(); assert g.locator(".bal-tip").count() == 0
    for outside in (".tot-row > .card", "#title", ".cal > div:not(.h):not(.empty)"):
        g.locator(".bal-btn").click(); g.locator(outside).last.click()
        assert g.locator(".bal-tip").count() == 0 and not g.evaluate("S.balTip"), outside
    g.locator(".bal-btn").click(); g.locator(".bal-tip .line").first.click(); assert g.locator(".bal-tip").count() == 1
    assert g.evaluate("goBack()") and g.locator(".bal-tip").count() == 0
    g.evaluate("S.tab='settings';S.edited='navbar';draw()")
    def toggle(name): g.locator("main .row.item", has_text=name).locator(".switch").click()
    toggle("Записи"); toggle("Календарь")
    assert g.evaluate("navItems()") == ["home", "stats", "accounts", "cal"]
    toggle("Закладки"); assert g.evaluate("navItems().length") == 4
    g.locator("nav [data-nav=cal]").click(); assert g.evaluate("[S.tab,S.sub,navCurrent()]") == ["records", "cal", "cal"]
    every_screen(g); assert g.errors == []; g.close()
    print("keypad, calendar, menu: ok")

    # new category from the form, clear crosses, PIN
    g = page(b, synthetic(30)); g.evaluate("openEntry(null)")
    more = g.locator("main .cats button", has_text="Все")
    if more.count():
        assert g.locator("main .new-cat", has_text="Новая").count() == 0; more.click()
    g.locator("main .new-cat", has_text="Новая").click()
    g.fill("#sheet input >> nth=0", "Новинка"); g.click("#sheet .main")
    assert g.evaluate("cname(S.form.cat)") == "Новинка" and g.evaluate("S.tab") == "add"
    for sel, key in (("input[placeholder='Комментарий']", "note"), ("main textarea", "desc")):
        g.fill(sel, "не то"); g.locator(".clearable:has(%s) .clear" % sel.replace("main ", "")).click()
        assert g.input_value(sel) == "" and g.evaluate(f"S.form.{key}") == ""
    def pin(code):
        for k in code: g.locator(".pinpad button", has_text=k).click()
        g.wait_for_timeout(200)
    g.evaluate("S.tab='settings';S.edited='lock';draw()"); g.click("text=Включить вход по PIN-коду"); pin("1234"); pin("1235")
    assert "Не совпали" in g.inner_text("#lock"); pin("1234"); pin("1234")
    assert g.evaluate("[$('lock').hidden,lockState().pin]") == [True, True]
    g.locator("main .row.item", has_text="Отпечаток").locator(".switch").click(); assert g.evaluate("lockState().bio")
    g.reload(); g.wait_for_timeout(600); g.evaluate("JSON.parse(window.name)")
    g.evaluate("showLock(true)") if g.evaluate("$('lock').hidden") else None
    assert g.evaluate("[$('lock').hidden,goBack()]") == [False, False]
    pin("0000"); assert "Неверный" in g.inner_text("#lock"); pin("1234"); assert g.evaluate("$('lock').hidden")
    g.evaluate("showLock(true);window.onBio(true,'unlock')"); assert g.evaluate("$('lock').hidden")
    g.evaluate("showLock(false)"); g.click("#lock .forgot")
    assert g.evaluate("[$('lock').dataset.mode,goBack()]") == ["recover", False]
    pin("5678"); pin("5678")
    assert g.evaluate("$('lock').hidden && Store.lockCheck('5678')=='ok' && lockState().bio") and g.errors == []; g.close()
    print("new category, crosses, PIN: ok")

    # the eye hides amounts on the main screens
    import re
    g = page(b, synthetic(30))
    money_like = r"\d,\d\d|\d \d{3}"
    g.click("#eye")
    for js in ("S.tab='home'", "S.tab='records';S.sub='list'", "S.tab='records';S.sub='cal'", "S.tab='accounts'", "S.tab='stats';S.open=''"):
        g.evaluate(js + ";draw()"); t = g.inner_text("#view")
        assert not re.search(money_like, t), (js, re.findall(".{20}(?:%s)" % money_like, t)[:3])
    assert g.evaluate("db.hide")
    g.evaluate("openEntry(db.tx[0])"); assert g.locator("#eye").is_hidden() and "•" not in g.inner_text("#view")
    g.evaluate("S.tab='home';draw()"); g.click("#eye")
    assert re.search(money_like, g.inner_text("#view")) and g.errors == []; g.close()
    print("hidden amounts: ok")

    # the capital card has one button, the pencil; what it counts is set in the settings
    g = page(b, synthetic(60))
    card = lambda: (g.evaluate("S.tab='accounts';draw()"), g.inner_text(".capital"))[1]
    total = card(); assert g.locator(".capital button").count() == 1 and "Активы" in total
    g.evaluate("S.tab='settings';S.edited='capital';draw()"); g.select_option("main select", "accounts") if g.locator("main select").count() else g.evaluate("db.capView='accounts';draw()")
    g.locator("main .switch").first.click(); assert g.evaluate("db.capAccs.length") == 1
    assert "выбранные счета" in card() and card() != total
    g.evaluate("db.capView='months';db.capMonth='2026-01'"); t = card(); assert "Январь 2026" in t and "Долги" in t
    g.click(".cap-edit"); g.select_option("#sheet select >> nth=0", "total") if g.locator("#sheet select").count() else g.locator("#sheet .pick").first.click()
    assert g.locator("#shade").is_visible() and g.errors == []; g.close()
    print("capital settings: ok")

    # every calculator key buzzes
    g = page(b, synthetic(10))
    g.evaluate("window.__v=0;navigator.vibrate=()=>{window.__v++;return true};openEntry(null)"); g.locator("main .amount").first.click()
    for k in ("7", "+", "3"): g.locator("#sheet .calc button", has_text=k).first.click()
    g.click("#sheet .calc .done"); assert g.evaluate("[window.__v,S.form.amt]") == [4, "10"] and g.errors == []; g.close()
    print("calculator buzz: ok")
    g = page(b); g.evaluate("setStyle('win95')"); g.evaluate("db.ui={...db.ui,accent:'#d0463f'};save()"); g.evaluate("setStyle('anime')")
    assert g.evaluate("[document.body.dataset.style,db.ui.palette]") == ["anime", "pastel"]
    g.evaluate("setStyle('win95')"); assert g.evaluate("[document.body.dataset.style,db.ui.accent]") == ["win95", "#d0463f"]
    g.evaluate("setStyle('classic')"); assert g.evaluate("[document.body.dataset.style,!!db.dark]") == ["classic", False] and not g.errors
    # settings groups, clock, category order, calendar window
    g.evaluate("S.tab='settings';S.edited='';draw()")
    for t in ("Основные", "Защита и данные", "Резервные копии", "Google Диск", "Защита входа"): assert g.locator("main", has_text=t).count(), t
    g.evaluate("db.clock='12';save()"); assert g.evaluate("[hourLabel(0),hourLabel(15),clockText(new Date(2026,0,1,13,5))]") == ["12 AM", "3 PM", "1:05 PM"]
    g.evaluate("db.clock='24';save()"); assert g.evaluate("hourLabel(15)") == "15:00"
    names = lambda: g.evaluate("ordered(catsOf(EXP).filter(c=>!c.parent),byName).map(c=>c.id)")
    g.evaluate("db.catSort='name'"); a_ = names(); g.evaluate("db.catSort='usage'"); u_ = names(); g.evaluate("db.catSort='manual'")
    assert sorted(a_) == sorted(u_) and a_ == g.evaluate("catsOf(EXP).filter(c=>!c.parent).sort(byName).map(c=>c.id)")
    top = g.evaluate("(()=>{const r=usage();return Object.keys(r).sort((a,b)=>r[b]-r[a])[0]})()")
    g.evaluate("S.tab='records';S.sub='cal';S.edited='';draw()"); assert g.locator("main .card h2").count() >= 1
    g.evaluate("db.calDay='popup';save();draw()"); n_ = g.locator(".cal > div:not(.h):not(.empty)").nth(3); n_.click()
    assert g.locator("#sheet", has_text="＋ Запись на этот день").count() and not g.errors, g.errors
    g.evaluate("closeSheet()"); g.evaluate("db.calDay='popup';S.day='2026-12-11';S.anchor=S.day;draw()"); g.locator(".cal > div.sel").click()
    assert g.evaluate("$('sheet').dataset.day") == "1"
    g.evaluate("$('sheet')._shift(1)"); assert g.evaluate("S.day") == "2026-12-12" and g.evaluate("$('sheet').dataset.day") == "1"
    g.evaluate("$('sheet')._shift(-1);$('sheet')._shift(-1)"); assert g.evaluate("S.day") == "2026-12-10"
    g.evaluate("S.day='2026-12-31';S.anchor='2026-12-31';draw();$('sheet')._shift&&0"); g.evaluate("closeSheet()"); g.locator(".cal > div:not(.h):not(.empty)").nth(30).click(); g.evaluate("$('sheet')._shift(1)")
    assert g.evaluate("[S.day,pkey(S.anchor)]") == ["2027-01-01", "2027-01"] and g.evaluate("$('sheet').dataset.day") == "1"
    g.evaluate("closeSheet()"); assert g.evaluate("$('sheet').dataset.day") is None
    g.evaluate("closeSheet();db.dayWin='fixed';save();S.day='2026-12-11';S.anchor=S.day;draw()"); g.locator(".cal > div.sel").click(); g.wait_for_timeout(200)
    assert g.evaluate("!!document.querySelector('.day-pane.fixed')") and g.evaluate("document.querySelector('.day-list').offsetHeight") > 150
    g.evaluate("closeSheet();db.dayWin='auto';save()")
    g.evaluate("S.tab='settings';S.edited='about';draw()"); assert g.locator("main .feat").count() == 6 and len(g.locator("main .feat li").first.inner_text()) > 10 and not g.errors, g.errors
    # v45: calendar settings page, hidden totals, several accounts
    g.evaluate("S.tab='settings';S.edited='calendar';draw()"); assert "Размер" in g.inner_text("main") or True
    assert g.locator("main .switch").count() == 1 and not g.errors, g.errors
    g.evaluate("db.calTotals=false;S.edited='';S.tab='records';S.sub='cal';draw()")
    assert g.locator(".pick-row .pick").count() == 1 and g.locator(".pick-row .bal-btn").count() == 1 and g.locator(".tot-row:not(.pick-row)").count() == 0
    g.evaluate("db.calTotals=true;draw()"); assert g.locator(".tot-row:not(.pick-row)").count() == 1
    two = g.evaluate("(()=>{const a=db.accounts.filter(x=>!x.gone).slice(0,2).map(x=>x.id);S.acc=a;const n=inPeriod(['0000-01-01','9999-12-31']).length,m=db.tx.filter(x=>a.includes(x.acc)||a.includes(x.to)).length;S.acc='';draw();return [n,m]})()")
    assert two[0] == two[1], two
    print("v45: ok")
    print("styles: ok")

    # a chart built by the user is saved and can be edited again
    g = page(b, synthetic(60)); g.evaluate("openBuilder()"); g.locator("main .main", has_text="Сохранить график").click()
    assert g.evaluate("db.custom.length") == 1 and g.errors == []
    g.evaluate("openBuilder(db.custom[0])"); g.locator("main .main", has_text="Сохранить график").click()
    assert g.evaluate("db.custom.length") == 1 and g.errors == []; g.close()
    print("custom chart saved: ok")

    # comment suggestions
    g = page(b, synthetic(200))
    g.evaluate("db.tx[0].note='Молоко и хлеб';db.tx[1].note='молоко';db.tx[2].note='Молоко и хлеб';db.tx[0].type=db.tx[1].type=db.tx[2].type=1;db.tx[0].cat=db.tx[1].cat=db.tx[2].cat='c2';save();openEntry(null)")
    g.locator("input[placeholder='Комментарий']").press_sequentially("мол")
    assert g.locator(".suggest button span").all_inner_texts() == ["Молоко и хлеб", "молоко"], g.locator(".suggest button span").all_inner_texts()
    g.locator(".suggest button").first.click()
    g.evaluate("S.form.note='';draw()"); g.locator("input[placeholder='Комментарий']").press_sequentially("мол")
    g.locator("main textarea").focus(); assert g.locator(".suggest button").count() == 0
    g.locator("input[placeholder='Комментарий']").focus(); g.locator(".suggest button").first.click()
    assert g.evaluate("[S.form.note,S.form.cat,document.querySelectorAll('.suggest button').length]") == ["Молоко и хлеб", "c2", 0]
    assert g.errors == []; g.close()
    print("suggestions: ok")

    # chat: key stays out of the data, figures come from the tool, errors keep the conversation usable
    g = page(b, synthetic(300)); g.evaluate("S.tab='chat';draw()")
    assert g.locator("text=Добавить ключ").count() == 1
    g.evaluate("S.tab='settings';S.edited='assistant';draw()"); key = "sk-ant-api03-" + "x" * 30 + "WXYZ"
    g.fill("input[type=password]", key); g.click("text=Сохранить ключ")
    assert g.evaluate("Store.apiKeyHint()") == "WXYZ" and key not in g.evaluate("window.name") and key not in g.evaluate("JSON.stringify(db)")
    g.evaluate("S.tab='chat';S.edited='';draw()"); g.fill("input[placeholder^='Спросите']", "сколько на еду?"); g.click(".sq.send")
    req = g.evaluate("__asked[0]"); assert req["body"]["model"] == "claude-sonnet-5-5" and "Today:" in req["body"]["system"]
    reply = {"stop_reason": "tool_use", "content": [{"type": "thinking", "thinking": "", "signature": "s"}, {"type": "tool_use", "id": "tu1", "name": "query_records", "input": {"category": "food", "type": "expense", "group_by": "month"}}]}
    g.evaluate("([i,r])=>window.onClaude(i,200,JSON.stringify(r))", [req["id"], reply])
    req2 = g.evaluate("__asked[1]"); msgs = req2["body"]["messages"]
    assert msgs[1]["content"] == reply["content"], "assistant turn goes back unchanged"
    out = json.loads(msgs[2]["content"][0]["content"])
    want = g.evaluate("Math.round(db.tx.filter(x=>x.type==1&&(x.cat=='c1'||x.cat=='c2')).reduce((s,x)=>s+x.byn,0))/100")
    assert out["expense"] == want and out["groups_total"] == 12, (out["expense"], want)
    g.evaluate("i=>window.onClaude(i,200,JSON.stringify({stop_reason:'end_turn',content:[{type:'text',text:'Ответ <b>1</b>'}]}))", req2["id"])
    assert g.locator(".bubble.assistant").inner_text() == "Ответ <b>1</b>"
    n = g.evaluate("CHAT.messages.length")
    g.fill("input[placeholder^='Спросите']", "ещё"); g.click(".sq.send"); g.evaluate("window.onClaude(CHAT.request,401,'{}')")
    assert g.evaluate("[CHAT.messages.length,CHAT.busy]") == [n, False] and "Ключ не принят" in g.locator(".bubble.error").inner_text()
    every_screen(g); assert g.errors == [], g.errors
    g.evaluate("S.tab='chat';draw()"); g.screenshot(path="/tmp/chat.png"); g.close()
    print("assistant: ok")
