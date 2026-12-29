"""One interest category for several loans, whose interest a record is, a loan payment written as two
linked records: python3 tests/loan_interest_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
CLOCK = "(() => { const R = Date, at = R.parse('2026-12-24T10:00:00'), d = at - R.now(); window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + d); } static now() { return R.now() + d; } }; })();\n"
DATA = {
    "v": 2, "rates": {"BYN": 1, "USD": 3}, "budgets": {}, "drawerSeen": True, "lastAcc": "card",
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"}, {"id": "cash", "name": "Cash", "group": "Cash", "cur": "BYN"},
                 {"id": "usd", "name": "Dollars", "group": "Card", "cur": "USD"},
                 {"id": "home", "name": "Home debt", "group": "Debt", "cur": "BYN"}, {"id": "tel", "name": "Phone debt", "group": "Debt", "cur": "BYN"}],
    "cats": [{"id": "int", "name": "interest", "type": 1, "parent": ""}, {"id": "food", "name": "food", "type": 1, "parent": ""}, {"id": "pay", "name": "salary", "type": 0, "parent": ""}],
    "tx": [{"id": "in", "date": "2025-11-01", "t": 1, "type": 0, "acc": "card", "cat": "pay", "amt": 9000000, "byn": 9000000, "note": ""}],
}
LOAN = {"cur": "BYN", "rates": [], "kind": "annuity", "fee": 0, "initialFee": 0, "cat": "int"}

with sync_playwright() as p:
    g = p.chromium.launch().new_context(viewport={"width": 390, "height": 860}, has_touch=True, is_mobile=True).new_page()
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(CLOCK + f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB)
    g.goto(URL); g.wait_for_timeout(500)
    assert g.evaluate("today") == "2026-12-24"
    H, T, rh, rt = g.evaluate("""([base]) => {
      const a = saveLoan({...base, name:'Home', principal:5000000, rateBp:1200, start:'2026-01-10', first:'2026-02-10', term:120, day:10, acc:'home'});
      const b = saveLoan({...base, name:'Phone', principal:240000, rateBp:1000, start:'2026-07-15', first:'2026-08-15', term:12, day:15, acc:'tel'});
      const A_ = schedule(contractTerms(a)).rows, B_ = schedule(contractTerms(b)).rows;
      const ex = (id, date, amt, cat='int') => db.tx.push({id, date, t:1, type:1, acc:'card', cat, amt, byn:amt, note:''});
      A_.slice(0, 11).forEach((r, k) => ex('h' + k, r.date, r.interest + 30));     // the bank's sums differ a little
      B_.slice(0, 5).forEach((r, k) => ex('p' + k, r.date, r.interest - 5));
      ex('odd', '2026-10-12', 12000);        // like neither
      ex('before', '2025-12-10', 5000);      // no loan was running
      ex('bread', '2026-10-10', 50000, 'food');
      index(); save();
      const m = r => ({date:r.date, principal:r.principal, interest:r.interest});
      return [a.id, b.id, A_.map(m), B_.map(m)];
    }""", [LOAN])
    home, tel = f"loanById('{H}')", f"loanById('{T}')"

    # 1. one category, two loans: each has its own interest, not the category's sum
    book = "(() => { const k = interestBook(); return {by: Object.fromEntries([...k.by].map(([id, l]) => [id, l.map(p => p.tx.id)])), loose: k.loose.map(x => x.id), no: k.rejected.map(x => x.id)} })()"
    k = g.evaluate(book)
    assert k["by"][H] == [f"h{i}" for i in range(11)] and k["by"][T] == [f"p{i}" for i in range(5)], k
    assert k["loose"] == ["odd"] and k["no"] == ["before"], k
    paid = lambda l: g.evaluate(f"interestPaid({l}, '2026')")
    assert paid(home) == sum(r["interest"] + 30 for r in rh[:11]) and paid(tel) == sum(r["interest"] - 5 for r in rt[:5])
    assert g.evaluate(f"actualIn({tel}, '2026-10').interest") == rt[2]["interest"] - 5, "the month of one loan"
    # a single loan of a category keeps taking everything in it, like before
    g.evaluate(f"{tel}.cat='food'"); assert "odd" in g.evaluate(book)["by"][H] and "before" in g.evaluate(book)["by"][H]
    assert g.evaluate(book)["by"][T] == ["bread"]
    g.evaluate(f"{tel}.cat='int'")

    # 2. the list: the sum of all loans, the unclear one waits; choosing settles it
    g.evaluate("S.tab='loans';S.loan='';draw()")
    assert "все кредиты" in g.inner_text("main") and "Проценты без кредита · 1" in g.inner_text("main")
    g.click("main .paid-tx button:has-text('Применить: «Phone»')")
    assert g.evaluate(book)["loose"] == [] and "odd" in g.evaluate(book)["by"][T]
    g.evaluate(f"S.loan='{T}';draw()")
    g.locator("main .int-row", has_text="12.10.2026").click()
    g.click("#sheet button:has-text('Это «Home»')"); assert "odd" in g.evaluate(book)["by"][H] and "odd" not in g.evaluate(book)["by"][T]
    g.evaluate(f"S.loan='{H}';draw()"); g.click("main button:has-text('Все записи')")
    g.locator("main .int-row", has_text="12.10.2026").click(); g.click("#sheet button:has-text('Не проценты по кредиту')")
    k = g.evaluate(book); assert "odd" in k["no"] and k["loose"] == [], k
    assert "null" not in g.inner_text("main") and "undefined" not in g.inner_text("main")

    # 3. the record form: the likely loan is on, another can be chosen, the choice is kept
    chips = lambda: g.evaluate("[...document.querySelectorAll('.int-loans button')].map(b => [b.textContent.split(' · ')[0], b.classList.contains('on')])")
    g.evaluate(f"openEntry(null, {{type:1, cat:'int', amt:'{rh[10]['interest'] / 100}', date:'2026-12-10'}})"); g.wait_for_timeout(200)
    assert chips() == [["Home", True], ["Phone", False], ["Не по кредиту", False]], chips()
    g.click(".int-loans button:has-text('Phone')"); assert chips()[1][1] and not chips()[0][1]
    g.click("main .actions .main"); g.wait_for_timeout(100)
    new = lambda n: sorted(sorted(g.evaluate("db.tx"), key=lambda x: x["t"])[-n:], key=lambda x: -x["type"])  # records are kept by date
    last = lambda: new(1)[0]
    x = last(); assert g.evaluate(f"{tel}.marks['{x['id']}']") == {"as": "own"} and x["id"] in g.evaluate(book)["by"][T]
    g.evaluate(f"openEntry(db.tx.find(t=>t.id==='{x['id']}'))"); g.wait_for_timeout(200); assert chips()[1][1]
    g.click(".int-loans button:has-text('Не по кредиту')"); g.click("main .actions .main")
    assert x["id"] in g.evaluate(book)["no"]
    g.evaluate(f"openEntry(db.tx.find(t=>t.id==='{x['id']}'))"); g.wait_for_timeout(200); assert chips()[2][1], "not a loan's: remembered"
    # another category has no such question
    g.evaluate("openEntry(null, {type:1, cat:'food', amt:'5'})"); g.wait_for_timeout(200); assert chips() == []
    # nothing chosen and nothing alike: it goes to the unclear ones
    g.evaluate("openEntry(null, {type:1, cat:'int', amt:'99'})"); g.wait_for_timeout(200); assert not any(on for _, on in chips())
    g.click("main .actions .main"); assert last()["id"] in g.evaluate(book)["loose"]
    g.evaluate("db.tx = db.tx.filter(x => x.t < 1e6); index(); save()")

    # 4. a payment of two records: the schedule's split, then the user's
    val = lambda: [g.input_value(f"#sheet input[data-part={k}]") for k in ("total", "body", "interest")]
    put = lambda k, v: g.fill(f"#sheet input[data-part={k}]", v)
    ru = lambda c: ("%g" % round(c / 100, 2)).replace(".", ",") if c < 1e6 * 100 else ""
    g.evaluate(f"S.tab='loans';S.loan='{H}';draw()"); n0 = g.evaluate("db.tx.length")
    g.click("main button.main:has-text('Внести платёж')"); g.wait_for_timeout(150)
    t10 = rh[10]  # 10.12.2026: no transfers yet, so the nearest one
    want = g.evaluate(f"plannedSplit({home}, '2026-12-24')")
    assert want == {"date": "2026-12-10", "body": t10["principal"], "interest": t10["interest"]}, (want, t10)
    cents = lambda s: round(float(s.replace(",", ".")) * 100)
    v = val(); assert [cents(s) for s in v] == [want["body"] + want["interest"], want["body"], want["interest"]], v
    put("interest", "480"); v = val(); assert cents(v[0]) == want["body"] + want["interest"] and cents(v[1]) == cents(v[0]) - 48000, "the whole stays, principal follows"
    put("body", "230,5"); assert val() == ["710,5", "230,5", "480"], val()
    put("total", "700"); assert val() == ["700", "230,5", "469,5"], ("the sum typed longest ago gives way", val())
    put("total", "100"); assert val()[0] == "100" and min(cents(s) for s in val()) >= 0, val()
    g.click("#sheet button:has-text('Вернуть по графику')"); assert cents(val()[2]) == want["interest"]
    put("interest", "480"); put("body", "230,5")
    g.click("#sheet button.main:has-text('Внести платёж')"); g.wait_for_timeout(150)
    a, b = new(2); assert g.evaluate("db.tx.length") == n0 + 2
    assert (a["type"], a["acc"], a["to"], a["amt"], a["toAmt"], a["date"]) == (2, "card", "home", 23050, 23050, "2026-12-24"), a
    assert (b["type"], b["acc"], b["cat"], b["amt"], b["note"]) == (1, "card", "int", 48000, "Home"), b
    assert a["pay"] == b["pay"] and "to" not in b and "cat" not in a
    assert b["id"] in g.evaluate(book)["by"][H] and g.evaluate(f"txLoan(db.tx.find(x=>x.id==='{a['id']}')).loan.id") == H
    assert g.evaluate("closeSheet() || $('shade').hidden")

    # the two halves know each other: the form says so, date and account go together
    g.evaluate(f"openEntry(db.tx.find(x=>x.id==='{b['id']}'))"); g.wait_for_timeout(200)
    assert "Часть платежа по кредиту" in g.inner_text("main")
    g.evaluate("S.form.date='2026-12-11';S.form.acc='cash';draw()"); g.click("main .actions .main")
    a2 = g.evaluate(f"db.tx.find(x=>x.id==='{a['id']}')"); assert (a2["date"], a2["acc"], a2["amt"]) == ("2026-12-11", "cash", 23050), a2
    # changed as a whole: the same two records, principal over the schedule repays early
    g.evaluate(f"openEntry(db.tx.find(x=>x.id==='{a['id']}'))"); g.wait_for_timeout(200)
    g.click("main button:has-text('Изменить весь платёж')"); g.wait_for_timeout(150)
    assert val() == ["710,5", "230,5", "480"], val()
    put("body", str((want["body"] + 100000) / 100)); put("interest", "495")
    assert g.input_value("#sheet input[data-part=early]") == "1000", "what is over the schedule is suggested as early"
    g.click("#sheet button.main"); g.wait_for_timeout(150)
    assert g.evaluate("db.tx.length") == n0 + 2
    a3, b3 = [g.evaluate(f"db.tx.find(x=>x.id==='{i}')") for i in (a["id"], b["id"])]
    assert (a3["amt"], b3["amt"], a3["pay"], b3["pay"]) == (want["body"] + 100000, 49500, a["pay"], a["pay"]), (a3, b3)
    assert g.evaluate(f"{home}.marks['{a['id']}']") == {"as": "early", "early": 100000}, (g.evaluate(f"{home}.marks['{a['id']}']"), g.evaluate(f"plannedSplit({home}, '2026-12-11', '2026-12-11')"), want)
    g.evaluate(f"openEntry(db.tx.find(x=>x.id==='{a['id']}'))"); g.wait_for_timeout(150); g.evaluate("S.form.note='x'"); g.click("main .actions .main")
    assert g.evaluate(f"{home}.marks['{a['id']}'].early") == 100000, "saving the record keeps the part repaid early"
    # paid already: the next payment is suggested; an installment asked for by date is that one
    assert g.evaluate(f"plannedSplit({home}, '2026-12-24').date") == "2027-01-10" and g.evaluate(f"plannedSplit({home}, '2026-12-24', '2026-12-10').date") == "2026-12-10"

    # deleting: one or both
    g.evaluate(f"swipeRun('del', db.tx.find(x=>x.id==='{b['id']}'))"); assert "часть платежа" in g.inner_text("#popbox")
    g.click("#popbox button:has-text('Отмена')"); assert g.evaluate("db.tx.length") == n0 + 2
    g.evaluate(f"swipeRun('del', db.tx.find(x=>x.id==='{b['id']}'))"); g.click("#popbox button:has-text('весь платёж')")
    assert g.evaluate("db.tx.length") == n0

    # checks: no debt account, nothing typed, the same account
    bad = lambda **o: g.evaluate("([o]) => saveLoanPay({loan: loanById(o.l), date:'2026-12-24', acc:'card', body:100, interest:100, early:0, cat:'int', note:'', ...o})", [{"l": H, **o}])
    assert bad(body=0, interest=0) and bad(acc="home") and bad(cat="") and bad(body=-5) and g.evaluate("db.tx.length") == n0
    # only interest: one ordinary record
    assert bad(body=0, interest=700) == "" and "pay" not in last() and last()["amt"] == 700 and g.evaluate("db.tx.length") == n0 + 1
    # from an account in dollars: what was charged is shared out, the debt gets its own currency
    assert bad(acc="usd", body=20000, interest=10000, charged=10100) == ""
    a, b = new(2); assert (a["amt"], a["toAmt"], b["amt"]) == (6733, 20000, 3367), (a, b)

    # an ordinary transfer divided by hand: principal, the early part, interest; the whole stays
    g.evaluate(f"""(() => {{ db.tx.push({{id:'t1',date:'2026-09-10',t:50,type:2,acc:'card',to:'tel',amt:90000,toAmt:90000,byn:90000,note:'bank'}}); index(); save(); S.tab='loans'; S.loan='{T}'; draw(); }})()""")
    g.evaluate("loanPaySheet({record: db.tx.find(x => x.id === 't1')})"); g.wait_for_timeout(100)
    early = "#sheet input[data-part=early]"
    assert g.input_value("#sheet input[data-part=total]") == "900" and g.input_value(early) == "", "nothing was marked: said so, not assumed"
    assert "Сверх графика" in g.inner_text("#sheet")
    put("interest", "20"); assert val() == ["900", "880", "20"]
    g.fill(early, "881"); g.click("#sheet button.main:has-text('Сохранить')"); assert g.is_visible(early) and g.evaluate("db.tx.find(x=>x.id==='t1').amt") == 90000, "more than the principal"
    g.fill(early, "500"); assert "По графику 380,00" in g.inner_text("#sheet") and "досрочно 500,00" in g.inner_text("#sheet")
    g.click("#sheet button.main:has-text('Сохранить')"); g.wait_for_timeout(100)
    t1 = g.evaluate("db.tx.find(x=>x.id==='t1')"); twin = g.evaluate("payPartners(db.tx.find(x=>x.id==='t1'))")
    assert t1["amt"] == 88000 and len(twin) == 1 and (twin[0]["amt"], twin[0]["type"], twin[0]["cat"]) == (2000, 1, "int"), (t1, twin)
    assert g.evaluate(f"{tel}.marks.t1") == {"as": "early", "early": 50000}
    # opened again it shows what was said; less than over the schedule is respected
    g.evaluate("loanPaySheet({record: db.tx.find(x => x.id === 't1')})"); assert g.input_value(early) == "500" and val() == ["900", "880", "20"]
    g.fill(early, "0"); g.click("#sheet button.main:has-text('Сохранить')"); assert g.evaluate(f"{tel}.marks.t1") == {"as": "own"}
    g.evaluate("loanPaySheet({record: db.tx.find(x => x.id === 't1')})"); assert g.input_value(early) == ""; g.evaluate("closeSheet()")
    # interest written on its own that day is found and linked, not doubled
    n1 = g.evaluate("db.tx.length"); g.evaluate("(() => { const { pay } = db.tx.find(t => t.id === 't1'); for (const x of db.tx) if (x.pay === pay) delete x.pay; index(); save() })()")
    g.evaluate("loanPaySheet({record: db.tx.find(x => x.id === 't1')})"); assert "найдена вторая часть" in g.inner_text("#sheet") and val()[2] == "20"
    g.click("#sheet button.main:has-text('Сохранить')"); g.wait_for_timeout(100)
    assert g.evaluate("db.tx.length") == n1 and len(g.evaluate("payPartners(db.tx.find(x=>x.id==='t1'))")) == 1
    # the button is where payments are looked at; the record form has the early part too
    g.evaluate("draw()"); g.locator("main tr.tap, main .item.tap", has_text="15.09.2026").first.click(); g.wait_for_timeout(100)
    g.locator("#sheet button:has-text('Разделить')").first.click(); assert g.is_visible(early); g.evaluate("closeSheet()")
    g.evaluate("openEntry(db.tx.find(x=>x.id==='t1'))"); g.wait_for_timeout(150)
    g.click("main .entry-loan label.check:has-text('Досрочное погашение') input"); part = "main .entry-loan label:has-text('Из него досрочно') input"
    g.fill(part, "881"); g.click("main .actions .main"); g.wait_for_timeout(100); assert g.evaluate(f"{tel}.marks.t1.as") == "own" and g.is_visible(part)
    g.fill(part, "300,5"); g.click("main .actions .main"); g.wait_for_timeout(100); assert g.evaluate(f"{tel}.marks.t1") == {"as": "early", "early": 30050}
    g.evaluate("openEntry(db.tx.find(x=>x.id==='t1'))"); g.wait_for_timeout(150); assert g.input_value(part) == "300,5"
    g.fill(part, ""); g.click("main .actions .main"); g.wait_for_timeout(100); assert g.evaluate(f"{tel}.marks.t1") == {"as": "early"}, "empty: all of it"

    # everything survives a restart
    before = g.evaluate(book); g.reload(); g.wait_for_timeout(500); assert g.evaluate(book) == before
    # the transfer form and the payment calendar lead to the same window
    g.evaluate("openEntry(null, {type:2, amt:'300', acc:'card'})"); g.wait_for_timeout(200); g.click("main button:has-text('Внести платёж: тело и проценты')"); g.wait_for_timeout(100)
    assert val()[0] == "300"; g.evaluate("closeSheet(); S.tab='payments'; S.payView='month'; S.payMonth='2027-01'; S.payDay='2027-01-15'; draw()")
    for lang in ("en", "be"):
        g.evaluate(f"setLang('{lang}')") if g.evaluate("typeof setLang === 'function'") else None
    assert errors == [], errors
    print("interest per loan, payments of two records: ok")
