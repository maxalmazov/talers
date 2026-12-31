"""Under the lock the page gives nothing away: no focus outside it, nothing in the accessibility tree,
and it is there even when the data cannot be drawn. Run: python3 tests/lock_test.py"""
import json, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
AMOUNT = "7654,32"


def start(browser):
    g = browser.new_page(viewport={"width": 360, "height": 780})
    g.errors = []
    g.on("pageerror", lambda e: g.errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate("""db.tx.push({id:'x1',date:today,t:1,type:1,acc:db.accounts[0].id,cat:db.cats[0].id,
                  byn:765432,amt:765432,note:'secretnote'});index();save();draw()""")
    return g


def told(g):
    """What a screen reader is given: the browser's own accessibility tree."""
    cdp = g.context.new_cdp_session(g)
    nodes = cdp.send("Accessibility.getFullAXTree")["nodes"]
    cdp.detach()
    text = " ".join(str(n.get("name", {}).get("value", "")) + " " + str(n.get("value", {}).get("value", ""))
                    for n in nodes if not n.get("ignored"))
    return text.replace("\xa0", "").replace(" ", "")


def sealed(g, what):
    assert g.evaluate("!document.getElementById('lock').hidden"), what + ": no lock"
    tree = told(g)
    assert AMOUNT not in tree and "secretnote" not in tree, what + ": the screen reader still reads the data"
    for i in range(40):
        g.keyboard.press("Tab")
        where = g.evaluate("(()=>{const a=document.activeElement;return !a||a===document.body||document.getElementById('lock').contains(a)"
                           "?'':a.tagName+' '+a.id+' '+a.className})()")
        assert where == "", f"{what}: Tab {i + 1} left the lock for {where}"


def pin(g, code):
    for k in code:
        g.locator("#lock .pinpad button", has_text=k).click()
    g.wait_for_timeout(200)


with sync_playwright() as p:
    b = p.chromium.launch()

    g = start(b)
    assert AMOUNT in told(g), "the check can see the amount when nothing hides it"
    g.evaluate("Store.lockSet('1234');Store.lockNow()")
    sealed(g, "locked")
    # what is added to the page while it is locked is shut as well
    g.evaluate("document.body.append(Object.assign(document.createElement('button'),{textContent:'secretnote'}))")
    g.wait_for_timeout(50)
    sealed(g, "added under the lock")
    pin(g, "1234")
    assert g.evaluate("$('lock').hidden") and AMOUNT in told(g), "the page is back after the PIN"
    g.keyboard.press("Tab")
    assert g.evaluate("document.activeElement !== document.body"), "and takes focus again"
    assert g.evaluate("![...document.body.children].some(x=>x.inert)")

    # the side menu is closed by the lock
    g.evaluate("openDrawer()"); g.wait_for_timeout(350)
    g.evaluate("Store.lockNow()"); g.wait_for_timeout(350)
    assert g.evaluate("!drawerOpen()"), "the side menu stays open under the lock"
    sealed(g, "locked over the side menu")
    pin(g, "1234")

    # leaving a PIN window of the settings opens the page again
    g.evaluate("withPin(()=>{})"); sealed(g, "asking for the PIN")
    g.click("#lock .cancel")
    assert g.evaluate("![...document.body.children].some(x=>x.inert)") and AMOUNT in told(g)
    assert g.errors == [], g.errors
    g.close()

    # already locked at start, and also when the stored data breaks the page
    for what, damage in [
        ("a restart", ""),
        ("tags: 5", "s.db.tx.x1.tags=5;"),
        ("recurring: [null]", "s.db.meta.recurring='[null]';"),
    ]:
        g = start(b)
        g.evaluate("Store.lockSet('1234')")
        g.evaluate("(()=>{const s=JSON.parse(window.name);s.open=false;%swindow.name=JSON.stringify(s)})()" % damage)
        g.reload(); g.wait_for_timeout(600)
        sealed(g, what)
        g.close()

    # Java refuses as well: the records are read only after the PIN, and nothing is lost meanwhile
    g = start(b)
    g.evaluate("db.dark=true;save();Store.lockSet('1234')")
    g.evaluate("(()=>{const s=JSON.parse(window.name);s.open=false;window.name=JSON.stringify(s)})()")
    g.reload(); g.wait_for_timeout(600)
    assert g.evaluate("db === undefined"), "the records were read under the lock"
    assert g.evaluate("[Store.dbLoad(),Store.dbWrite('{}'),(Store.exportFile('x',''),window.__files||0)]") == ["ERROR", "", 0]
    assert g.evaluate("document.body.classList.contains('dark')"), "the lock screen has the chosen colors"
    g.evaluate("syncNow();stageCloud()")
    pin(g, "1234")
    assert g.evaluate("db.tx.map(x=>x.note)") == ["secretnote"] and AMOUNT in told(g), "read after the PIN"
    assert g.evaluate("(Store.exportFile('x',''),window.__files.length)") == 1
    # a change that comes while the app is locked is written after the PIN
    g.evaluate("Store.lockNow();db.tx[0].note='later';save()")
    assert g.evaluate("JSON.parse(window.name).db.tx.x1.note") == "secretnote"
    assert g.evaluate("$('popbox').textContent.includes('Не удалось')") is False, "no false alarm"
    pin(g, "1234")
    assert g.evaluate("JSON.parse(window.name).db.tx.x1.note") == "later"
    assert g.errors == [], g.errors
    g.close()

    b.close()

# the real Bridge.java, with stand-ins for everything behind it
with tempfile.TemporaryDirectory() as tmp:
    jvm = ROOT / "tests/jvm/bridge"
    cp = "/usr/share/java/com.android.json.jar"
    sources = [str(f) for f in jvm.rglob("*.java")] + [str(ROOT / "src/by/finance/app" / n) for n in ("Bridge.java", "Io.java")]
    subprocess.run(["javac", "-nowarn", "-encoding", "utf-8", "-cp", cp, "-d", tmp, *sources], check=True)
    subprocess.run(["java", "-cp", f"{tmp}:{cp}", "by.finance.app.BridgeTest", tmp], check=True)
# the real Lock.java: the pause after wrong PINs
with tempfile.TemporaryDirectory() as tmp:
    jvm = ROOT / "tests/jvm/lock"
    sources = [str(f) for f in jvm.rglob("*.java")] + [str(ROOT / "src/by/finance/app" / n) for n in ("Lock.java", "LockPolicy.java")]
    subprocess.run(["javac", "-nowarn", "-encoding", "utf-8", "-d", tmp, *sources], check=True)
    subprocess.run(["java", "-cp", tmp, "by.finance.app.PinTest"], check=True)
# before Android 13 the window is marked secure, so that the list of recent apps shows nothing
main = (ROOT / "src/by/finance/app/MainActivity.java").read_text()
assert "SDK_INT < 33" in main and "addFlags(WindowManager.LayoutParams.FLAG_SECURE)" in main
print("the lock covers the page: ok")
