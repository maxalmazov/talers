"""Cents are never lost to the number of digits shown: they are taken as typed, shown when there are
any, and a change of a comment leaves the sum alone, on the phone and on a computer.
Run: python3 tests/cents_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
PAGE = ROOT / "assets/pc_test_page.html"

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate("ensureCurrencies();1")
    assert g.evaluate("[db.cur.USD.dec,db.cur.RUB.dec]") == [2, 2], "new installations"

    # a currency set to show no digits
    g.evaluate("""db.cur.USD.dec=0;db.rates.USD=3;
      db.accounts.push({id:'usd',name:'Dollars',group:'Cash',cur:'USD'});index();save();1""")
    assert g.evaluate("[num(1275,0),num(1275,1),num(1300,0),num(-50,0)]") == ["12,75", "12,75", "13", "−0,50"]

    # typed with the keypad of the phone's form
    g.evaluate("window.cat=db.cats.find(c=>c.type===0).id;S.tab='add';S.form={type:0,acc:'usd',cat:window.cat};draw()")
    g.locator("[data-sum=amt]").click()
    for key in "12,75":
        g.locator("#sheet button", has_text=key).first.click()
    g.locator("#sheet button", has_text="Готово").click()
    assert g.locator("[data-sum=amt]").input_value() == "12,75"
    id_ = g.evaluate("saveEntry(entryDefaults(S.form)).record.id")
    value = lambda: g.evaluate(f"(x=>[x.amt,x.byn])(db.tx.find(x=>x.id==='{id_}'))")
    assert value() == [1275, 3825]

    # a change of the comment on the computer, with the same data
    data = g.evaluate("JSON.stringify(db)")
    PAGE.write_text((ROOT / "assets/index.html").read_text().replace('src="js/app.js"', 'src="js/pc.js"')
                    .replace("</body>", '<link rel="stylesheet" href="pc/pc.css"></body>'))
    g = b.new_page(viewport={"width": 1300, "height": 850})
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script("window.PC = true; localStorage.setItem('talers', %s)" % json.dumps(data))
    g.goto(PAGE.as_uri()); g.wait_for_timeout(600)
    g.evaluate(f"entryPanel('{id_}')")
    box = g.locator("[data-field=amt] input")
    assert box.input_value() == "12,75"
    box.focus(); box.blur()
    assert box.input_value() == "12,75", box.input_value()
    note = g.locator("[data-field=note] input")
    note.fill("lunch")
    note.press("Enter")
    assert g.evaluate(f"db.tx.find(x=>x.id==='{id_}').note") == "lunch" and value() == [1275, 3825]

    assert errors == [], errors
    b.close()
PAGE.unlink()
print("cents are kept: ok")
