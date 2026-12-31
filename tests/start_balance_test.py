"""The balance an account starts with, its correction in the settings, and the card of an empty home.
Run: python3 tests/start_balance_test.py"""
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
    g.evaluate("db.accounts = [{id:'cash', name:'Наличные', group:'Cash', cur:'BYN'}]; db.tx = [];"
               "db.lastAcc = 'cash'; index(); save(); S.tab = 'home'; draw(); 1")
    start = g.locator(".start-card")
    sheet = g.locator("#sheet")
    sums = lambda: g.evaluate("[sum(db.tx, INC), sum(db.tx, EXP)]")
    # an empty home says where to begin
    assert [t.strip() for t in start.locator("button").all_inner_texts()] == [
        "Восстановить копию", "Добавить счёт с остатком", "Записать расход"]
    start.get_by_text("Записать расход").click()
    assert g.evaluate("[S.tab, S.form.type === EXP]") == ["add", True]
    g.evaluate("S.tab = 'home'; closeSheet(); draw(); 1")

    # a new account with what is on it now
    start.get_by_text("Добавить счёт с остатком").click()
    sheet.get_by_placeholder("Название счёта").fill("Карта")
    sheet.get_by_label("Остаток сейчас").fill("1 250,50")
    sheet.get_by_role("button", name="Добавить счёт").click(); g.wait_for_timeout(150)
    g.evaluate("closePop()")       # "account added"
    card = g.evaluate("db.accounts.find(a => a.name === 'Карта').id")
    assert g.evaluate("balances()[%r]" % card) == 125050
    assert g.evaluate("db.tx.map(x => [x.type === ADJ, x.amt, x.byn])") == [[True, 125050, 125050]]
    assert sums() == [0, 0], "neither income nor an expense"
    assert start.count() == 0, "gone after the first record"

    # nothing typed: no record
    g.evaluate("S.tab = 'accounts'; draw(); 1")
    settings = lambda name: g.evaluate("accountSheet(db.accounts.find(a => a.name === %r)); 1" % name)
    settings("Карта")
    field = sheet.get_by_label("Остаток сейчас")
    assert field.input_value() == "1250,50"
    sheet.get_by_role("button", name="Сохранить").click()
    assert g.evaluate("db.tx.length") == 1

    # corrected in the settings, below zero too
    settings("Карта"); field.fill("-20"); sheet.get_by_role("button", name="Сохранить").click()
    assert g.evaluate("balances()[%r]" % card) == -2000
    assert g.evaluate("db.tx.length") == 2 and sums() == [0, 0]
    settings("Карта"); field.fill("abc"); sheet.get_by_role("button", name="Сохранить").click()
    assert sheet.is_visible() and g.evaluate("db.tx.length") == 2
    g.evaluate("closeSheet()")

    # with a limit the number is what the account shows: what can still be used, or the debt
    g.evaluate("db.accounts.push({id:'l', name:'Halva', group:'Overdrafts', cur:'BYN', limit:100000}); index(); save(); 1")
    settings("Halva"); field.fill("700"); sheet.get_by_role("button", name="Сохранить").click()
    assert g.evaluate("[shownBalance(A.l, balances().l), worthOf(A.l, balances().l)]") == [70000, -30000]
    g.evaluate("A.l.limitShow = 'debt'; save(); 1")
    settings("Halva"); assert field.input_value() == "-300"
    field.fill("-100"); sheet.get_by_role("button", name="Сохранить").click()
    assert g.evaluate("shownBalance(A.l, balances().l)") == -10000 and sums() == [0, 0]

    assert errors == [], errors
    g.close()
    b.close()
print("starting balance and the first card: ok")
