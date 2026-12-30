"""A debt in another currency keeps what is left when it moves to another account, follows a repayment
that is corrected, and "forgive" can be taken back. Run: python3 tests/owe_currency_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# 100 $ lent from a BYN account to a BYN debt account, 40 $ of it paid back as 120 Br
FILL = """(() => {
  const cash = db.accounts[0].id;
  db.rates.USD = 3;
  db.accounts.push({id:'debt', name:'Lent', group:'Debt', cur:'BYN'}, {id:'usd', name:'Lent $', group:'Debt', cur:'USD'},
    {id:'byn2', name:'Lent 2', group:'Debt', cur:'BYN'});
  db.tx = [{id:'g', date:'2026-12-01', t:1, type:2, acc:cash, to:'debt', amt:30000, toAmt:30000, byn:30000},
           {id:'b', date:'2026-12-10', t:2, type:2, acc:'debt', to:cash, amt:12000, toAmt:12000, byn:12000}];
  db.owes = [{id:'o', who:'Alex', mine:false, sum:10000, cur:'USD', date:'2026-12-01', acc:'debt', from:cash, tx:'g',
    back:[{id:'k', date:'2026-12-10', sum:4000, tx:'b'}]}];
  index(); save();
})(); 1"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-30T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate(FILL)
    O = "owes()[0]"
    left = lambda: g.evaluate(f"oweLeft({O})")
    on = lambda a: g.evaluate(f"balances()['{a}'] || 0")

    # after a start of the app: the home screen has asked about the debts
    g.reload(); g.wait_for_timeout(600)

    # the repayment corrected from 120 Br to 240 Br: 80 $ of the 100 are back
    assert left() == 6000
    g.evaluate("const x = db.tx.find(x => x.id === 'b'); x.amt = x.toAmt = x.byn = 24000; index(); save(); 1")
    assert left() == 2000, left()
    g.evaluate("const x = db.tx.find(x => x.id === 'b'); x.amt = x.toAmt = x.byn = 12000; index(); save(); 1")
    assert left() == 6000

    # moved to an account in dollars and back, at another rate: 60 $ are left
    assert g.evaluate(f"moveOwe({O}, 'usd')") == ""
    g.evaluate("index(); save(); 1")
    assert left() == 6000 and on("usd") == 6000 and on("debt") == 0, (left(), on("usd"))
    g.evaluate("db.rates.USD = 4; 1")
    assert g.evaluate(f"moveOwe({O}, 'byn2')") == ""
    g.evaluate("index(); save(); 1")
    assert left() == 6000 and on("usd") == 0, left()
    assert g.evaluate("db.tx.find(x => x.id === 'b').toAmt") == 12000, "the money received is as it was"

    # forgive, then take it back
    g.evaluate(f"oweSheet({O})")
    g.locator("#sheet button", has_text="Простить").click()
    g.locator("#pop button.main, #pop button.out").first.click(); g.wait_for_timeout(100)
    assert left() == 0 and g.evaluate(f"!!{O}.closed && !!{O}.closedTx")
    count = g.evaluate("db.tx.length")
    g.locator("#sheet button", has_text="Отменить прощение").click()
    g.locator("#pop button.main, #pop button.out").first.click(); g.wait_for_timeout(100)
    assert left() == 6000 and g.evaluate(f"[{O}.closed ?? null, {O}.closedTx ?? null]") == [None, None]
    assert g.evaluate("db.tx.length") == count - 1
    assert errors == [], errors
    g.close()
    b.close()
print("debts in another currency: ok")
