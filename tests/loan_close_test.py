"""Closing a repaid loan and its totals, penalties, principal paid towards the next payments: python3 tests/loan_close_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
CLOCK = (ROOT / "tests/loan_interest_test.py").read_text().split('CLOCK = "')[1].split('\\n"\n')[0]
DATA = {
    "v": 2, "rates": {"BYN": 1}, "budgets": {}, "drawerSeen": True, "lastAcc": "card",
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"},
                 {"id": "tel", "name": "Phone debt", "group": "Debt", "cur": "BYN"}, {"id": "home", "name": "Home debt", "group": "Debt", "cur": "BYN"}],
    "cats": [{"id": "int", "name": "interest", "type": 1, "parent": ""}, {"id": "pen", "name": "penalties", "type": 1, "parent": ""}],
    "tx": [{"id": "o1", "date": "2026-01-15", "t": 1, "type": 3, "acc": "tel", "amt": -240000, "byn": -240000, "note": ""},
           {"id": "o2", "date": "2026-01-10", "t": 1, "type": 3, "acc": "home", "amt": -1200000, "byn": -1200000, "note": ""}],
}
LOAN = {"cur": "BYN", "rates": [], "kind": "annuity", "fee": 0, "initialFee": 0, "cat": "int"}

with sync_playwright() as p:
    g = p.chromium.launch().new_context(viewport={"width": 390, "height": 860}, has_touch=True, is_mobile=True).new_page()
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(CLOCK + f"\nwindow.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB)
    g.goto(URL); g.wait_for_timeout(500)
    # a year's loan repaid in 8 payments: the 3rd twelve days late with a penalty, the 5th with 300 repaid early, the 8th all that was left
    T, H, base, paid = g.evaluate("""([base]) => {
      const a = saveLoan({...base, name:'Phone', principal:240000, rateBp:1200, start:'2026-01-15', first:'2026-02-15', term:12, day:15, acc:'tel'});
      const h = saveLoan({...base, name:'Home', principal:1200000, rateBp:1200, start:'2026-01-10', first:'2026-02-10', term:12, day:10, acc:'home', earlyStrategy:'ahead'});
      const rows = schedule(contractTerms(a)).rows; let left = 240000; const out = [];
      for (let k = 0; k < 8; k++) {
        const date = k === 2 ? '2026-04-27' : rows[k].date, interest = Math.round(left * 0.01),
          body = k === 7 ? left : rows[k].payment - interest + (k === 4 ? 30000 : 0);
        const why = saveLoanPay({loan:a, date, acc:'card', body, interest, early: k === 4 ? 30000 : 0, cat:'int', note:'', fine: k === 2 ? 1250 : 0, fineCat:'pen'});
        if (why) throw new Error(why);
        left -= body; out.push([body, interest]);
      }
      save(); draw(); return [a.id, h.id, rows.map(r => [r.principal, r.interest]), out];
    }""", [LOAN])
    tel, home = f"loanById('{T}')", f"loanById('{H}')"

    # the penalty: a third record of the payment, never counted as interest
    fine = g.evaluate("db.tx.find(x => x.cat === 'pen')")
    assert fine["amt"] == 1250 and len(g.evaluate(f"payPartners(db.tx.find(x => x.id === '{fine['id']}'))")) == 2 and g.evaluate(f"{tel}.marks['{fine['id']}']") == {"as": "fine"}
    assert g.evaluate(f"interestPaid({tel}, '2026')") == sum(i for _, i in paid)

    # repaid: the screen offers to close it
    g.evaluate(f"S.tab='loans';S.loan='{T}';draw()")
    assert "Похоже, кредит выплачен" in g.inner_text("main")
    g.click("main button.main:has-text('Закрыть кредит')"); g.wait_for_timeout(100)
    assert g.input_value("#sheet input[type=date]") == "2026-09-15", "the last payment"
    assert "осталось" not in g.inner_text("#sheet")
    g.click("#sheet button.main"); g.wait_for_timeout(150)
    assert g.evaluate(f"{tel}.closed") == {"date": "2026-09-15", "at": "2026-12-24"}
    r = g.evaluate(f"loanReport({tel})")
    assert r["contract"]["principal"] == 240000 and r["contract"]["interest"] == sum(i for _, i in base) and r["contract"]["months"] == 12
    f = r["fact"]; assert (f["principal"], f["interest"], f["fines"], f["months"], f["last"]) == (240000, sum(i for _, i in paid), 1250, 8, "2026-09-15"), f
    assert f["total"] == f["principal"] + f["interest"] + f["fines"]
    assert r["spared"]["months"] == 4 and r["whole"] and r["due"] == r["covered"] == 8 and (r["early"], r["earlyTimes"]) == (30000, 1)
    assert (r["late"], r["lateMost"], r["missed"]) == (1, 12, 0), r
    # the records follow the model exactly here, so the estimate is the real difference
    assert abs(r["saved"] - (r["contract"]["interest"] - f["interest"])) <= 8, (r["saved"], r["contract"]["interest"] - f["interest"])
    t = g.inner_text("main")
    for w in ("Итоги", "По договору", "Штрафы и пени", "12,50", "+12 дн.", "не понадобились", "Закрыт раньше срока", "на 4 мес."): assert w.lower() in t.lower(), (w, t)
    assert "null" not in t and "undefined" not in t and "NaN" not in t
    assert g.evaluate("document.documentElement.scrollWidth <= innerWidth"), "no sideways scrolling"

    # out of the active ones: list, calendar, home, record form; the payments stay its own
    g.evaluate("S.loan='';draw()"); t = g.inner_text("main")
    assert "Закрытые кредиты · 1" in t and t.index("Home") < t.index("Закрытые") < t.index("Phone")
    assert g.evaluate("payableLoans().map(l=>l.name)") == ["Home"] and "Phone" not in g.evaluate("loansBlock().textContent")
    g.evaluate("S.tab='payments';S.payView='month';S.payMonth='2026-10';S.payDay='2026-10-15';draw()"); assert "Phone" not in g.inner_text("main")
    # changing an old record of it does not lose its mark
    body = g.evaluate("db.tx.find(x => x.to === 'tel' && x.date === '2026-06-15')"); early = g.evaluate(f"{tel}.marks['{body['id']}']")
    assert early == {"as": "early", "early": 30000}
    g.evaluate(f"openEntry(db.tx.find(x => x.id === '{body['id']}'))"); g.wait_for_timeout(200); g.evaluate("S.form.note='x'"); g.click("main .actions .main")
    assert g.evaluate(f"{tel}.marks['{body['id']}']") == early
    # a later expense in the shared category is the open loan's
    g.evaluate("db.tx.push({id:'late',date:'2026-11-10',t:9,type:1,acc:'card',cat:'int',amt:100,byn:100,note:''});index();save()")
    assert g.evaluate("txLoan(db.tx.find(x=>x.id==='late')).loan.name") == "Home"
    g.evaluate("db.tx=db.tx.filter(x=>x.id!=='late');index();save()")
    # an incomplete record of interest: said so, the saving is the estimate
    gone = g.evaluate("db.tx.filter(x=>x.cat==='int').slice(0,3)"); g.evaluate(f"db.tx=db.tx.filter(x=>!{json.dumps([x['id'] for x in gone])}.includes(x.id));index();S.tab='loans';S.loan='{T}';draw()")
    assert "Проценты записаны для 5 платежей из 8" in g.inner_text("main") and g.evaluate(f"loanReport({tel}).saved") == r["saved"]
    g.evaluate(f"db.tx.push(...{json.dumps(gone)});index();save()")
    # it survives a restart and can be reopened
    g.reload(); g.wait_for_timeout(500); assert g.evaluate(f"loanReport({tel})") == r
    g.evaluate(f"S.tab='loans';S.loan='{T}';draw()"); g.click("main button:has-text('Вернуть в активные')")
    assert g.evaluate(f"{tel}.closed === undefined && openLoans().length") == 2
    # an unpaid one warns
    g.evaluate(f"S.loan='{H}';draw()"); assert "Похоже" not in g.inner_text("main")
    g.click("main button:has-text('Закрыть кредит')"); assert "По записям ещё осталось" in g.inner_text("#sheet"); g.evaluate("closeSheet()")

    # towards the next payments: double principal in one month, only interest in the next
    rows = g.evaluate(f"schedule(contractTerms({home})).rows"); P = [x["principal"] for x in rows]
    pay = lambda k, body: g.evaluate("([id, k, body]) => { const l = loanById(id), r = schedule(contractTerms(l)).rows[k]; return saveLoanPay({loan:l, date:r.date, acc:'card', body, interest:r.interest, early:0, cat:'int', note:''}) }", [H, k, body])
    for k in range(8): assert pay(k, P[k]) == ""
    assert pay(8, P[8] + P[9]) == ""   # 10.10 pays for November too
    plan = g.evaluate(f"loanState({home}).plan.rows"); assert [plan[k]["principal"] for k in (8, 9, 10, 11)] == [P[8], 0, P[10], P[11]], plan[8:]
    assert plan[9]["total"] == plan[9]["interest"] < rows[9]["interest"], "interest on what is really owed"
    st = {x["n"]: (x["status"], x["planned"], x["early"]) for x in g.evaluate(f"paidSchedule({home})")}
    assert st[9] == ("ok", P[8], P[9]) and st[10] == ("ok", 0, 0), st
    assert g.evaluate(f"plannedSplit({home}, '2026-11-10')") == {"date": "2026-11-10", "body": 0, "interest": plan[9]["interest"]}
    # a check of the debt keeps the principal of the contract
    g.evaluate(f"reconcile({home}, {rows[9]['end']}, '2026-10-20', 'typed');save()")
    left = g.evaluate(f"loanState({home}).plan.rows.map(r=>[r.date,r.principal])"); assert left == [["2026-11-10", 0], ["2026-12-10", P[10]], ["2027-01-10", P[11]]], left
    # the window says where the surplus goes
    g.evaluate(f"loanPaySheet({{loan:'{H}', date:'2026-12-10'}})"); g.wait_for_timeout(100)
    assert g.input_value("#sheet input[data-part=body]") == str(P[10] / 100).replace(".", ",").removesuffix(",0")
    g.fill("#sheet input[data-part=body]", "2000"); assert g.input_value("#sheet input[data-part=interest]") not in ("0", ""), "more principal than the whole payment: the interest stays"
    assert "пойдёт в счёт следующих" in g.inner_text("#sheet") and not g.is_visible("#sheet input[data-part=early]")
    g.click("#sheet button:has-text('Штраф за просрочку')"); g.fill("#sheet input[data-part=fine]", "3,5"); assert "штраф 3,50" in g.inner_text("#sheet")
    g.click("#sheet button.main"); g.wait_for_timeout(100)
    assert g.evaluate(f"interestBook().by.get('{H}').filter(p=>p.fine).map(p=>p.amount)") == [350]
    # the setting is in the loan's form
    g.evaluate("closeSheet()"); g.click("main button:has-text('Изменить')"); g.wait_for_timeout(100)
    assert "В счёт следующих платежей: их тело уже оплачено" in g.inner_text("#sheet")
    g.locator("#sheet button.main").click(); assert g.evaluate(f"{home}.earlyStrategy") == "ahead"
    # scenarios are deleted from the list, whatever state the loan is in
    g.evaluate(f"""(() => {{ const l = {home}; for (const n of ['A','B','C','D']) saveScenario(l, {{name:n, strategy:'term', regular:[{{from:'2026-12', amount:10000}}], once:[], rates:[]}}); save(); S.tab='loans'; S.loan='{H}'; draw(); }})()""")
    names = lambda: g.evaluate(f"{home}.scenarios.map(s=>s.name)"); gone = lambda n: g.locator("main .scen-row", has_text=n).locator("button:has-text('Удалить')").click()
    gone("A"); g.click("#pop button:has-text('Отмена')"); assert names() == ["A", "B", "C", "D"]
    gone("A"); g.click("#pop button.main"); g.wait_for_timeout(100); assert names() == ["B", "C", "D"] and g.locator("main .scen-row").count() == 3
    # from the form, also when the loan was replaced meanwhile by a change from another device
    g.locator("main .scen-row", has_text="B").locator("button:has-text('Изменить')").click()
    g.evaluate("db.loans = JSON.parse(JSON.stringify(db.loans))"); g.click("#sheet button:has-text('Удалить сценарий')"); g.click("#pop button.main"); g.wait_for_timeout(100)
    assert names() == ["C", "D"] and not g.is_visible("#sheet")
    # one that cannot be worked out does not lock the others in
    g.evaluate(f"{home}.scenarios[0].regular[0].amount = -5; draw()"); assert "Не удалось рассчитать" in g.inner_text("main")
    gone("C"); g.click("#pop button.main"); g.wait_for_timeout(100); assert names() == ["D"] and "Не удалось" not in g.inner_text("main")
    # nor does a repaid loan
    g.evaluate(f"reconcile({home}, 0, today, 'typed'); save(); draw()"); gone("D"); g.click("#pop button.main"); g.wait_for_timeout(100); assert names() == []
    g.reload(); g.wait_for_timeout(400); assert names() == []
    assert errors == [], errors
    print("closing loans, penalties, principal paid ahead: ok")
