"""Loans on one account, transfers against the schedule, early repayments, the record form;
recurring payments against the records; windows pulled down; the payment and loan forms: python3 tests/loan_pay_test.py"""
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
    assert "b2" in g.evaluate("loanBook().rejected.map(x=>x.id)"), "no loan of the account: turned down"
    g.evaluate(f"markPayment(loanById('{B}'), 'b2', 'own'); save()")
    assert "b2" not in g.evaluate("loanBook().rejected.map(x=>x.id)")

    # transfers nobody took: turn down, then apply from the turned-down list
    assert g.evaluate("loanBook().loose.map(x=>x.id)") == ["old"]
    g.evaluate(f"S.tab='loans';S.loan='{A}';draw()")
    g.locator("main .paid-tx", has_text="01.12.2025").locator("button:has-text('Отклонить')").click()
    k = g.evaluate("(() => { const k = loanBook(); return [k.loose.map(x=>x.id), k.rejected.map(x=>x.id)] })()")
    assert k == [[], ["old"]], k
    g.click("main details summary:has-text('Отклонённые')")
    g.locator("main details .paid-tx").locator("button:has-text('Применить: «Phone»')").click()
    assert g.evaluate(f"loanBook().by.get('{B}').some(p => p.tx.id === 'old')")

    # the record form: a transfer marked as a loan payment goes to the loan's account
    g.evaluate("openEntry(null, {type: 2})"); g.wait_for_timeout(300)
    g.evaluate("S.form.amt='150'; draw()")
    g.click("main .entry-loan label.check:has-text('Перевод по кредиту') input")
    assert g.evaluate("S.form.to") == "debt" and g.evaluate("S.form.loan") == A
    g.locator("main .entry-loan .pick").click(); g.locator("#pop .options button", has_text="Phone").click()
    g.click("main .entry-loan label.check:has-text('Досрочное погашение') input")
    g.click("main .actions .main"); g.wait_for_timeout(200)
    new = g.evaluate("db.tx[db.tx.length-1]")
    assert new["to"] == "debt" and g.evaluate(f"loanById('{B}').marks[{json.dumps(new['id'])}]") == {"as": "early"}
    assert g.evaluate(f"txLoan(db.tx[db.tx.length-1]).loan.id") == B
    # editing it shows the loan; unticking says it is no loan payment
    g.evaluate("openEntry(db.tx[db.tx.length-1])"); g.wait_for_timeout(300)
    assert g.evaluate("S.form.loan") == B and g.evaluate("S.form.loanEarly") is True
    g.click("main .entry-loan label.check:has-text('Перевод по кредиту') input")
    g.click("main .actions .main"); g.wait_for_timeout(200)
    assert g.evaluate("txLoan(db.tx[db.tx.length-1])") is None
    assert new["id"] in g.evaluate("loanBook().rejected.map(x=>x.id)")

    # paid "by" a day: every transfer of the period counts for that payment
    g.evaluate(f"loanById('{A}').due='by'; db.tx.push({{id:'late', date:'2026-07-11', t:1, type:2, acc:'card', to:'debt', amt:100, byn:100}}); index(); save()")
    g.evaluate(f"markPayment(loanById('{A}'), 'late', 'own'); save()")
    slot = g.evaluate(f"(() => {{ const l = loanById('{A}'); const r = paidSchedule(l); return r.find(x => x.payments.some(p => p.tx.id==='late')).date }})()")
    assert slot == "2026-08-10", slot
    g.evaluate(f"loanById('{A}').due='day'; save()")
    slot = g.evaluate(f"(() => {{ const l = loanById('{A}'); const r = paidSchedule(l); return r.find(x => x.payments.some(p => p.tx.id==='late')).date }})()")
    assert slot == "2026-07-10", slot

    # checks against the real debt can be deleted: back to the one before, then to the contract
    car_l = f"loanById('{car}')"
    g.evaluate(f"reconcile({car_l}, 2500000, '2026-06-01', 'typed'); reconcile({car_l}, 2000000, '2026-10-01', 'typed'); save()")
    first = lambda: g.evaluate(f"loanState({car_l}).plan.rows[0].begin")
    assert first() == 2000000
    g.evaluate(f"S.tab='loans';S.loan='{car}';draw()")
    g.click("main button:has-text('Сверить с фактом')"); g.wait_for_timeout(200)
    g.locator("#sheet details .row.item").nth(0).locator(".line-x").click(); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate(f"{car_l}.recon.map(r=>r.date)") == ["2026-06-01"] and first() == 2500000
    assert g.is_visible("#sheet details .row.item"), "the window stays open with the rest"
    g.locator("#sheet details .row.item").nth(0).locator(".line-x").click(); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate(f"{car_l}.recon.length") == 0 and first() == 3000000, "the contract again"
    g.evaluate("closeSheet()")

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
    # recurring payments against the records: suggest, link without a new record, say no
    g.evaluate("""(() => {
      db.cats.push({id:'rent', name:'rent', type:1, parent:''});
      addRule({name:'Rent', type:1, amount:50000, acc:'card', cat:'rent', repeat:{unit:'month', every:1, start:'2026-10-05'}, remind:[]});
      db.tx.push({id:'r1', date:'2026-10-06', t:1, type:1, acc:'card', cat:'rent', amt:50000, byn:50000, note:''});
      db.tx.push({id:'r2', date:'2026-11-04', t:1, type:1, acc:'card', cat:'rent', amt:49000, byn:49000, note:''});
      db.tx.push({id:'r3', date:'2026-11-20', t:1, type:1, acc:'card', cat:'rent', amt:50000, byn:50000, note:''});
      index(); save(); closeSheet(); S.tab='payments'; S.payView='agenda'; draw(); })()""")
    pairs = g.evaluate("matchSuggestions().map(p => [p.o.date, p.x.id])")
    assert pairs == [["2026-10-05", "r1"], ["2026-11-05", "r2"]], pairs
    n = g.evaluate("db.tx.length")
    g.click("main button.pay-check"); g.wait_for_timeout(200)
    g.locator("#sheet .pay-pair").nth(1).locator("button:has-text('Не то')").click(); g.wait_for_timeout(200)
    g.locator("#sheet .pay-pair").nth(0).locator("button:has-text('Связать')").click(); g.wait_for_timeout(200)
    assert g.evaluate("db.tx.length") == n, "linking makes no record"
    oc = g.evaluate("occurrences('2026-10-05','2026-11-05').map(o=>[o.date,o.status,o.tx&&o.tx.id])")
    assert oc == [["2026-10-05", "completed", "r1"], ["2026-11-05", "overdue", None]], oc
    assert g.evaluate("matchSuggestions().length") == 0, "a rejected record is not offered again"
    # deleting a rule from the list keeps its records
    g.evaluate("S.payView='rules';draw()")
    g.locator("main .pay-row", has_text="Rent").locator(".line-x").click(); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate("rules().some(r=>r.name==='Rent')") is False and g.evaluate("db.tx.some(x=>x.id==='r1')")
    assert errors == [], errors
    print("loan payments, pulling windows down, forms: ok")
