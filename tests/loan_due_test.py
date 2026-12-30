"""Payments knows what was paid towards a loan: paid rows are no longer expected, a missed or short
one is overdue. Run: python3 tests/loan_due_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# payments on the 5th from September: paid, missed, half paid, 3 days early, on the day
FILL = """(() => {
  db.accounts.push({id:'debt', name:'Loan debt', group:'Debt', cur:'BYN'});
  const l = saveLoan({name:'Car', cur:'BYN', rates:[], kind:'annuity', fee:0, initialFee:0, acc:'debt',
    principal:1200000, rateBp:1200, start:'2026-08-05', first:'2026-09-05', term:12, day:5});
  const rows = schedule(contractTerms(l)).rows;
  [[0, '2026-09-05', 1], [2, '2026-11-05', 0.5], [3, '2026-12-02', 1], [4, '2027-01-05', 1]].forEach(([k, date, part], i) =>
    db.tx.push({id:'p'+i, date, t:i+1, type:2, acc:db.accounts[0].id, to:'debt',
      amt:Math.round(rows[k].principal * part), toAmt:Math.round(rows[k].principal * part), byn:Math.round(rows[k].principal * part), note:''}));
  index(); save();
})(); 1"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2027-01-05T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate(FILL)

    rows = g.evaluate("plannedDays('2026-09-01', '2027-02-28').map(x => [x.date, x.done ? 'paid' : x.late ? 'late' : 'due'])")
    assert rows == [["2026-09-05", "paid"], ["2026-10-05", "late"], ["2026-11-05", "late"],
                    ["2026-12-05", "paid"], ["2027-01-05", "paid"], ["2027-02-05", "due"]], rows
    g.evaluate("S.tab='payments'; S.payView='agenda'; S.payRange=30; draw(); 1")
    g.wait_for_timeout(100)
    text = g.inner_text("#view").replace("\xa0", " ")
    # the two unpaid ones are listed as overdue, the paid ones are not listed
    card = text.split("По счетам, кредитам и долгам")[1]
    assert card.count("Car") == 2 and card.count("просрочен") == 2, card  # within the 30 days nothing else is due
    g.evaluate("S.payView='week'; S.payWeek='2026-12-05'; draw(); 1")
    assert "Внесён" in g.inner_text("#view")
    assert errors == [], errors
    g.close()
    b.close()
print("loan payments in Payments: ok")
