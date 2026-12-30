"""In one currency a transfer receives what was sent: a payment changed for one date, confirmed from
the list, from its window or after a restart. Old transfers with two sums are listed and put right on
the user's word. Run: python3 tests/transfer_sum_test.py"""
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
      db.accounts.push({id:'x',name:'One',group:'Cash',cur:'BYN'},{id:'y',name:'Two',group:'Cash',cur:'BYN'});
      db.tx=[];db.recurring=[{id:'r',name:'Save up',type:2,acc:'x',to:'y',amount:10000,toAmount:10000,
        repeat:{unit:'day',every:1,start:shiftDays(today,-60)},status:'active',pauses:[],remind:[],occ:{}}];
      index();save();
      window.capital=()=>Object.values(balances()).reduce((s,v)=>s+v,0);
      window.odd=()=>db.tx.filter(x=>x.type===2&&x.toAmt!==x.amt).length;1""")
    start = g.evaluate("capital()")

    # 100 changed to 250 and paid with the others from the list
    g.evaluate("changeOne(rules()[0],shiftDays(today,-3),{amount:25000})")
    g.evaluate("S.tab='payments';S.payView='agenda';S.payRange=30;draw()")
    pay = g.evaluate("occurrence(rules()[0],shiftDays(today,-3)).pay")
    assert pay["toAmount"] == 25000, pay
    g.locator("main input[type=checkbox]").first.wait_for()
    for box in g.locator("main input[type=checkbox]").all():
        box.check()
    g.locator("main button", has_text="Оплатить отмеченные").click()
    g.locator("#popbox button.main").click()
    assert g.evaluate("db.tx.length") > 0 and g.evaluate("odd()") == 0, g.evaluate("db.tx")
    assert g.evaluate("capital()") == start

    # random chains: change a date, pay it, take a payment back, reload from what was saved
    g.evaluate("""let seed=7;const rnd=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
      for(let i=0;i<200;i++){
        const r=rules()[0],date=shiftDays(today,-rnd(55)),o=occurrence(r,date),k=rnd(4);
        if(k===0)changeOne(r,date,{amount:100+rnd(90000)});
        else if(k===1&&o.status!=='completed')confirm(o,{...expected(o)},persist);
        else if(k===2&&o.status!=='completed')confirm(o,{...expected(o),amount:100+rnd(90000),toAmount:o.pay.toAmount},persist);
        else if(k===3&&o.tx){db.tx.splice(db.tx.indexOf(o.tx),1);index();reopen(occurrence(r,date));}
      }
      index();save();1""")
    assert g.evaluate("db.tx.length") > 20
    assert g.evaluate("odd()") == 0 and g.evaluate("capital()") == start
    g.reload(); g.wait_for_timeout(400)
    g.evaluate("""window.capital=()=>Object.values(balances()).reduce((s,v)=>s+v,0);
      window.odd=()=>db.tx.filter(x=>x.type===2&&x.toAmt!==x.amt).length;1""")
    assert g.evaluate("odd()") == 0 and g.evaluate("capital()") == start

    # transfers saved wrong before: listed, changed only when confirmed, and can be put back
    g.evaluate("""db.tx.push({id:'bad',date:today,t:1,type:2,acc:'x',to:'y',amt:25000,toAmt:10000,byn:25000,note:''});
      index();save();S.tab='home';draw()""")
    assert g.evaluate("capital()") == start - 15000
    g.locator(".odd-transfers button").first.click()
    assert g.evaluate("odd()") == 1
    g.locator("#sheet button", has_text="Исправить").click()
    assert g.evaluate("odd()") == 1, "changed before the confirmation"
    g.locator("#popbox button.main").click()
    assert g.evaluate("odd()") == 0 and g.evaluate("capital()") == start
    g.evaluate("S.tab='settings';S.edited='accs';draw()")
    g.locator("main button", has_text="Отменить исправление").click()
    g.locator("#popbox button.main").click()
    assert g.evaluate("odd()") == 1

    assert errors == [], errors
    b.close()
print("a transfer in one currency receives what was sent: ok")
