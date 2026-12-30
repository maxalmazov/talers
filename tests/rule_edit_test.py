"""Editing a recurring rule keeps its schedule: no new debts in months already paid, the same day of
the month, the same weeks. Run: python3 tests/rule_edit_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# a rule, its dates before `paidTo` marked paid with records; returns the rule's id
MAKE = """([repeat, paidTo]) => {
  db.recurring = []; db.tx = [];
  const acc = db.accounts[0].id, cat = db.cats.find(c => c.type === 1).id;
  const r = addRule({name: 'Rent', type: 1, amount: 1000, acc, cat, remind: [], repeat});
  if (paidTo) for (const o of occurrences(repeat.start, paidTo)) confirm(o, expected(o), () => true);
  return r.id;
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-30T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)

    make = lambda repeat, paid=None: g.evaluate(MAKE, [repeat, paid])
    month = lambda start, **x: {"unit": "month", "every": 1, "start": start, **x}
    # apply a change to the rule, as the buttons of the form do
    def edit(rid, how, change="{}", when="today"):
        js = f"""(() => {{ const r = ruleById('{rid}'), x = {{...r, repeat: {{...r.repeat}}}};
          Object.assign(x, {change}); delete x.repeat.since;
          {"updateRule(r, x)" if how == "all" else f"splitRule(r, {when}, x)"}; save(); }})(); 1"""
        g.evaluate(js)
    days = lambda a, z: g.evaluate(f"occurrences('{a}','{z}').map(o => o.when)")
    late = lambda: g.evaluate("overdue().map(o => o.when)")
    amounts = lambda a, z: g.evaluate(f"occurrences('{a}','{z}').map(o => o.pay.amount)")

    # "the whole rule": twelve months paid on the 5th, the day changed to the 10th or the 1st
    for day in (10, 1):
        rid = make(month("2026-01-05"), "2026-12-30")
        assert late() == [] and len(days("2026-01-01", "2026-12-30")) == 12
        edit(rid, "all", f"{{repeat: {{...x.repeat, day: {{kind: 'day', day: {day}}}}}}}")
        assert late() == [], (day, late())
        d = f"{day:02}"
        assert days("2027-01-01", "2027-02-28") == [f"2027-01-{d}", f"2027-02-{d}"], days("2027-01-01", "2027-02-28")
        assert g.evaluate("occurrences('2026-01-01','2026-12-30').filter(o => o.status === 'completed').length") == 12

    # a month left unpaid before the last paid one stays unpaid on its old date
    rid = make(month("2026-09-05"), "2026-12-30")
    g.evaluate(f"delete ruleById('{rid}').occ['2026-10-05']; 1")
    edit(rid, "all", "{repeat: {...x.repeat, day: {kind: 'day', day: 10}}}")
    assert late() == ["2026-10-05"], late()

    # "from today": a new sum keeps the day
    rid = make(month("2026-01-05"), "2026-12-30")
    edit(rid, "future", "{amount: 2000}")
    assert days("2027-01-01", "2027-02-28") == ["2027-01-05", "2027-02-05"], days("2027-01-01", "2027-02-28")
    assert amounts("2027-01-01", "2027-02-28") == [2000, 2000] and late() == []

    # "from today": the 31st comes back after February
    rid = make(month("2026-01-31"), "2026-12-30")
    edit(rid, "future", "{amount: 2000}", "'2027-02-28'")
    assert days("2027-01-01", "2027-04-30") == ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]
    assert amounts("2027-01-01", "2027-03-31") == [1000, 2000, 2000]

    # "from today": every other week stays in the same weeks, also on another weekday
    two = {"unit": "week", "every": 2, "start": "2026-12-10", "weekday": 3}
    rid = make(two, "2026-12-29")
    edit(rid, "future", "{amount: 2000}")
    assert days("2027-01-01", "2027-01-31") == ["2027-01-07", "2027-01-21"], days("2027-01-01", "2027-01-31")
    rid = make(two, "2026-12-29")
    edit(rid, "future", "{repeat: {...x.repeat, weekday: 0}}")
    assert days("2027-01-01", "2027-01-31") == ["2027-01-04", "2027-01-18"], days("2027-01-01", "2027-01-31")
    assert late() == []

    # "from today": another day, the current month not paid yet gets its new date
    rid = make(month("2026-01-10"), "2026-12-29")
    edit(rid, "future", "{repeat: {...x.repeat, day: {kind: 'day', day: 5}}}")
    assert days("2027-01-01", "2027-02-28") == ["2027-01-05", "2027-02-05"], days("2027-01-01", "2027-02-28")
    assert late() == []

    # a number of payments is counted over the whole series
    rid = make(month("2026-07-05", count=8), "2026-12-30")
    edit(rid, "future", "{amount: 2000}")
    assert days("2027-01-01", "2027-12-31") == ["2027-01-05", "2027-02-05"], days("2027-01-01", "2027-12-31")

    # changing only the sum of the whole rule leaves overdue dates as they were
    rid = make(month("2026-10-05"))
    edit(rid, "all", "{amount: 2000}")
    assert late() == ["2026-10-05", "2026-11-05", "2026-12-05"]
    # the old part ends before the new one takes over
    rid = make(month("2026-01-05"), "2026-12-30")
    edit(rid, "future", "{amount: 2000}")
    assert g.evaluate(f"ruleById('{rid}').repeat.end") == "2027-01-04"
    assert errors == [], errors
    g.close()
    b.close()
print("rule edits keep the schedule: ok")
