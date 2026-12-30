"""What is left of an instalment purchase is the purchase less the money paid, whatever the term is
changed to and whatever happens to the payments. Run: python3 tests/instalment_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# 1200 Br in 12 payments, six of them made: the first by hand, without a record
FILL = """(() => {
  const cash = db.accounts[0].id;
  db.accounts.push({id:'card', name:'Card', group:'Overdrafts', cur:'BYN', limit:500000});
  const p = {id:'p', name:'Fridge', sum:120000, months:12, date:'2026-01-05', first:'2026-02-05', paid:{1:'r1'}};
  db.tx.push({id:'buy', date:'2026-01-05', t:1, type:1, acc:'card', cat:db.cats[0].id, amt:120000, byn:120000},
    {id:'r1', date:'2026-02-05', t:2, type:2, acc:cash, to:'card', amt:10000, toAmt:10000, byn:10000});
  for (let k = 2; k <= 6; k++) {
    db.tx.push({id:'t'+k, date:'2026-0'+(k+1)+'-05', t:k+2, type:2, acc:cash, to:'card', amt:10000, toAmt:10000, byn:10000});
    p.paid[k] = 't'+k;
  }
  db.accounts.at(-1).parts = [p];
  index(); save();
})(); 1"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate(FILL)

    PART = "db.accounts.find(a=>a.id==='card').parts[0]"
    state = lambda: g.evaluate(f"(s => [s.left, s.paidCount, s.rows.filter(r=>!r.paid).map(r=>r.sum)])(instalmentState({PART}))")
    debt = lambda: g.evaluate("-db.tx.reduce((s,x)=>s+(x.acc==='card'?-x.amt:0)+(x.to==='card'?x.toAmt:0),0)")
    assert state() == [60000, 6, [10000] * 6] and debt() == 60000

    def term(months):
        g.evaluate(f"partForm(db.accounts.find(a=>a.id==='card'), {PART})")
        g.locator("#sheet input[aria-label='Платежей всего']").fill(str(months))
        g.locator("#sheet button.main", has_text="Сохранить").click()

    # whatever the term, what is left to pay is the debt
    for months in (6, 3, 24, 12):
        term(months)
        left, paid, rows = state()
        assert left == debt() == sum(rows) == 60000 and paid == 6, (months, left, paid, rows)
    assert "Осталось выплатить" in g.inner_text("#sheet") and "600,00" in g.inner_text("#sheet")

    # a payment changed, then deleted
    g.evaluate("db.tx.find(x=>x.id==='t2').toAmt = 4000; index(); save(); 1")
    assert state()[0] == debt() == 66000
    g.evaluate("db.tx = db.tx.filter(x=>x.id!=='t3'); index(); save(); 1")
    assert state()[0] == debt() == 76000 and state()[1] == 5
    term(5)
    assert state()[0] == debt() == 76000

    # a payment without a record keeps its sum when the term changes
    g.evaluate(f"""db.tx = db.tx.filter(x=>x.id==='buy'); const q = {PART};
      Object.assign(q, {{months:12, paid:{{1:''}}}}); delete q.sums; index(); save(); 1""")
    assert state()[0] == 110000
    term(6)
    assert state() == [110000, 1, [22000] * 5]
    assert errors == [], errors
    g.close()
    b.close()
print("instalments: what is left follows the money paid: ok")
