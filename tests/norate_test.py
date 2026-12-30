"""A currency without a rate is not worth a ruble: nothing is recorded or counted as if it were, and
editing a record never changes its value in rubles without a reason. Run: python3 tests/norate_test.py"""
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
    g.evaluate("""ensureCurrencies();db.rates.USD=3;
      db.accounts.push({id:'usd',name:'Dollars',group:'Cash',cur:'USD'});index();save();
      window.cat=db.cats.find(c=>c.type===0).id;
      window.byn=()=>db.tx.find(x=>x.id===window.id).byn;
      window.edit=(id,change)=>{const old=db.tx.find(x=>x.id===id),f=entryDefaults({type:old.type},old);
        Object.assign(f,change);return saveEntry(f,id)};1""")

    # a change of a comment leaves the value in rubles alone, whatever happened to the rate
    g.evaluate("window.id=saveEntry(entryDefaults({type:0,acc:'usd',cat:window.cat,amt:'100'})).record.id")
    assert g.evaluate("byn()") == 30000
    g.evaluate("db.rates.USD=4")
    assert g.evaluate("edit(window.id,{note:'a'}).error") is None and g.evaluate("byn()") == 30000
    g.evaluate("delete db.rates.USD")
    assert g.evaluate("edit(window.id,{note:'b'}).error") is None and g.evaluate("byn()") == 30000, "edit without a rate"
    g.evaluate("db.tx.push({id:'adj',date:today,t:1,type:7,acc:'usd',amt:-10000,byn:-25000,note:''});index()")
    for rate in ("db.rates.USD=4", "delete db.rates.USD"):
        g.evaluate(rate)
        assert g.evaluate("edit('adj',{note:'c'}).error") is None, "a correction with a minus"
        assert g.evaluate("db.tx.find(x=>x.id==='adj').byn") == -25000

    # without a rate 1 000 $ cannot be recorded
    g.evaluate("delete db.rates.USD;db.tx=[];index();save()")
    assert g.evaluate("!!saveEntry(entryDefaults({type:0,acc:'usd',cat:window.cat,amt:'1000'})).error"), "1000 $ saved as 1000 Br"
    assert g.evaluate("!!writeRecord({type:0,date:today,acc:'usd',amt:100000,cat:window.cat}).error")
    assert g.evaluate("db.tx.length") == 0
    # an exchange says the value itself: the rubles of the other side
    g.evaluate("window.byn0=db.accounts[0].id")
    got = g.evaluate("saveEntry(entryDefaults({type:2,acc:'usd',to:window.byn0,amt:'10',toAmt:'31'})).record")
    assert got["byn"] == 3100 and got["amt"] == 1000, got
    # and no second sum is made up from a rate that is not there
    f = g.evaluate("(()=>{const f=entryDefaults({type:2,acc:window.byn0,to:'usd',amt:'100'});linkRate(f);return [f.toAmt,atRate(10000,'BYN','USD')]})()")
    assert f == ["", 0], f

    # money already on such an account is not counted as rubles, and the screens say so
    g.evaluate("""db.tx=[{id:'old',date:today,t:1,type:0,acc:'usd',cat:window.cat,amt:100000,byn:100000,note:''}];index();save()""")
    assert g.evaluate("toByn(worthOf(A.usd,balances().usd),'usd')") == 0
    assert g.evaluate("exchange(100000,'USD','BYN')") == 0 and g.evaluate("canExchange('USD','BYN')") is False
    for tab, settings in (("home", ""), ("accounts", "")):
        g.evaluate(f"S.tab='{tab}';S.edited='{settings}';draw()")
        assert "без курса" in g.inner_text("main").lower(), tab

    # a debt is not moved to an account it cannot be counted on
    g.evaluate("""db.owes=[{id:'o',who:'x',cur:'BYN',sum:100,date:today,mine:true,back:[],acc:db.accounts[0].id}];""")
    assert g.evaluate("moveOwe(db.owes[0],'usd')") != ""

    # an account in such a currency asks for the rate first; the National Bank's is offered when known
    g.evaluate("db.accounts=db.accounts.filter(a=>a.id!=='usd');db.tx=[];index();db.rc={nbrb:{usd:3.25,date:today}};save()")
    g.evaluate("S.tab='settings';S.edited='accs';draw()")
    card = g.locator("main .card").filter(has_text="Новый счёт")
    card.locator("input[placeholder='Название счёта']").fill("New dollars")
    card.locator("button.pick").nth(1).click()
    g.locator("#popbox button", has_text="$ ·").click()
    rate = card.locator(".rate-need input")
    assert rate.input_value() == "3,25"
    rate.fill("")
    card.locator("button", has_text="Добавить счёт").click()
    assert g.evaluate("db.accounts.some(a=>a.cur==='USD')") is False, "added without a rate"
    if g.evaluate("!$('pop').hidden"):
        g.evaluate("closePop()")
    rate.fill("3,3")
    card.locator("button", has_text="Добавить счёт").click()
    assert g.evaluate("[db.rates.USD,db.accounts.some(a=>a.cur==='USD')]") == [3.3, True]

    # a small rate is not rounded away
    g.evaluate("keepRate('USD',3e-9)")
    assert g.evaluate("db.rates.USD") == 3e-9

    # a Money Manager file has to say some number: 1 for a foreign currency is read as no rate
    rates = g.evaluate("""convert({cur:[['u1','BYN','1'],['u2','USD','1'],['u3','EUR',''],['u4','RUB','0.035']],
      groups:[],accounts:[],cats:[],tx:[],tags:[],budgets:[],deleted:[]}).rates""")
    assert rates == {"BYN": 1, "RUB": 0.035}, rates

    assert errors == [], errors
    b.close()
print("no rate: nothing is counted as rubles: ok")
