"""The record form outlives the page (Android may build the screen anew) and comes back only after the
PIN; the file being saved is kept on disk. Run: python3 tests/draft_test.py"""
import re
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    cash = g.evaluate("db.accounts[0].id")

    def reload():
        g.reload(); g.wait_for_timeout(600)

    # a form nothing was typed into is not brought back
    g.get_by_label("Новая запись").click(); g.wait_for_timeout(150)
    reload()
    assert g.evaluate("S.tab") == "home"

    # typed into the form, then the page is built anew
    g.get_by_label("Новая запись").click(); g.wait_for_timeout(150)
    g.evaluate("S.form.amt = '12,5'; S.form.photos = ['p1.jpg']; draw(); 1")
    g.get_by_placeholder("Комментарий").first.fill("milk")
    reload()
    assert g.evaluate("[S.tab, S.form.amt, S.form.note]") == ["add", "12,5", "milk"]
    assert g.get_by_placeholder("Комментарий").first.input_value() == "milk"
    assert g.evaluate("formChanged()"), "leaving it still asks"

    # with a PIN nothing of it is on the page before the PIN
    g.evaluate("""const s = JSON.parse(window.name); s.pin = '1111'; s.open = false; window.name = JSON.stringify(s); 1""")
    reload()
    assert g.locator("#lock").is_visible()
    assert "milk" not in g.content() and g.evaluate("window.Store.draft()") == ""
    for k in "1111":
        g.locator("#lock .pinpad button", has_text=k).click()
    g.wait_for_timeout(600)
    assert g.evaluate("[S.tab, S.form.note]") == ["add", "milk"]

    # saved: nothing is left to bring back
    g.evaluate("S.form.cat = db.cats.find(c => c.type === 1 && !c.gone).id; draw(); 1")
    g.locator("#view button.main", has_text="Добавить").first.click(); g.wait_for_timeout(200)
    assert g.evaluate("db.tx.length") == 1 and g.evaluate("window.Store.draft()") == ""
    assert errors == [], errors
    g.close()
    b.close()

# the file being saved, without a phone
with tempfile.TemporaryDirectory() as tmp:
    sources = [str(ROOT / "src/by/finance/app" / n) for n in ("Outgoing.java", "Io.java")]
    subprocess.run(["javac", "-nowarn", "-encoding", "utf-8", "-d", tmp, *sources, str(ROOT / "tests/jvm/OutgoingTest.java")], check=True)
    subprocess.run(["java", "-Dfile.encoding=UTF-8", "-cp", tmp, "by.finance.app.OutgoingTest", tmp], check=True)
manifest = (ROOT / "AndroidManifest.xml").read_text()
handled = re.search(r'android:configChanges="([^"]+)"', manifest).group(1).split("|")
for name in "fontScale locale layoutDirection screenLayout smallestScreenSize".split():
    assert name in handled, name
print("the form and the file outlive the screen: ok")
