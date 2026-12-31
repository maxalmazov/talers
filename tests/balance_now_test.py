"""One balance "now" on the screens, records dated later and overdue payments told in a line of their own.
"Accounts" alone counts every record, those dated ahead too, and says so. Run: python3 tests/balance_now_test.py"""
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

    text = screen("home")
    assert "1 000,00" in text and "900,00" not in text and "850,00" not in text, text
    assert "Записи на будущие даты: −100,00" in text and "Просроченные платежи: −50,00" in text, text
    text = screen("accounts")
    assert "900,00" in text and "1 000,00" not in text and "850,00" not in text, text
    assert "С учётом записей на будущие даты: −100,00" in text and "Просроченные платежи: −50,00" in text, text

    # an account with a limit: the balance is coloured against the limit, in both ways of showing it
    g.evaluate("db.accounts.push({id:'lim', name:'Limit', group:'Overdrafts', cur:'BYN', limit:100000}); 1")
    for show in ("left", "debt"):
        for amt, tone in ((-100, "out"), (0, "accent"), (100, "in")):
            g.evaluate("""([show, amt]) => {
              const a = db.accounts.find(x => x.id === 'lim'); a.limitShow = show;
              db.tx = db.tx.filter(x => x.id !== 'l');
              db.tx.push({id:'l', date:'2027-02-01', t:3, type:3, acc:'lim', amt, byn:amt});
              index(); S.tab = 'accounts'; draw() }""", [show, amt])
            cls = g.locator("#view .row.item", has_text="Limit").locator(".sum").get_attribute("class")
            assert cls.split() == ["sum", tone], (show, amt, cls)
    # the standard style keeps "exactly the limit" blue even with a red accent
    g.evaluate("db.accounts.find(x => x.id === 'lim').limitShow = 'left'; 1")
    for dark, blue in ((False, "rgb(29, 99, 201)"), (True, "rgb(127, 182, 255)")):
        g.evaluate("""dark => { db.style = 'classic'; db.dark = dark; db.ui = {accent: '#d0463f'}; applyTheme();
          db.tx = db.tx.filter(x => x.id !== 'l');
          db.tx.push({id:'l', date:'2027-02-01', t:3, type:3, acc:'lim', amt:0, byn:0}); index(); S.tab = 'accounts'; draw() }""", dark)
        sum_ = g.locator("#view .row.item", has_text="Limit").locator(".sum")
        assert sum_.evaluate("e => getComputedStyle(e).color") == blue, (dark, sum_.get_attribute("class"))
    g.evaluate("db.dark = false; delete db.ui; applyTheme(); 1")
    g.evaluate("db.accounts.pop(); db.tx = db.tx.filter(x => x.id !== 'l'); index(); draw()")
    text = screen("payments", payView="forecast", payDays=30)
    row = next(l for l in text.split("\n") if l.startswith(g.evaluate("db.accounts[0].name") + "\t"))
    assert row.split("\t")[1].startswith("1 000,00"), text
    assert "Просроченные платежи: −50,00" in text, text
    assert errors == [], errors
    g.close()
    b.close()
print("one balance now, all of them on Accounts: ok")
