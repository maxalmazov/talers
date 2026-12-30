"""A recurring rule works again after "pause, archive, restore", and deleting all records does not
turn past payments into debts. Run: python3 tests/pause_reset_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# a monthly rule with three paid months, an instalment purchase and a deposit with a received payout
FILL = """(() => {
  const acc = db.accounts[0].id, cat = db.cats.find(c => c.type === 1).id;
  const r = addRule({name: 'Rent', type: 1, amount: 1000, acc, cat, remind: [],
    repeat: {unit: 'month', every: 1, start: '2026-10-05'}});
  for (const o of occurrences('2026-10-01', '2026-12-30')) confirm(o, expected(o), () => true);
  db.accounts.push({id:'card', name:'Card', group:'Overdrafts', cur:'BYN', limit:500000,
    parts: [{id:'p', name:'Fridge', sum:120000, months:12, date:'2026-10-05', first:'2026-11-05', paid:{1:'i1', 2:''}}]});
  db.accounts.push({id:'dep', name:'Deposit', group:'Savings', cur:'BYN',
    deposit: {rate: 10, start: '2026-10-01', pay: 'add', got: {'2026-11-01': 'i2'}}});
  db.tx.push({id:'i1', date:'2026-11-05', t:1, type:2, acc, to:'card', amt:7000, toAmt:7000, byn:7000},
    {id:'i2', date:'2026-11-01', t:2, type:0, acc:'dep', amt:500, byn:500});
  index(); save();
  return r.id;
})()"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-30T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    rid = g.evaluate(FILL)
    rule = f"ruleById('{rid}')"
    late = lambda: g.evaluate("overdue().map(o => o.when)")
    ahead = lambda: g.evaluate("occurrences('2027-01-01','2027-02-28').map(o => o.status)")

    # pause, to the archive, back from the archive
    g.evaluate(f"const r = {rule}; pause(r); r.pauses[0].from = '2026-12-10'; archive(r, true); archive(r, false); save(); 1")
    assert g.evaluate(f"{rule}.status") == "active" and ahead() == ["upcoming", "upcoming"], ahead()
    assert g.evaluate(f"{rule}.pauses") == [{"from": "2026-12-10", "to": "2026-12-29"}]
    # a rule left stuck by the old version works again, with nothing overdue
    g.evaluate(f"{rule}.pauses = [{{from: '2026-12-01'}}]; 1")
    assert ahead() == ["upcoming", "upcoming"] and late() == [], (ahead(), late())
    g.evaluate("save(); 1")

    # only the records are deleted
    g.evaluate("resetRecords(false); 1"); g.wait_for_timeout(900)
    assert g.evaluate("db.tx.length") == 0
    assert late() == [], late()
    assert g.evaluate("occurrences('2026-10-01','2026-11-30').map(o => o.status)") == ["completed", "completed"]
    part = "db.accounts.find(a => a.id === 'card').parts[0]"
    state = g.evaluate(f"(s => [s.paidCount, s.left])(instalmentState({part}))")
    assert state == [2, 120000 - 7000 - 10000], state
    assert g.evaluate("db.accounts.find(a => a.id === 'dep').deposit.got") == {"2026-11-01": ""}
    # such a payment can still be taken back
    assert g.evaluate("reopen(occurrences('2026-10-05','2026-10-05')[0])") == ""
    assert late() == ["2026-10-05"]
    assert errors == [], errors
    g.close()
    b.close()
print("pause, archive and record reset keep the schedule: ok")
