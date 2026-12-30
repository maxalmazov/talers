"""An imported backup is checked before anything is replaced. Every field of a full backup is spoiled
in turn: either the import is refused and the records stay as they were, or the app starts and draws
every screen. Run: python3 tests/import_test.py"""
import json, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# one of everything that is stored
FILL = """(() => {
  db.accounts.push({id:'usd',name:'Dollars',group:'Cash',cur:'USD'},
    {id:'card',name:'Card',group:'Credit',cur:'BYN',limit:100000,parts:[{id:'p',name:'Phone',date:today,sum:30000,months:3,first:today,paid:{}}],
     grace:{day:5,due:{kind:'days',n:20},remind:3}},
    {id:'dep',name:'Deposit',group:'Savings',cur:'BYN',deposit:{rate:1200,start:'2026-01-15',end:'2027-01-15',pay:'cap',got:{}}},
    {id:'inv',name:'Shares',group:'Investments',cur:'USD',hold:[{id:'h',name:'ACME',qty:2,cost:10,price:12,date:today}],gains:[[today,400]]});
  db.rates.USD = 3;
  const cash = db.accounts[0].id, cat = db.cats[0].id;
  db.tx.push({id:'a',date:today,t:1,type:1,acc:cash,cat,byn:500,amt:500,note:'n',desc:'d',tags:['g'],photos:['p.jpg']},
    {id:'b',date:'2026-02-01',t:2,type:2,acc:cash,to:'usd',amt:300,toAmt:100,byn:300,note:''},
    {id:'c',date:'2026-03-01',t:3,type:3,acc:cash,amt:-100,byn:-100,note:''});
  db.tags = [{id:'g',name:'tag'}];
  db.budgets = {total:10000, [cat]:500};
  saveGoal({name:'Goal',target:50000,cur:'BYN',accs:[cash]});
  saveLoan({name:'Loan',cur:'BYN',principal:1000000,rateBp:1000,rates:[],kind:'annuity',start:'2026-01-01',first:'2026-02-01',term:24,day:1,fee:0,initialFee:0,acc:'',cat:''});
  db.owes = [{id:'o',who:'Ann',mine:true,sum:100,cur:'BYN',date:today,due:'2027-01-01',back:[{id:'k',date:today,sum:10}]}];
  db.recurring = [{id:'r',name:'Rent',type:1,amount:100,acc:cash,cat,repeat:{unit:'month',every:1,start:'2026-01-05'},status:'active',pauses:[],remind:[1],occ:{},created:today,updated:today}];
  index(); save();
  return JSON.stringify(db);
})()"""

# in the page: every path of the backup, each spoiled in several ways, imported into the same records
FUZZ = """async backup => {
  const BAD = [undefined, null, 'x', -1, 1e300, true, {}, [], [null]];
  const paths = [];
  const walk = (v, p, depth) => {
    if (p.length) paths.push(p);
    if (depth > 4 || !v || typeof v !== 'object') return;
    for (const k of Array.isArray(v) ? [...v.keys()].slice(0, 2) : Object.keys(v)) walk(v[k], [...p, k], depth + 1);
  };
  walk(JSON.parse(backup), [], 0);
  const start = JSON.stringify(db), failures = [];
  let refused = 0, loaded = 0;
  confirm = () => true;
  for (const path of paths) for (const bad of BAD) {
    const d = JSON.parse(backup);
    let o = d;
    for (const k of path.slice(0, -1)) o = o[k];
    const k = path[path.length - 1];
    if (JSON.stringify(o[k]) === JSON.stringify(bad)) continue;
    if (bad === undefined) delete o[k]; else o[k] = bad;
    /* a turn of the event loop: without it the browser never frees what each screen held */
    await new Promise(next => setTimeout(next, 0));
    const what = path.join('.') + ' = ' + (bad === undefined ? 'absent' : JSON.stringify(bad));
    setDb(JSON.parse(start)); index(); save(); closePop(); closeSheet(); S.tab = 'home'; S.acc = '';
    const before = JSON.stringify(db);
    try {
      Store.pending = () => JSON.stringify(d);
      onImport(false);
      if (!$('pop').hidden) $('popbox').querySelector('button.main')?.click();
      if (JSON.stringify(db) === before) { refused++; continue; }
      loaded++;
      tryScreens();
      if (/NaN|undefined|Infinity|\\[object/.test($('view').innerText)) failures.push(what + ': shows ' + $('view').innerText.match(/.{0,30}(NaN|undefined|Infinity|\\[object).{0,20}/)[0]);
    } catch (e) {
      failures.push(what + ': ' + e.message);
    }
    if (failures.length > 40) break;
  }
  setDb(JSON.parse(start)); index(); save(); S.tab = 'home'; draw();
  return {refused, loaded, failures};
}"""

SCREENS = """window.tryScreens = () => {
  ensureCurrencies(); index();
  for (const tab of ['home','records','stats','accounts','payments','goals','loans','add']) { S.tab = tab; S.open = ''; S.edited = ''; S.edit = null; S.form = {type: 1}; draw(); }
  S.tab = 'records'; for (const sub of ['days','cal','months','totals','find']) { S.sub = sub; draw(); }
  S.sub = 'days';
  for (const page of ['', 'accs','curs','cats','backup','design','general','capital','rates']) { S.tab = 'settings'; S.edited = page; draw(); }
  S.tab = 'home'; S.edited = ''; draw();
}; 1"""

# the size limit of Io.java: reading stops as soon as there is too much
with tempfile.TemporaryDirectory() as out:
    Path(out, "LimitTest.java").write_text("""
package by.finance.app;
public class LimitTest {
    public static void main(String[] a) throws Exception {
        if (Io.readAll(new java.io.ByteArrayInputStream(new byte[100]), 100).length != 100) throw new AssertionError("at the limit");
        try {
            Io.readAll(new java.io.InputStream() {
                public int read() { return 0; }
                public int read(byte[] b, int o, int n) { return n; }
            }, 1000000);
            throw new AssertionError("an endless file was read");
        } catch (Io.TooBig expected) {
            System.out.println("a file that is too big is not read into memory: ok");
        }
    }
}
""")
    subprocess.run(["javac", "-encoding", "utf-8", "-d", out, str(ROOT / "src/by/finance/app/Io.java"), str(Path(out, "LimitTest.java"))], check=True)
    subprocess.run(["java", "-cp", out, "by.finance.app.LimitTest"], check=True)

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    g.errors = []
    g.on("pageerror", lambda e: g.errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(500)
    backup = g.evaluate(FILL)
    # charts are drawn, only not animated: well over a thousand imports are tried
    g.evaluate("Chart.defaults.animation = false; 1")
    g.evaluate(SCREENS)
    g.evaluate("tryScreens(); 1")
    assert g.errors == [], g.errors

    # an intact backup is loaded as it is
    g.evaluate("t => { Store.pending = () => t; db.tx = []; save(); onImport(false) }", backup)
    g.locator("#popbox button.main").click()
    g.wait_for_timeout(300)
    assert g.evaluate("JSON.parse(JSON.stringify(db))") == json.loads(backup)

    # a safety copy comes first: without it nothing is replaced, and it brings the records back
    g.evaluate("t => { window.__failSafety = true; db.tx = []; save(); Store.pending = () => t; onImport(false) }", backup)
    g.locator("#popbox button.main").click()
    assert "страховочную копию" in g.inner_text("#popbox") and g.evaluate("db.tx.length") == 0
    g.evaluate("t => { window.__failSafety = false; closePop(); Store.pending = () => t; onImport(false) }", backup)
    g.locator("#popbox button.main").click()
    assert g.evaluate("db.tx.length") == 3
    g.evaluate("closePop(); S.tab = 'settings'; S.edited = 'backup'; draw()")
    g.locator("main button", has_text="до загрузки файла").click()
    g.locator("#popbox button.main").click()
    assert g.evaluate("db.tx.length") == 0
    g.evaluate("t => { closePop(); Store.pending = () => t; onImport(false) }", backup)
    g.locator("#popbox button.main").click()
    g.evaluate("closePop(); 1")

    # data the check lets through but a screen cannot draw is taken back
    g.evaluate("""t => { window.__draw = SCREENS.stats; SCREENS.stats = () => { throw new Error('boom') };
      const d = JSON.parse(t); d.tx = []; Store.pending = () => JSON.stringify(d); onImport(false) }""", backup)
    g.locator("#popbox button.main").click()
    assert "boom" in g.inner_text("#popbox") and g.evaluate("db.tx.length") == 3
    assert g.evaluate("Object.keys(JSON.parse(window.name).db.tx).length") == 3
    g.evaluate("SCREENS.stats = window.__draw; closePop(); 1")

    r = g.evaluate(FUZZ, backup)
    print(r["refused"], "refused,", r["loaded"], "loaded")
    assert r["failures"] == [], "\n".join(r["failures"])
    g.close()
    b.close()
print("an import is checked before it replaces anything: ok")
