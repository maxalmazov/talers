"""The day changes while the app is open: a new record gets the new date, a chosen date stays, the
typed form is not lost and payments become overdue; on a computer too. Run: python3 tests/today_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
STUB = (ROOT / "tests/stub.js").read_text()
PAGE = ROOT / "assets/pc_test_page.html"

with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []

    def open_at(url, script, width):
        g = b.new_page(viewport={"width": width, "height": 800})
        g.on("pageerror", lambda e: errors.append(str(e)))
        g.clock.install(time="2026-12-31T23:59:00")
        g.add_init_script(script)
        g.goto(url)
        g.clock.run_for(800)
        return g

    g = open_at((ROOT / "assets/index.html").as_uri(), STUB, 360)
    g.evaluate("""db.recurring=[{id:'r',name:'Rent',type:1,acc:db.accounts[0].id,cat:db.cats.find(c=>c.type===1).id,amount:100,
        repeat:{unit:'month',every:1,start:'2026-12-31'},status:'active',pauses:[],remind:[],occ:{}}];save();
      window.cat=db.cats.find(c=>c.type===1&&!db.cats.some(k=>k.parent===c.id)).id;
      S.tab='add';S.form={type:1,cat:window.cat,amt:'5'};draw()""")
    assert g.evaluate("[today,S.form.date,overdue().length]") == ["2026-12-31", "2026-12-31", 0]
    data = g.evaluate("JSON.stringify(db)")
    g.clock.run_for(120_000)
    assert g.evaluate("[today,S.anchor,S.to,S.from]") == ["2027-01-01"] * 4
    assert g.evaluate("[S.form.date,S.form.amt]") == ["2027-01-01", "5"], "the open form follows the day"
    assert g.evaluate("overdue().length") == 1
    assert g.evaluate("saveEntry(entryDefaults(S.form)).record.date") == "2027-01-01"
    # a date the person chose stays; so does a period they chose
    g.evaluate("S.form={type:1,cat:window.cat,amt:'5',date:'2027-01-01'};S.anchor='2026-05-05';draw()")
    g.clock.set_system_time("2027-02-01T00:00:10")
    g.clock.run_for(40_000)
    assert g.evaluate("[today,S.form.date,S.anchor]") == ["2027-02-01", "2027-01-01", "2026-05-05"]

    # the computer: the panel with a new record
    PAGE.write_text((ROOT / "assets/index.html").read_text().replace('src="js/app.js"', 'src="js/pc.js"')
                    .replace("</body>", '<link rel="stylesheet" href="pc/pc.css"></body>'))
    g = open_at(PAGE.as_uri(), "window.PC = true; localStorage.setItem('talers', %s)" % json.dumps(data), 1300)
    g.evaluate("entryPanel(null)")
    date = g.locator("#pc-panel [data-field=date] input")
    g.locator("#pc-panel [data-field=amt] input").fill("7")
    assert date.input_value() == "2026-12-31"
    g.clock.run_for(120_000)
    assert date.input_value() == "2027-01-01"
    assert g.locator("#pc-panel [data-field=amt] input").input_value() == "7"
    date.fill("2026-12-30")
    g.clock.set_system_time("2027-01-02T00:00:10")
    g.clock.run_for(40_000)
    assert date.input_value() == "2026-12-30"

    assert errors == [], errors
    b.close()
PAGE.unlink()
print("the day changes: ok")
