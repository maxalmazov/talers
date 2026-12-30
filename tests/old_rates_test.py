"""Records counted one to one while their currency had no rate are listed and recalculated only on
the user's word; a currency in use cannot be deleted. Run: python3 tests/old_rates_test.py"""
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
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate("""ensureCurrencies();
      db.accounts.push({id:'usd',name:'Dollars',group:'Cash',cur:'USD'},{id:'br',name:'Rubles',group:'Cash',cur:'BYN'});
      const r=(id,o)=>({id,date:today,t:1,note:'',...o});
      db.tx=[r('a',{type:0,acc:'usd',cat:'c',amt:10000,byn:10000}),
        r('b',{type:1,acc:'usd',cat:'c',amt:2000,byn:2000}),
        r('adj',{type:7,acc:'usd',amt:-500,byn:-500}),
        r('out',{type:2,acc:'usd',to:'br',amt:1000,toAmt:3100,byn:1000}),
        r('good',{type:0,acc:'usd',cat:'c',amt:100,byn:320}),
        r('byn',{type:0,acc:'br',cat:'c',amt:100,byn:100})];
      db.rates.USD=3;index();save();""")
    ids = lambda: g.evaluate("oneToOne().map(x=>x.id).sort()")
    assert ids() == ["a", "adj", "b", "out"], ids()
    values = lambda: g.evaluate("Object.fromEntries(db.tx.map(x=>[x.id,x.byn]))")
    before = values()

    # the home screen says there are some; nothing has changed by itself
    g.evaluate("S.tab='home';draw()")
    g.locator(".one-to-one button").first.click()
    assert values() == before
    sheet = g.locator("#sheet")
    assert sheet.locator("input[type=checkbox]").count() == 4
    sheet.locator("label", has_text="+20").locator("input").uncheck()
    sheet.locator("button", has_text="Пересчитать").click()
    assert values() == before, "changed before the confirmation"
    g.locator("#popbox button.main, #popbox button.danger").first.click()
    after = values()
    assert after == {**before, "a": 30000, "adj": -1500, "out": 3100}, after
    assert g.evaluate("saved.tx.size") == 6

    # and can be taken back
    g.evaluate("S.tab='settings';S.edited='curs';draw()")
    g.locator("main button", has_text="Отменить пересчёт").click()
    g.locator("#popbox button.main, #popbox button.danger").first.click()
    assert values() == before

    # a failed save leaves the records as they were
    g.evaluate("window.w=Store.dbWrite;Store.dbWrite=()=>'error'")
    assert g.evaluate("recalc(oneToOne(),3)") is False and values() == before
    g.evaluate("Store.dbWrite=window.w;closePop()")

    # a currency in use is not deleted, and what holds it is named
    g.evaluate("""db.cur.GBP={sym:'£',name:'Pound',dec:2};db.rates.GBP=4;
      db.goals=[{id:'g',name:'Trip',cur:'GBP',target:1,moves:[],accs:[],status:'active'}];
      db.owes=[{id:'o',who:'Ann',cur:'GBP',sum:1,date:today,mine:true,back:[]}];
      db.loans=[{id:'l',name:'Car',cur:'GBP'}];save()""")
    used = g.evaluate("currencyUsers('GBP')")
    assert len(used) == 3 and all(any(w in u for u in used) for w in ("Trip", "Ann", "Car")), used
    assert len(g.evaluate("currencyUsers('USD')")) == 1
    g.evaluate("db.owes=[];db.loans=[];currencySheet('GBP')")
    g.locator("#sheet button", has_text="Удалить").click()
    assert "Trip" in g.inner_text("body") and g.evaluate("!!db.cur.GBP")
    assert g.evaluate("$('pop').hidden") is False

    assert errors == [], errors
    b.close()
print("old records without a rate: ok")
