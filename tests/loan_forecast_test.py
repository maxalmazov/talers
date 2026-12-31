"""Loan payments are in the forecast, the planned total and the reminders: only those not made yet,
and once when a recurring payment stands for the loan. Run: python3 tests/loan_forecast_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# 10 000 Br in cash, a loan of 12 000 Br paid on the 5th from January
FILL = """(() => {
  const cash = db.accounts[0].id;
  db.accounts.push({id:'debt', name:'Loan debt', group:'Debt', cur:'BYN'});
  db.tx = [{id:'in', date:'2026-12-01', t:1, type:0, acc:cash, amt:1000000, byn:1000000}];
  const l = saveLoan({name:'Car', cur:'BYN', rates:[], kind:'annuity', fee:0, initialFee:0, acc:'debt',
    principal:1200000, rateBp:1200, start:'2026-12-05', first:'2027-01-05', term:12, day:5});
  index(); save();
  return [cash, l.id, schedule(contractTerms(l)).rows.map(r => [r.total, r.principal])];
})()"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2027-01-01T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    cash, loan, rows = g.evaluate(FILL)
    one, two = rows[0][0], rows[1][0]
    left = lambda: g.evaluate(f"forecast('2027-02-28').balance['{cash}'].at(-1)")
    told = lambda late: g.evaluate(f"""reminders().filter(r => r.id.endsWith('|late') === {str(late).lower()})
        .map(r => [r.title, r.at]).filter(r => r[1] < '2027-02-28')""")
    reminded = lambda: told(False)
    money = lambda v: f"{v // 100:,}".replace(",", " ") + f",{v % 100:02}"

    def total():
        g.evaluate("S.tab='payments'; S.payView='agenda'; draw(); 1")
        g.wait_for_timeout(100)
        text = g.inner_text("#view").replace("\xa0", " ")
        return next(l for l in text.split("\n") if l.startswith("Итого по плану")).split("\t")[1]

    assert left() == 1000000 - one - two, left()
    assert total().startswith("−" + money(one)), total()
    assert reminded() == [["Car", "2027-01-04"], ["Car", "2027-02-04"]], reminded()
    # each is told once more the day after it, should it stay unpaid
    assert told(True) == [["Car", "2027-01-06"], ["Car", "2027-02-06"]], told(True)

    # a recurring payment for the same loan, linked by the account it pays into: counted once
    for link in ("to: 'debt'", "to: 'debt', loan: '%s'" % loan):
        g.evaluate(f"""db.recurring = []; addRule({{name:'Car loan', type:2, amount:{one}, acc:'{cash}', {link}, remind:[0],
            repeat:{{unit:'month', every:1, start:'2027-01-05'}}}}); save(); 1""")
        assert left() == 1000000 - 2 * one, left()
        assert total().startswith("−" + money(one)), total()
        assert reminded() == [["Car loan", "2027-01-05"], ["Car loan", "2027-02-05"]], reminded()
        assert told(True) == [["Car loan", "2027-01-06"], ["Car loan", "2027-02-06"]], told(True)
    g.evaluate("db.recurring = []; save(); 1")

    # the first payment made a few days early: no longer expected
    g.evaluate(f"""db.tx.push({{id:'p1', date:'2027-01-01', t:2, type:2, acc:'{cash}', to:'debt', amt:{rows[0][1]},
        toAmt:{rows[0][1]}, byn:{rows[0][1]}, note:''}}); index(); save(); 1""")
    assert left() == 1000000 - rows[0][1] - two, left()
    assert total().startswith("+0") or total().startswith("−0") or total().startswith("+ 0"), total()
    assert reminded() == [["Car", "2027-02-04"]], reminded()
    assert told(True) == [["Car", "2027-02-06"]], told(True)

    # a missed month is overdue: in the forecast from today and told under the balance
    g.clock.set_fixed_time("2027-03-10T12:00:00")
    g.evaluate("refreshDay()")
    missed = two + rows[2][0]
    assert g.evaluate("forecast('2027-03-31').balance[db.accounts[0].id].at(-1)") == 1000000 - rows[0][1] - missed
    assert g.evaluate("pending(db.accounts).overdue") != 0
    assert errors == [], errors
    g.close()
    b.close()
print("loans in the forecast, the total and the reminders: ok")
