"""A change that could not be saved is not reported as done: the form stays, nothing is kept in
memory, and trying again makes one record. Run: python3 tests/unsaved_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
FAIL = "if(!window.write)window.write=Store.dbWrite;Store.dbWrite=()=>'';1"
MEND = "Store.dbWrite=window.write;$('pop').hidden=true;$('toast').hidden=true;1"

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    count = lambda what: g.evaluate(what)

    def told_only_the_failure():
        assert "Не удалось сохранить данные" in g.inner_text("#popbox") and count("$('pop').hidden") is False
        assert count("$('toast').hidden") is True, g.inner_text("#toast")

    # the record form
    g.evaluate("""window.cat=db.cats.find(c=>c.type===1&&!db.cats.some(k=>k.parent===c.id)).id;
      S.tab='add';S.form={type:1,cat:window.cat,amt:'5'};draw();1""")
    g.evaluate(FAIL)
    g.locator("main button.main", has_text="Добавить").click()
    told_only_the_failure()
    assert count("db.tx.length") == 0 and count("[S.tab,S.form.amt]") == ["add", "5"]
    g.evaluate(MEND)
    g.locator("main button.main", has_text="Добавить").click()
    assert count("[db.tx.length,saved.tx.size]") == [1, 1]

    # a change of a record that fails leaves it as it was
    g.evaluate(FAIL)
    g.evaluate("""const b=document.createElement('button');
      b.onclick=()=>window.why=saveEntry(entryDefaults({type:1,amt:'9'},db.tx[0]),db.tx[0].id).error;b.click();1""")
    assert g.evaluate("!!window.why")
    assert count("db.tx.map(x=>x.amt)") == [500]
    g.evaluate(MEND)

    # a new account
    g.evaluate("S.tab='settings';S.edited='accs';draw()")
    card = g.locator("main .card").filter(has_text="Новый счёт")
    card.locator("input[placeholder='Название счёта']").fill("Wallet")
    n = count("db.accounts.length")
    g.evaluate(FAIL)
    card.locator("button", has_text="Добавить счёт").click()
    told_only_the_failure()
    assert count("db.accounts.length") == n and card.locator("input[placeholder='Название счёта']").input_value() == "Wallet"
    g.evaluate(MEND)
    card.locator("button", has_text="Добавить счёт").click()
    assert count("db.accounts.filter(a=>a.name==='Wallet').length") == 1

    # a window: a new debt
    g.evaluate("closePop();closeSheet();db.lastAcc='';S.tab='home';draw();oweForm()")
    g.locator("#sheet input[placeholder='Имя']").fill("Ann")
    g.locator("#sheet input[aria-label='Сумма']").first.fill("10")
    g.evaluate(FAIL)
    g.locator("#sheet button.main", has_text="Сохранить").click()
    told_only_the_failure()
    assert count("$('shade').hidden") is False and count("owes().length") == 0 and count("db.tx.length") == 1
    g.evaluate(MEND)
    g.locator("#sheet button.main", has_text="Сохранить").click()
    assert count("owes().length") == 1

    # what was restored is what the database holds
    assert g.evaluate("Object.keys(changesSince(db).out.meta).length+changesSince(db).out.tx.length") == 0
    assert errors == [], errors
    b.close()
print("a failed save is not told as done: ok")
