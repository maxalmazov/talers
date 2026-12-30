"""The first debt with "Cash" as the only account, and the first instalment from the accounts screen.
Run: python3 tests/first_debt_test.py"""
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
    g.evaluate("db.accounts = [{id:'cash', name:'Наличные', group:'Cash', cur:'BYN'}]; db.tx = []; db.owes = [];"
               "db.lastAcc = 'cash'; index(); save(); oweForm(); 1")
    sheet = g.locator("#sheet")
    sheet.get_by_placeholder("Имя").fill("Alex")
    sheet.get_by_label("Сумма", exact=True).fill("50")
    sheet.locator(".field", has_text="Счёт долга").locator("button").click()
    g.locator("#pop button", has_text="Создать счёт").click()
    g.locator("#pop button", has_text="Добавить счёт").click()
    assert g.locator("#pop").is_hidden()
    assert sheet.get_by_placeholder("Имя").input_value() == "Alex", "what was typed stays"
    sheet.locator("button", has_text="Сохранить").click(); g.wait_for_timeout(150)
    debt = g.evaluate("db.accounts.find(a => a.group === 'Loan')")
    assert debt and debt["cur"] == "BYN"
    assert g.evaluate("[owes().length, oweLeft(owes()[0])]") == [1, 5000]
    assert g.evaluate("[balances().cash, balances()[%r]]" % debt["id"]) == [-5000, 5000]

    # an account with a limit and no instalment yet: two taps to the form
    g.evaluate("closeSheet(); db.accounts.push({id:'card', name:'Halva', group:'Overdrafts', cur:'BYN', limit:100000});"
               "index(); save(); S.tab = 'accounts'; draw(); 1")
    g.locator("#view .row.item", has_text="Halva").locator("button", has_text="Рассрочки").click()
    g.locator("#sheet button", has_text="Покупка в рассрочку").click()
    assert g.locator("#sheet").get_by_placeholder("Например, холодильник").is_visible()
    assert errors == [], errors
    g.close()
    b.close()
print("first debt and first instalment: ok")
