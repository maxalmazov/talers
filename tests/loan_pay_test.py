"""Loans on one account, transfers against the schedule, early repayments; windows pulled down;
the payment and loan forms: python3 tests/loan_pay_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
TOUCH = (ROOT / "tests/nav_test.py").read_text().split('TOUCH = """')[1].split('"""')[0]

DATA = {
    "v": 2, "rates": {"BYN": 1}, "budgets": {}, "drawerSeen": True,
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"},
                 {"id": "debt", "name": "Loans", "group": "Debt", "cur": "BYN"},
                 {"id": "car", "name": "Car loan", "group": "Debt", "cur": "BYN"}],
    "cats": [{"id": "int", "name": "interest", "type": 1, "parent": ""}, {"id": "pay", "name": "salary", "type": 0, "parent": ""}],
    "tx": [{"id": "in", "date": "2025-11-01", "t": 1, "type": 0, "acc": "card", "cat": "pay", "amt": 9000000, "byn": 9000000, "note": ""}],
}
LOAN = {"cur": "BYN", "rates": [], "kind": "annuity", "fee": 0, "initialFee": 0, "cat": "int"}


def swipe_down(g, sel, dist):
    b = g.locator(sel).bounding_box(); x, y = b["x"] + b["width"] / 2, b["y"] + 30
    h = g.locator(sel).element_handle()
    g.evaluate("([e,x,y]) => __touch('touchstart', e, x, y)", [h, x, y])
    for k in range(1, 7):
        g.evaluate("([e,x,y]) => __touch('touchmove', e, x, y)", [h, x, y + dist * k / 6])
    g.evaluate("([e,x,y]) => __touch('touchend', e, x, y)", [h, x, y + dist])
    g.wait_for_timeout(400)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 860}, has_touch=True, is_mobile=True)
    g = ctx.new_page()
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB + TOUCH)
    g.goto(URL); g.wait_for_timeout(500)
    g.evaluate("today < '2026-12-01' && (()=>{throw new Error('the test expects December 2026 or later')})()")

    # two loans on one account: a 12-month one paid around the 10th, a 24-month one around the 25th
    ids = g.evaluate("""([base]) => {
      const a = saveLoan({...base, name:'Cash loan', principal:1200000, rateBp:1200, start:'2026-01-10', first:'2026-02-10', term:12, day:10, acc:'debt'});
      const b = saveLoan({...base, name:'Phone', principal:600000, rateBp:1000, start:'2026-01-25', first:'2026-02-25', term:24, day:25, acc:'debt'});
      saveLoan({...base, name:'Car', principal:3000000, rateBp:900, start:'2026-01-05', first:'2026-02-05', term:36, day:5, acc:'car'});
      const tx = (id, date, amt, to='debt') => db.tx.push({id, date, t:1, type:2, acc:'card', to, amt, byn:amt, note:''});
      const ra = schedule(contractTerms(a)).rows, rb = schedule(contractTerms(b)).rows;
      for (let k = 0; k < 9; k++) {
        if (k === 5) continue;                                    // payment 6 of the first loan is missing
        const d = ra[k].date.slice(0, 8) + '09';                  // a day early
        tx('a' + (k + 1), d, ra[k].principal + (k === 2 ? -5000 : k === 3 ? 30000 : 0));
      }
      for (let k = 0; k < 10; k++) tx('b' + (k + 1), rb[k].date, rb[k].principal);
      tx('old', '2025-12-01', 10000);                             // before both loans: nobody's
      tx('c1', '2026-02-05', 80000, 'car');
      index(); save();
      return [a.id, b.id, ra.map(r => r.principal), rb.map(r => r.principal)];
    }""", [LOAN])
    A, B, ra, rb = ids
    book = g.evaluate("(() => { const k = loanBook(); return {by: Object.fromEntries([...k.by].map(([id, l]) => [id, l.map(p => [p.tx.id, p.how])])), loose: k.loose.map(x => x.id)} })()")
    mine = lambda lid: sorted(t for t, _ in book["by"][lid])
    assert mine(A) == sorted(["a1", "a2", "a3", "a4", "a5", "a7", "a8", "a9"]), mine(A)
    assert mine(B) == sorted("b" + str(k) for k in range(1, 11)), mine(B)
    assert book["loose"] == ["old"], book["loose"]
    assert all(h == "auto" for _, h in book["by"][A]), "shared account: matched"
    car = g.evaluate("db.loans[2].id")
    assert book["by"][car] == [["c1", "only"]], book["by"][car]

    # the schedule against the records
    rows = g.evaluate(f"paidSchedule(loanById('{A}')).map(r => [r.n, r.status, r.planned, r.paid])")
    st = {n: s for n, s, *_ in rows}
    assert [st[n] for n in (1, 2, 3, 4, 5, 6, 7, 8, 9)] == ["ok", "ok", "less", "more", "ok", "missed", "ok", "ok", "ok"], rows
    assert rows[3][3] - rows[3][2] == 30000, rows[3]
    # several loans on the account: the debt of each comes from its own payments
    paid_a = sum(ra[k] for k in range(9) if k != 5) - 5000 + 30000
    s = g.evaluate(f"(() => {{ const s = loanState(loanById('{A}')); return [s.owedFrom, s.owed] }})()")
    assert s == ["records", 1200000 - paid_a], (s, 1200000 - paid_a)

    # on the screen: mark the extra 300 of payment 4 as an early repayment
    g.evaluate(f"S.tab='loans';S.loan='{A}';draw()")
    assert g.locator("main .paid-table tr").count() == 9, "the last 8 and a header"
    g.click("main button:has-text('Все платежи')")
    assert g.locator("main .paid-table tr.st-more").count() == 1 and g.locator("main .paid-table tr.st-missed").count() == 3
    interest0 = g.evaluate(f"loanState(loanById('{A}')).plan.interest")
    g.locator("main .paid-table tr.st-more").click()
    g.click("#sheet .main"); g.wait_for_timeout(200)
    assert g.evaluate(f"loanById('{A}').marks.a4") == {"as": "early", "early": 30000}
    assert g.evaluate(f"actualExtra(loanById('{A}'))") == {"strategy": "term", "once": [{"n": 4, "amount": 30000}]}
    assert g.evaluate(f"paidSchedule(loanById('{A}'))[3].status") == "ok", "the rest is the regular payment"
    interest1 = g.evaluate(f"loanState(loanById('{A}')).plan.interest")
    assert interest1 < interest0, (interest0, interest1)
    assert g.locator("main .paid-early").count() == 1
    # the payment-strategy option changes the plan after an early repayment
    g.evaluate(f"loanById('{A}').earlyStrategy='payment';save()")
    rows_p = g.evaluate(f"loanState(loanById('{A}')).plan.rows.map(r=>r.payment)")
    assert len(rows_p) == 12 and rows_p[5] < rows_p[2], rows_p
    g.evaluate(f"loanById('{A}').earlyStrategy='term';save()")
    # scenarios are compared on top of what was really paid early
    g.evaluate(f"saveScenario(loanById('{A}'),{{name:'x',strategy:'term',regular:[],once:[{{month:'2026-12',amount:10000}}],rates:[]}});save()")
    cmp = g.evaluate(f"loanComparison(loanById('{A}')).map(c=>c.schedule.extra)")
    assert cmp == [30000, 40000], cmp

    # a transfer moved to the other loan; one that is not a loan payment at all
    g.evaluate(f"draw()")
    g.locator("main .paid-table tr").nth(1).click()
    g.click("#sheet button:has-text('Это «Phone»')"); g.wait_for_timeout(200)
    k = g.evaluate("(() => { const k = loanBook(); return [k.by.get(db.loans[0].id).map(p=>p.tx.id), k.by.get(db.loans[1].id).some(p=>p.tx.id==='a1' && p.how==='mark')] })()")
    assert "a1" not in k[0] and k[1], k
    g.evaluate(f"markPayment(loanById('{B}'), 'b2', 'not'); markPayment(loanById('{A}'), 'b2', 'not'); save(); draw()")
    assert "b2" in g.evaluate("loanBook().loose.map(x=>x.id)")
    assert g.locator("main .paid-tx").count() >= 1, "transfers without a loan are listed"
    g.locator("main .paid-tx", has_text="25.03.2026").locator("button:has-text('Это платёж')").click(); g.wait_for_timeout(200)
    assert "b2" not in g.evaluate("loanBook().loose.map(x=>x.id)")

    # one loan on its own account: the account balance is the debt, as before
    assert g.evaluate(f"loanState(loanById('{car}')).owedFrom") == "account"
    # everything survives a restart
    marks = g.evaluate("JSON.stringify(db.loans.map(l=>l.marks))")
    g.reload(); g.wait_for_timeout(500)
    assert g.evaluate("JSON.stringify(db.loans.map(l=>l.marks))") == marks

    # windows go away when pulled down far enough, and stay when pulled a little
    g.evaluate(f"S.tab='loans';S.loan='{A}';draw()")
    g.click("main button:has-text('Сценарий')"); g.wait_for_timeout(300)
    swipe_down(g, "#sheet", 40)
    assert g.evaluate("$('shade').hidden") is False, "a short pull springs back"
    swipe_down(g, "#sheet", 260)
    assert g.evaluate("$('shade').hidden") is True, "a long pull closes it"
    g.evaluate("confirmBox('x?', () => {})"); g.wait_for_timeout(200)
    swipe_down(g, "#popbox", 260)
    assert g.evaluate("$('pop').hidden") is True

    # the loan form says what each number is
    g.click("main button:has-text('Изменить')"); g.wait_for_timeout(300)
    labels = g.locator("#sheet label.field small").all_inner_texts()
    for name in ("Сумма кредита", "Ставка, % годовых", "Срок, месяцев", "День платежа", "Первый платёж"):
        assert name in labels, labels
    assert "После досрочного погашения" in g.inner_text("#sheet")
    g.evaluate("closeSheet()")

    # the recurring payment form: no "null", every variant
    g.evaluate("S.tab='payments';S.payView='rules';draw()")
    g.click("text=＋ Регулярный платёж")
    g.locator("#sheet button.pick").nth(2).click(); g.locator("#pop .options button", has_text="Свой интервал").click()
    g.locator("#sheet button.pick").nth(3).click(); g.locator("#pop .options button", has_text="месяцев").click()
    g.locator("#sheet button.pick").nth(4).click(); g.locator("#pop .options button", has_text="День недели").click()
    text = g.inner_text("#sheet")
    assert "null" not in text and "undefined" not in text, text
    assert g.locator("#sheet .pay-inline input").count() == 1 and g.locator("#sheet .form-two .pick").count() == 2
    g.fill("#sheet .pay-add input", "14"); g.click("#sheet .pay-add button")
    assert g.locator("#sheet .chip.on", has_text="за 14 дн.").count() == 1
    assert errors == [], errors
    print("loan payments, pulling windows down, forms: ok")
