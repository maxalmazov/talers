"""Rates typed by hand in every transfer and in the settings; partial repayments and the archive of debts: python3 tests/rates_test.py [folder for screenshots]"""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
STUB = (ROOT / "tests/stub.js").read_text()
SHOTS = sys.argv[1] if len(sys.argv) > 1 else ""
ACC = lambda i, n, g, c="BYN": {"id": i, "name": n, "group": g, "cur": c}
DATA = {
    "v": 2, "rates": {"BYN": 1, "USD": 3, "RUB": 0.035, "EUR": 3.6}, "budgets": {}, "drawerSeen": True, "lastAcc": "usd",
    "accounts": [ACC("card", "Карта", "Accounts"), ACC("usd", "Доллары", "Accounts", "USD"), ACC("rub", "Рубли", "Accounts", "RUB"), ACC("eur", "Евро", "Accounts", "EUR"),
                 ACC("deb", "Долги дол", "Loan", "USD"), ACC("loan", "Ссуда", "Loan", "USD")],
    "cats": [{"id": "food", "name": "Еда", "type": 1, "parent": ""}, {"id": "int", "name": "Проценты", "type": 1, "parent": ""}],
    "tx": [{"id": "a", "date": "2026-01-01", "t": 1, "type": 3, "acc": "card", "amt": 1000000, "byn": 1000000, "note": ""},
           {"id": "b", "date": "2026-01-01", "t": 1, "type": 3, "acc": "usd", "amt": 100000, "byn": 300000, "note": ""}],
}

# an installation from before 1.0.71, where dollars are shown without cents; the setting stays
DATA.setdefault("cur", {})["USD"] = {"sym": "$", "name": "Доллар США", "dec": 0}

with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={"width": 390, "height": 860})
    errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB); g.goto((ROOT / "assets/index.html").as_uri()); g.wait_for_timeout(500)
    g.evaluate("Store.remindersAllowed = () => true")
    clean = lambda s: s.replace("\u00a0", " ").replace("\u202f", " ")
    main = lambda: clean(g.inner_text("main")); sheet = lambda: clean(g.inner_text("#sheet"))
    lab = lambda t: g.get_by_label(t, exact=True); rate = lambda where="#sheet": g.locator(f"{where} .rate-line input")
    btn = lambda t: g.locator("#sheet button", has_text=t).first.click(); bal = lambda i: g.evaluate(f"balances()['{i}'] || 0"); last = lambda: g.evaluate("db.tx.at(-1)")
    def choose(pick, option): pick.click(); g.locator("#pop button", has_text=option).first.click()
    def shot(name):
        g.wait_for_timeout(400)
        if SHOTS: g.screenshot(path=f"{SHOTS}/r_{name}.png")

    # ---- how a rate is said
    assert g.evaluate("[['BYN','USD'],['USD','BYN'],['RUB','BYN'],['EUR','USD'],['USD','RUB']].map(([a,b]) => { const q = quote(a,b); return [q.nominal, q.unit, q.other, appRate(a,b)] })") == \
        [[1, "USD", "BYN", 3], [1, "USD", "BYN", 3], [100, "RUB", "BYN", 3.5], [1, "EUR", "USD", 1.2], [1, "USD", "RUB", 85.7143]]
    assert g.evaluate("[atRate(32000,'BYN','USD',3.2), atRate(10000,'USD','BYN',3.2), atRate(100000,'RUB','BYN',3.4), atRate(3400,'BYN','RUB',3.4), rateOf(32000,10000,'BYN','USD')]") == [10000, 32000, 3400, 100000, 3.2]
    assert g.evaluate("['3,2','0','','abc','-1','1e3','0.0351'].map(typedRate)") == [3.2, 0, 0, 0, 0, 0, 0.0351]

    # ---- a debt in dollars, a part comes back in rubles: the debt stays with what is really left
    g.evaluate("S.tab='loans';S.loan='';draw();oweForm()"); g.locator("#sheet input").nth(0).fill("Саша"); lab("Сумма").fill("300")
    assert "Доллар" in sheet(), "the currency of the account the money leaves"
    choose(g.locator("#sheet .field", has_text="Счёт долга").locator(".pick"), "Долги дол"); btn("Сохранить"); assert bal("usd") == 70000 and bal("deb") == 30000
    btn("Мне вернули"); assert "Долг будет возвращён полностью" in sheet(); choose(g.locator("#sheet .pick").first, "Карта")
    assert lab("Сумма по счёту").input_value() == "900" and rate().input_value() == "3"
    lab("Сумма по счёту").fill("320"); rate().fill("3,2"); assert lab("Сумма").input_value() == "100" and lab("Сумма по счёту").input_value() == "320", "the sum typed stays, the rate works out the other"
    lab("Сумма").fill("50"); assert lab("Сумма по счёту").input_value() == "160"; lab("Сумма по счёту").fill("320"); assert lab("Сумма").input_value() == "100" and rate().input_value() == "3,2" and "Останется вернуть: 200 $" in sheet(), sheet(); shot("owe_pay")
    btn("Записать"); x = last(); assert (x["acc"], x["to"], x["amt"], x["toAmt"]) == ("deb", "card", 10000, 32000), x
    assert "200 $" in sheet() and "осталось 200 $" in sheet() and "Дано в долг" in sheet(), sheet(); shot("owe_history")
    g.evaluate("closeSheet();draw()"); t = main(); assert "возвращено 100 $ из 300 $" in t and "200 $" in t, t
    g.reload(); g.wait_for_timeout(500); g.evaluate("Store.remindersAllowed = () => true; S.tab='loans'; draw()"); assert "возвращено 100 $ из 300 $" in main(), "after a restart too"
    # everything back: still in the list, into the archive only by hand, out of it by hand or by undoing
    g.locator("main .item", has_text="Саша").click(); btn("Мне вернули"); btn("Записать"); assert "✓ Возвращён" in sheet(); g.evaluate("closeSheet();draw()")
    t = main(); assert "Саша" in t and "✓ Возвращён" in t and "Архив" not in t; g.locator("main .item", has_text="Саша").click(); btn("В архив"); g.evaluate("closeSheet();draw()")
    t = main(); assert "Саша" not in t and "Архив · 1" in t; shot("debts"); g.locator("main button", has_text="Архив · 1").click(); assert "Саша" in sheet() and "300 $" in sheet(); shot("archive")
    g.locator("#sheet .item").first.click(); assert "История" in sheet() and "осталось 0 $" in sheet(); g.locator("#sheet .item .link").last.click(); g.locator("#pop button.main, #pop button.out").first.click(); g.wait_for_timeout(100)
    g.evaluate("closeSheet();draw()"); assert "возвращено 100 $ из 300 $" in main(), "a repayment undone brings the debt back from the archive"

    # ---- an ordinary transfer on the phone
    g.evaluate("openEntry(null,{type:2,acc:'card',to:'usd',amt:'320'})"); inputs = lambda: [g.locator(f"main [data-sum={k}]").input_value() for k in ("amt", "toAmt")]
    assert inputs() == ["320", "106,67"] and rate("main").input_value() == "3"; rate("main").fill("3,2"); assert inputs() == ["320", "100"]; shot("entry")
    g.locator("main button.main", has_text="Добавить").click(); x = last(); assert (x["amt"], x["toAmt"], x["byn"]) == (32000, 10000, 32000), x
    # changed later: its own rate, not today's; the received sum changes the rate
    g.evaluate("openEntry(db.tx.at(-1))"); assert rate("main").input_value() == "3,2" and inputs() == ["320", "100"]
    assert g.evaluate("(() => { S.form.toAmt = '128'; linkRate(S.form, 'toAmt'); return [S.form.rate, S.form.amt] })()") == [2.5, "320"]
    assert g.evaluate("(() => { S.form.amt = '250'; linkRate(S.form, 'amt'); return S.form.toAmt })()") == "100"
    # another account: that currency's rate; one currency: no rate
    assert g.evaluate("(() => { S.form.to = 'rub'; draw(); return [S.form.toAmt, S.form.rate ?? null] })()") == ["7142,86", None] and "100 ₽ =" in main() and rate("main").input_value() == "3,5"
    # made the app's rate
    rate("main").fill("3,4"); g.locator("main .rate-line .link").click(); assert g.evaluate("[db.rates.RUB, db.rateBy.RUB.by]") == [0.034, ""] and g.locator("main .rate-line .link").is_hidden()
    g.evaluate("S.edit=null;S.form={type:1};S.tab='home';draw()")

    # ---- a regular transfer and a loan's payment
    g.evaluate("ruleForm()"); g.locator("#sheet .seg button", has_text="Перевод").click(); choose(g.locator("#sheet .pick").nth(0), "Карта"); choose(g.locator("#sheet .pick").nth(1), "Евро")
    g.locator("#sheet input[aria-label='Название']").fill("Евро"); lab("Сумма").fill("360"); two = lab("Сумма на счёт получателя"); assert two.input_value() == "100", sheet(); rate().fill("4"); assert two.input_value() == "90"
    choose(g.locator("#sheet .pick").nth(1), "Карта"); assert not two.is_visible(); choose(g.locator("#sheet .pick").nth(1), "Евро"); assert two.input_value() == "100"; rate().fill("4"); g.locator("#sheet button.main").last.click()
    assert g.evaluate("[rules()[0].amount, rules()[0].toAmount]") == [36000, 9000]; g.evaluate("closeSheet()")
    g.evaluate("saveLoan({name:'Кредит',cur:'USD',principal:120000,rateBp:1200,rates:[],kind:'annuity',start:'2026-01-10',first:'2026-02-10',months:12,acc:'loan',fee:0,cat:'int'})"); n = g.evaluate("db.tx.length")
    g.evaluate("loanPaySheet({acc:'card'})"); lab("Всего, $").fill("110"); lab("Проценты, $").fill("10"); assert lab("Списано со счёта").input_value() == "330", sheet()
    rate().fill("3,3"); assert lab("Списано со счёта").input_value() == "363"; lab("Списано со счёта").fill("352"); assert rate().input_value() == "3,2"; g.locator("#sheet button.main").last.click(); g.wait_for_timeout(100)
    new = g.evaluate(f"db.tx.slice({n})"); assert [(x["type"], x["amt"], x.get("toAmt")) for x in new] == [(2, 32000, 10000), (1, 3200, None)], new

    # ---- the settings: a rate of one's own, among the general ones too
    for page in ("general", "rates"):
        g.evaluate(f"closeSheet();S.tab='settings';S.edited='{page}';draw()"); i = g.get_by_label("Курс, Доллар США"); i.fill("0"); i.blur(); assert i.input_value() != "0" and "Введите курс" in g.inner_text("#toast")
        v = "3,25" if page == "general" else "3,3"; i.fill(v); i.blur(); assert g.evaluate("db.rates.USD") == float(v.replace(",", ".")) and "введён вручную" in main()
    r = g.get_by_label("Курс, Российский рубль"); assert r.input_value() == "3,4" and "100 ₽ =" in main(); r.fill("3,6"); r.blur(); assert abs(g.evaluate("db.rates.RUB") - 0.036) < 1e-12; shot("rates")
    g.evaluate("db.rc={nbrb:{usd:3.1234}};draw()"); g.locator("main .link", has_text="Выбрать из банков").first.click(); g.locator("#pop .rate-option").first.click(); assert g.evaluate("db.rates.USD") == 3.1234 and "Нацбанк" in main()
    assert not errors, errors
    b.close()
print("rates ok")
