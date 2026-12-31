"""Sums worked out by hand, on the places where a deliberate mistake passed the other tests: loan
payments and early repayment, the forecast, closing a loan, a period without interest and the gain
of investments on a past day. Run: python3 tests/by_hand_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
# a card with 1000.00 and a loan of 12 000.00 without interest, 1000.00 on the 5th from February
FILL = """(() => {
  db.accounts = [{id:'a', name:'Card', group:'Card', cur:'BYN'}, {id:'debt', name:'Debt', group:'Debt', cur:'BYN'}, {id:'u', name:'Dollars', group:'Card', cur:'USD'}];
  db.rates.USD = 3;
  db.cats = [{id:'i', name:'Interest', type:1, parent:''}, {id:'f', name:'Fines', type:1, parent:''}];
  db.tx = []; db.recurring = []; db.loans = [];
  index();
  const l = saveLoan({name:'Car', cur:'BYN', rates:[], kind:'annuity', fee:0, initialFee:0, acc:'debt',
    principal:1200000, rateBp:0, start:'2026-01-05', first:'2026-02-05', term:12, day:5});
  return l.id; })()"""
pay = lambda g, date, sum: g.evaluate(
    f"db.tx.push({{id:'p{date}', date:'{date}', t:1, type:2, acc:'a', to:'debt', amt:{sum}, toAmt:{sum}, byn:{sum}}}); index(); 1")
PLAN = "(() => { const l = loans()[0]; return loanState(l, balances(), loanBook()).plan.rows.slice(0, %d).map(r => [r.principal, r.extra]); })()"

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-10T12:00:00")
    g.add_init_script((ROOT / "tests/stub.js").read_text())
    g.goto((ROOT / "assets/index.html").as_uri()); g.wait_for_timeout(400)

    # 400.00 USD charged for 1000.00 BYN of principal, 200.00 of interest and a fine of 50.00: each in proportion
    loan = g.evaluate(FILL)
    assert g.evaluate(f"""saveLoanPay({{loan: loanById('{loan}'), date:'2026-12-05', acc:'u', body:100000, interest:20000,
        fine:5000, early:0, cat:'i', fineCat:'f', note:'', charged:40000}})""") == ""
    got = g.evaluate("db.tx.map(x => [x.type === 2 ? 'body' : x.cat, x.amt, x.toAmt || 0]).sort()")
    assert got == [["body", 32000, 100000], ["f", 1600, 0], ["i", 6400, 0]], got

    # paid ahead: 2500.00 in February and 1500.00 in April. The contract's principal is kept, the
    # surplus lowers what is due next
    g.evaluate(FILL); g.evaluate("loans()[0].earlyStrategy = 'ahead'; 1")
    pay(g, "2026-02-05", 250000); pay(g, "2026-04-05", 150000)
    got = g.evaluate(PLAN % 5)
    assert got == [[100000, 150000], [0, 0], [50000, 100000], [0, 0], [100000, 0]], got

    # a check on 1 December says 2000.00 is owed: what was paid that day is in it already
    for strategy, mark in (("term", "{as:'early', early:50000}"), ("ahead", None)):
        g.evaluate(FILL)
        g.evaluate(f"loans()[0].earlyStrategy = '{strategy}'; loans()[0].recon = [{{date:'2026-12-01', balance:200000}}]; 1")
        pay(g, "2026-12-01", 150000)
        if mark:
            g.evaluate(f"loans()[0].marks['p2026-12-01'] = {mark}; 1")
        got = g.evaluate(PLAN % 3)
        assert got == [[100000, 0], [100000, 0]], (strategy, got)

    # closing: with 60.00 of 12 000.00 still on the account the loan is not repaid
    g.evaluate(FILL)
    g.evaluate("db.tx.push({id:'out', date:'2026-01-05', t:1, type:2, acc:'debt', to:'a', amt:1200000, toAmt:1200000, byn:1200000}); index(); 1")
    pay(g, "2026-12-05", 1194000)
    assert not g.evaluate("repaid(loans()[0])")
    pay(g, "2026-12-06", 6000)
    assert g.evaluate("repaid(loans()[0])")

    # the forecast: three payments of 100.00 are overdue and count today, one more comes in January
    g.evaluate("""(() => { db.loans = []; db.tx = [{id:'in', date:'2026-10-01', t:1, type:0, acc:'a', amt:100000, byn:100000}]; index();
        addRule({name:'Rent', type:1, amount:10000, acc:'a', cat:'i', remind:[], repeat:{unit:'month', every:1, start:'2026-10-05'}}); })()""")
    got = g.evaluate("(() => { const b = forecast('2027-01-31').balance.a; return [b[0], b.at(-1)]; })()")
    assert got == [70000, 60000], got

    # a period without interest, statement on the 1st: 500.00 spent, 100.00 paid in on the statement
    # day (already in the statement) and 50.00 after it
    got = g.evaluate("""(() => { db.recurring = [];
        db.accounts = [{id:'o', name:'Limit', group:'Overdrafts', cur:'BYN', limit:100000, grace:{day:1, due:{kind:'days', n:20}}}];
        const r = (id, date, type, amt) => ({id, date, t:1, type, acc:'o', amt, byn:amt});
        db.tx = [r('s', '2026-11-20', 1, 50000), r('x', '2026-12-01', 0, 10000), r('y', '2026-12-05', 0, 5000)];
        index(); return graceNeeds(db.accounts[0]).map(n => [n.statement, n.due, n.sum]); })()""")
    assert got == [["2026-12-01", "2026-12-21", 35000]], got

    # the gain noted on a day counts from that very day
    got = g.evaluate("""(() => { const a = {id:'v', group:'Investments', cur:'BYN', hold:[{id:'h', name:'x', qty:1, cost:100, price:110, date:'2026-12-01'}],
        gains:[['2026-11-01', 100], ['2026-12-01', 500]]};
        return [gainThen(a, '2026-11-30'), gainThen(a, '2026-12-01')]; })()""")
    assert got == [100, 500], got
    # a correction of −100 $ worth −250.00 stays −250.00 when only its note changes, at another rate
    got = g.evaluate("""(() => { db.accounts = [{id:'u', name:'Dollars', group:'Card', cur:'USD'}]; db.rates.USD = 3.2;
        db.tx = [{id:'c', date:'2026-11-01', t:1, type:3, acc:'u', amt:-10000, byn:-25000, note:''}]; index();
        const f = entryDefaults({type:3}, db.tx[0]); f.note = 'checked';
        const done = saveEntry(f, 'c');
        return [done.error || '', db.tx[0].amt, db.tx[0].byn, db.tx[0].note]; })()""")
    assert got == ["", -10000, -25000, "checked"], got
    assert not errors, errors
    b.close()
print("sums by hand: ok")
