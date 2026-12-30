"""One balance "now" on every screen: records dated later and overdue payments are not in it, they are
told in a line of their own. Run: python3 tests/balance_now_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# 1000 Br received, 100 Br of expense dated next month, 50 Br of rent overdue
FILL = """(() => {
  const acc = db.accounts[0].id, cat = db.cats.find(c => c.type === 1).id;
  db.tx = [{id:'a', date:'2026-12-01', t:1, type:0, acc, amt:100000, byn:100000},
           {id:'b', date:'2027-01-15', t:2, type:1, acc, cat, amt:10000, byn:10000}];
  addRule({name:'Rent', type:1, amount:5000, acc, cat, remind:[], repeat:{unit:'month', every:1, start:'2026-12-05'}});
  index(); save(); draw();
  return acc;
})()"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-30T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    acc = g.evaluate(FILL)

    assert g.evaluate(f"balances()['{acc}']") == 100000
    assert g.evaluate(f"yearBalance(db.accounts[0]).values.at(-1)") == 100000
    assert g.evaluate("netByMonth(db.accounts, 2).at(-1)[1]") == 100000
    assert g.evaluate(f"forecast('2027-01-31').now['{acc}']") == 100000

    def screen(tab, **s):
        g.evaluate(f"Object.assign(S, {{tab:'{tab}', ...{s}}}); draw(); 1")
        g.wait_for_timeout(100)
        return g.inner_text("#view").replace("\xa0", " ")

    for tab in ("home", "accounts"):
        text = screen(tab)
        assert "1 000,00" in text and "900,00" not in text and "850,00" not in text, (tab, text)
        assert "Записи на будущие даты: −100,00" in text and "Просроченные платежи: −50,00" in text, (tab, text)
    text = screen("payments", payView="forecast", payDays=30)
    row = next(l for l in text.split("\n") if l.startswith(g.evaluate("db.accounts[0].name") + "\t"))
    assert row.split("\t")[1].startswith("1 000,00"), text
    assert "Просроченные платежи: −50,00" in text, text
    assert errors == [], errors
    g.close()
    b.close()
print("one balance now: ok")
