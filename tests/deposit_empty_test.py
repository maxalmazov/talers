"""Interest of every missed day of a deposit, the first planned purchase on a clean install, and a new
record without any account. Run: python3 tests/deposit_empty_test.py"""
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
    sheet = g.locator("#sheet")

    # opened on 10 July, looked at on 30 December: five months have no record
    g.evaluate("""db.accounts = [{id:'cash', name:'Cash', group:'Cash', cur:'BYN'},
        {id:'dep', name:'Deposit', group:'Savings', cur:'BYN', deposit:{rate:1200, start:'2026-07-10', pay:'cap'}}];
      db.tx = [{id:'in', date:'2026-07-10', t:1, type:2, acc:'cash', to:'dep', amt:100000, toAmt:100000, byn:100000}];
      db.accounts[1].deposit.cat = db.cats.find(c => c.type === 0).id; index(); save(); accountPlan(db.accounts[1]); 1""")
    offers = sheet.locator("button", has_text="Записать проценты")
    assert offers.count() == 5, offers.count()
    days = []
    for left in (5, 4, 3, 2, 1):
        assert offers.count() == left, (left, offers.count())
        offers.first.click()
        # the interest goes to the deposit itself
        sheet.locator(".field", has_text="На счёт").locator("button").click()
        g.locator("#pop button", has_text="Deposit").click()
        sheet.locator("button.main").first.click(); g.wait_for_timeout(120)
        days = g.evaluate("db.tx.filter(x => x.type === 0).map(x => x.date)")
    assert days == ["2026-08-10", "2026-09-10", "2026-10-10", "2026-11-10", "2026-12-10"], days
    assert offers.count() == 0

    # a clean install has no purchases list at all
    g.evaluate("closeSheet(); delete db.buy; save(); purchaseSheet('01'); 1")
    sheet.locator("input").nth(0).fill("Tyres")
    sheet.locator("input").nth(1).fill("300")
    g.evaluate("""[...document.querySelectorAll('#sheet button')].find(x => /Категория/.test(x.textContent)).click(); 1""")
    g.locator("#pop button", has_text="Еда").first.click(); g.wait_for_timeout(100)
    if g.locator("#pop").is_visible():
        g.locator("#pop button", has_text="Еда").first.click(); g.wait_for_timeout(100)
    sheet.locator("button.main", has_text="Сохранить").click(); g.wait_for_timeout(100)
    assert g.evaluate("db.buy && db.buy['01'].map(x => [x.name, x.sum])") == [["Tyres", 30000]]

    # no accounts: "+" says what to do first
    g.evaluate("closeSheet(); db.accounts.forEach(a => a.gone = true); index(); save(); S.tab = 'home'; draw(); 1")
    g.get_by_label("Новая запись").click(); g.wait_for_timeout(150)
    assert g.locator("#view", has_text="Сначала добавьте счёт").is_visible()
    g.locator("#view button", has_text="Добавить счёт").click(); g.wait_for_timeout(150)
    assert g.evaluate("[S.tab, S.edited]") == ["settings", "accs"]
    assert errors == [], errors
    g.close()
    b.close()
print("deposit days, first purchase, no accounts: ok")
