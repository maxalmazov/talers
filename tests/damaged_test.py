"""Data that cannot be read is put aside, never written over: the app asks what to do and takes no
input until then. Run: python3 tests/damaged_test.py"""
import json, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# the real FinanceDb.java on a file that is not a database
with tempfile.TemporaryDirectory() as out, tempfile.TemporaryDirectory() as data:
    jvm = ROOT / "tests/jvm"
    cp = "/usr/share/java/com.android.json.jar:/usr/share/java/sqlite-jdbc.jar"
    sources = [str(jvm / "android" / n) for n in ("content/Context.java", "database/Cursor.java", "database/DatabaseErrorHandler.java", "database/sqlite/SQLiteDatabase.java")]
    sources += [str(jvm / "by/finance/app/DbAccess.java"), str(ROOT / "src/by/finance/app/FinanceDb.java"), str(jvm / "DamagedTest.java")]
    subprocess.run(["javac", "-encoding", "utf-8", "-cp", cp, "-d", out, *sources], check=True)
    subprocess.run(["java", "-cp", f"{out}:{cp}:/usr/share/java/slf4j-api.jar", "DamagedTest", data], check=True)

with sync_playwright() as p:
    b = p.chromium.launch()

    def page():
        g = b.new_page(viewport={"width": 360, "height": 780})
        g.errors = []
        g.on("pageerror", lambda e: g.errors.append(str(e)))
        g.add_init_script(STUB)
        g.goto(URL); g.wait_for_timeout(400)
        return g

    def reload(g):
        g.reload(); g.wait_for_timeout(400)

    def click(g, text):
        g.locator("#damaged button", has_text=text).click()

    def stored(g):
        return g.evaluate("JSON.parse(window.name)")

    # a phone with records, a photo among them
    g = page()
    g.evaluate("""db.tx.push({id:'x1',date:today,t:1,type:1,acc:db.accounts[0].id,cat:db.cats[0].id,
      byn:500,amt:500,note:'lunch',photos:['p1.jpg']});save();1""")
    copy = g.evaluate("JSON.stringify(db)")

    def damage(g, how):
        g.evaluate("how => { const s = JSON.parse(window.name); s.damaged = how; window.name = JSON.stringify(s) }", how)
        reload(g)

    for how in ("damaged", "unreadable"):
        damage(g, how)
        assert g.locator("#damaged").is_visible(), how
        assert not g.locator("nav").is_visible() and not g.locator("main").is_visible(), "no input until chosen"
        assert g.evaluate("[window.__log.length, window.__kept ?? null]") == [0, None], "nothing written, photos kept"
        assert g.evaluate("window.__reminders ?? null") is None, "reminders of the lost records are kept"
        g.evaluate("save(); dispatchEvent(new Event('unlocked'))")
        assert g.evaluate("window.__log.length") == 0
        assert stored(g)["db"]["tx"]["x1"]["note"] == "lunch"

        click(g, "Сохранить повреждённый файл")
        assert g.evaluate("window.__files") == ["talers-damaged.db"]

    # restoring a copy: it is written, and it is there after a restart
    g.evaluate("t => { window.__pending = t; window.onImport(false) }", copy)
    g.locator("#popbox button.main").click()
    g.wait_for_timeout(600)
    assert not g.locator("#damaged").count() and g.locator("nav").is_visible()
    assert g.evaluate("db.tx.map(x=>[x.id,x.note,x.photos])") == [["x1", "lunch", ["p1.jpg"]]]
    reload(g)
    assert not g.locator("#damaged").count() and g.evaluate("db.tx.length") == 1

    # a restore that cannot be written is not reported as done
    damage(g, "damaged")
    g.evaluate("window.__failWrite = true")
    g.evaluate("t => { window.__pending = t; window.onImport(false) }", copy)
    g.locator("#popbox button.main").click()
    assert "Не удалось сохранить" in g.inner_text("#popbox") and g.locator("#damaged").is_visible()
    damage(g, "damaged")

    # starting over, after a question
    click(g, "Начать заново")
    assert g.evaluate("window.__log.length") == 0
    g.locator("#popbox button.main").click()
    g.wait_for_timeout(600)
    assert not g.locator("#damaged").count() and g.evaluate("db.tx.length") == 0
    reload(g)
    assert not g.locator("#damaged").count()
    assert g.evaluate("window.__kept ?? null") is None, "an empty database prunes no photos"

    # damage met while the app is open
    g.evaluate("const s = JSON.parse(window.name); s.damaged = 'damaged'; window.name = JSON.stringify(s)")
    g.evaluate("Store.dbWrite = () => ''; Store.dbLoad = () => 'DAMAGED'; 1")
    g.evaluate("db.lean = 1; save()")
    g.wait_for_timeout(600)
    assert g.locator("#damaged").is_visible()
    assert g.errors == [], g.errors
    g.close()
    b.close()
print("data that cannot be read waits for the user: ok")
