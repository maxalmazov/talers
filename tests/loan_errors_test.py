"""Every complaint of the loan form and of the payment window names its field and stands at it.
Run: python3 tests/loan_errors_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-30T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate("db.accounts = [{id:'card', name:'Card', group:'Card', cur:'BYN'}, {id:'debt', name:'Debt', group:'Loan', cur:'BYN'},"
               " {id:'usd', name:'Dollars', group:'Card', cur:'USD'}, {id:'pln', name:'Zloty', group:'Card', cur:'PLN'}];"
               "db.rates = {BYN:1, USD:3}; db.cats = [{id:'int', name:'interest', type:1, parent:''}, {id:'pen', name:'penalty', type:1, parent:''}];"
               "db.tx = []; db.loans = []; index(); save(); loanForm(); 1")
    sheet = g.locator("#sheet")
    text = lambda: sheet.inner_text()

    # ---- the form of a loan
    good = {"Название": "Home", "Сумма кредита": "1000", "Ставка, % годовых": "12", "Срок, месяцев": "12", "День платежа": "10",
            "Дата выдачи": "2026-01-10", "Первый платёж": "2026-02-10", "Комиссия с каждого платежа": "", "Разовая комиссия при выдаче": ""}
    fill = lambda values: [sheet.get_by_label(k, exact=True).fill(v) for k, v in values.items()]
    def refused(values, said, at):
        fill({**good, **values})
        sheet.get_by_role("button", name="Сохранить").click()
        assert g.evaluate("loans().length") == 0, (values, "saved")
        marks = sheet.locator(".field-error").all_inner_texts()
        assert any(said in m for m in marks), (values, said, marks)
        marked = sheet.locator(".bad input").evaluate_all("l => l.map(i => i.ariaLabel)")
        assert marked and marked[0] == at, (values, at, marked)
        assert "NaN" not in text(), values
        box = sheet.locator(".bad").first.bounding_box()
        assert 0 <= box["y"] < 780, (values, "not scrolled to", box)

    refused({"Название": ""}, "название", "Название")
    refused({"Сумма кредита": "abc"}, "Сумма кредита", "Сумма кредита")
    refused({"Ставка, % годовых": ""}, "ставку", "Ставка, % годовых")
    refused({"Ставка, % годовых": "5000"}, "Ставка", "Ставка, % годовых")
    refused({"Срок, месяцев": "abc"}, "Срок", "Срок, месяцев")
    refused({"Срок, месяцев": "100000000"}, "Срок", "Срок, месяцев")
    refused({"День платежа": "99"}, "День платежа", "День платежа")
    refused({"Дата выдачи": ""}, "дату выдачи", "Дата выдачи")
    refused({"Первый платёж": ""}, "первого платежа", "Первый платёж")
    refused({"Первый платёж": "2025-01-10"}, "Первый платёж", "Первый платёж")
    refused({"Комиссия с каждого платежа": "abc"}, "Комиссия с платежа", "Комиссия с каждого платежа")
    refused({"Разовая комиссия при выдаче": "abc"}, "Комиссия при выдаче", "Разовая комиссия при выдаче")
    # a mark goes when its field is typed in
    fill({"Разовая комиссия при выдаче": "1"})
    assert sheet.locator(".field-error").count() == 0 and sheet.locator(".bad").count() == 0
    fill({"Разовая комиссия при выдаче": ""})
    sheet.get_by_role("button", name="＋ Изменение ставки").click()
    sheet.get_by_label("Ставка, %", exact=True).fill("abc")
    sheet.get_by_role("button", name="Сохранить").click()
    assert any("ставки" in m for m in sheet.locator(".field-error").all_inner_texts()) and sheet.locator(".rate-line.bad").count() == 1
    sheet.get_by_role("button", name="Удалить").click()
    # the debt account in another currency than the loan is impossible to choose: the loan takes its currency
    assert g.evaluate("loanProblems({name:'x', cur:'BYN', principal:1, rateBp:0, rates:[], start:'2026-01-01', first:'2026-02-01',"
                      " term:1, day:1, fee:0, initialFee:0, acc:'usd'}).map(x => x[0])") == ["acc"]

    # ---- the window of a payment
    id = g.evaluate("closeSheet(); const l = saveLoan({name:'Home', cur:'BYN', principal:100000, rateBp:1200, rates:[], kind:'annuity',"
                    " start:'2026-01-10', first:'2026-02-10', term:12, day:10, fee:0, initialFee:0, acc:'debt', cat:''}); index(); save(); l.id")
    def window(setup=""):
        g.evaluate("closeSheet(); db.tx = []; loans()[0].marks = {}; loans()[0].acc = 'debt'; loans()[0].cat = ''; index(); 1")
        if setup:
            g.evaluate(setup + "; index(); 1")
        g.evaluate("loanPaySheet({loan: %r}); 1" % id)
    def part(name):
        return sheet.locator("input[data-part=%s]" % name)
    def category(label, name):
        sheet.get_by_role("button", name=label).click(); g.locator("#pop button", has_text=name).first.click()
    def stopped(said, at):
        sheet.locator("button.main").click()
        assert g.evaluate("db.tx.length") == 0, (said, "written")
        marks = sheet.locator(".field-error").all_inner_texts()
        assert len(marks) == 1 and said in marks[0], (said, marks)
        assert sheet.locator(".bad").count() == 1, said
        where = sheet.locator(".bad").first
        assert at in where.inner_text(), (at, where.inner_text())
        assert "NaN" not in text() and "NaN" not in str(sheet.locator("input").evaluate_all("l => l.map(i => i.value)")), said

    for name, said, at in (("body", "Тело: введите", "Тело"), ("interest", "Проценты: введите", "Проценты"), ("total", "Всего: введите", "Всего")):
        window(); part(name).fill("abc") if name != "total" else [part(k).fill("") for k in ("body", "interest")]
        stopped(said, at)
    window(); sheet.get_by_text("＋ Штраф за просрочку").click(); part("fine").fill("abc"); stopped("Штраф или пеня: введите", "Штраф")
    window(); part("early").fill("abc"); stopped("Из тела досрочно: введите", "досрочно")
    window(); part("early").fill("900"); stopped("Досрочная часть больше тела платежа", "досрочно")
    # no category yet: said at the choice of it
    window(); stopped("Категория процентов: выберите", "Категория процентов")
    window(); part("interest").fill("0"); sheet.get_by_text("＋ Штраф за просрочку").click(); part("fine").fill("5")
    stopped("Категория штрафа: выберите", "Категория штрафа")
    window("db.accounts.find(a => a.id === 'debt').gone = true")
    stopped("укажите счёт долга", "счёт долга")
    g.evaluate("db.accounts.find(a => a.id === 'debt').gone = false; index(); 1")
    assert g.evaluate("saveLoanPay({loan: loans()[0], date: today, acc: '', body: 100, interest: 0, early: 0, cat: '', note: ''})") == "Со счёта: выберите счёт"
    assert g.evaluate("saveLoanPay({loan: loans()[0], date: today, acc: 'debt', body: 100, interest: 0, early: 0, cat: '', note: ''})").startswith("Со счёта: выберите другой")
    assert g.evaluate("saveLoanPay({loan: loans()[0], date: today, acc: 'usd', body: 100, interest: 0, early: 0, cat: '', note: '', charged: 0})").startswith("Списано со счёта")

    # ---- both records or neither: an account without a rate cannot pay the interest half
    why = g.evaluate("saveLoanPay({loan: loans()[0], date: today, acc: 'pln', body: 1000, interest: 100, early: 0, cat: 'int', note: ''})")
    assert why.startswith("Со счёта") and "курса" in why, why
    assert g.evaluate("db.tx.length") == 0, "half a payment was written"

    # ---- paying more than is owed is allowed and said
    # (a debt account without a single record says nothing about what is owed)
    window(); part("body").fill("1500"); assert not sheet.get_by_text("долг уйдёт в минус").is_visible()
    window("db.tx = [{id:'got', date:'2026-01-10', t:1, type:2, acc:'debt', to:'card', amt:100000, toAmt:100000, byn:100000, note:''}]")
    category("Категория процентов", "interest")
    assert not sheet.get_by_text("долг уйдёт в минус").is_visible()
    part("body").fill("1500")
    assert sheet.get_by_text("долг уйдёт в минус").is_visible() and "500,00" in sheet.get_by_text("долг уйдёт в минус").inner_text()
    sheet.locator("button.main").click()
    assert g.evaluate("db.tx.length") == 3
    assert errors == [], errors
    g.close()
    b.close()
print("loan errors name their fields: ok")
