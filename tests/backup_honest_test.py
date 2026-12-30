"""Copies say what they hold: photos travel in a file of their own, the question before a replacement
tells what comes back, and a Money Manager replacement keeps one's own rates and settings.
Run: python3 tests/backup_honest_test.py"""
import json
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
    g.clock.set_fixed_time("2026-12-30T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    pop = g.locator("#pop")

    # what the settings say, and the file of photos
    g.evaluate("window.__photos = ['a.jpg']; S.tab = 'settings'; S.edited = 'backup'; draw(); 1")
    view = g.locator("#view")
    assert "всё, кроме самих фото" in view.inner_text() and "нет кредитов, целей" in view.inner_text()
    view.locator("button", has_text="Сохранить фото файлом (1)").click()
    view.locator("button", has_text="Вернуть фото из файла").click()
    assert g.evaluate("[window.__files.at(-1), window.__asked.at(-1)]") == ["talers-photos-2026-12-30.zip", "photos"]

    # a full copy: its date, its records, the photos that are not here
    copy = g.evaluate("""JSON.stringify({...db, savedAt: '2026-11-02', tx: [{id:'x', date:'2026-10-01', t:1, type:1,
        acc: db.accounts[0].id, cat: db.cats.find(c => c.type === 1).id, amt: 100, byn: 100, note:'',
        photos:['a.jpg', 'b.jpg']}]})""")
    g.evaluate("copy => { window.__pending = copy; onImport(false) }", copy)
    said = pop.inner_text()
    for part in ("(1 операций)", "Копия от 02.11.2026", "Фото, которых нет на этом телефоне: 1"):
        assert part in said, (part, said)
    pop.locator("button.main").click(); g.wait_for_timeout(300)
    assert g.evaluate("[db.tx.length, 'savedAt' in db]") == [1, False]

    # an old copy has no date of its own: the latest record says how old it is
    old = json.loads(copy); del old["savedAt"]
    g.evaluate("copy => { window.__pending = copy; onImport(false) }", json.dumps(old))
    assert "Последняя запись в файле: 01.10.2026" in pop.inner_text()
    pop.locator("button", has_text="Отмена").click()

    # "replace all" from Money Manager: one's own rates and settings stay
    g.evaluate("""db.rates.USD = 3.21; db.accTap = 'settings'; db.capView = 'assets';
        db.owes = [{id:'o', who:'A', mine:false, sum:100, cur:'BYN', date:'2026-12-01', back:[]}]; index(); save(); 1""")
    raw = {"cur": [["u1", "BYN", "1", "Br", "Ruble", "2"], ["u2", "USD", "2.5", "$", "Dollar", "2"], ["u3", "EUR", "4", "E", "Euro", "2"]], "groups": [["g1", "Cash"]],
           "accounts": [["m1", "Cash", "g1", "0", "u1", 1]], "cats": [["c1", "Food", "1", "", "0", "0"]],
           "tx": [["t1", "1", "2026-12-20", "1", "5", "5", "m1", "", "c1", "", "", ""]]}
    g.evaluate("raw => { window.__pending = raw; onImport(true) }", json.dumps(raw))
    assert "ваши останутся" in pop.inner_text()
    pop.locator("button", has_text="Заменить всё").click()
    pop.locator("button.main").click(); g.wait_for_timeout(300)
    assert g.evaluate("db.tx.map(x => x.id)") == ["t1"]
    assert g.evaluate("[db.rates.USD, db.rates.EUR, db.accTap, db.capView, owes().length]") == [3.21, 4, "settings", "assets", 1]
    assert errors == [], errors
    g.close()
    b.close()

# the system backup leaves photos out, and their own file keeps them; without a phone
assert '<exclude domain="file" path="photos/"/>' in (ROOT / "res/xml/backup_rules.xml").read_text()
with tempfile.TemporaryDirectory() as tmp:
    sources = [str(ROOT / "src/by/finance/app" / n) for n in ("PhotoArchive.java", "Io.java")]
    subprocess.run(["javac", "-nowarn", "-encoding", "utf-8", "-d", tmp, *sources, str(ROOT / "tests/jvm/PhotoArchiveTest.java")], check=True)
    subprocess.run(["java", "-cp", tmp, "by.finance.app.PhotoArchiveTest", tmp], check=True)
print("copies say what they hold: ok")
