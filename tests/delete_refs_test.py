"""Deleting a category moves every link to it; deleting an account with money says what that does to
the net worth. Run: python3 tests/delete_refs_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

FILL = """(() => {
  const acc = db.accounts[0].id;
  db.cats.push({id:'bank', name:'Bank', type:1, parent:''}, {id:'int', name:'Interest', type:1, parent:'bank'},
    {id:'new', name:'Charges', type:1, parent:''}, {id:'inc', name:'Gift', type:0, parent:''}, {id:'inc2', name:'Other income', type:0, parent:''});
  db.accounts.push({id:'debt', name:'Loan debt', group:'Debt', cur:'BYN'});
  db.accounts.push({id:'dep', name:'Deposit', group:'Savings', cur:'BYN', deposit:{rate:10, start:'2026-01-01', pay:'add', cat:'inc'}});
  db.tx = [{id:'in', date:'2026-01-01', t:1, type:0, acc, cat:'inc', amt:100000, byn:100000},
           {id:'i1', date:'2026-03-05', t:2, type:1, acc, cat:'int', amt:5000, byn:5000},
           {id:'r1', date:'2026-04-05', t:3, type:1, acc, cat:'int', amt:100, byn:100}];
  index();
  saveLoan({name:'Car', cur:'BYN', rates:[], kind:'annuity', fee:0, initialFee:0, acc:'debt', cat:'bank',
    principal:1200000, rateBp:1200, start:'2026-01-05', first:'2026-02-05', term:12, day:5});
  const r = addRule({name:'Fee', type:1, amount:100, acc, cat:'int', remind:[], repeat:{unit:'month', every:1, start:'2026-04-05'}});
  confirm(occurrences('2026-04-05','2026-04-05')[0], {...expected(occurrences('2026-04-05','2026-04-05')[0])}, () => true);
  changeOne(r, '2027-02-05', {cat:'int', amount:200});
  db.budgets = {int: 3000, new: 1000}; db.bfrom = {int: [['2026-06', 4000]]}; db.bm = {'2026-12': {new: 500}};
  db.buy = {'12': [{id:'b', name:'Insurance', cat:'int', sum:700}]};
  db.widgets = {quick: {cats: ['int', 'new']}};
  index(); save();
})(); 1"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-30T12:00:00")
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    g.evaluate(FILL)

    interest = "interestPaid(db.loans[0], '2026')"
    before = g.evaluate(interest)
    assert before > 0

    def remove(cat, target):
        g.evaluate(f"removeSheet(db.cats.find(c => c.id === '{cat}'))")
        text = g.inner_text("#sheet")
        g.locator("#sheet button.pick").first.click()
        g.locator("#pop button", has_text=target).first.click()
        g.locator("#sheet button.main", has_text="Удалить").click()
        g.wait_for_timeout(150)
        return text

    text = remove("int", "Charges")
    for part in ("Записей: 3", "Регулярных платежей: 1", "Бюджет", "Запланированных покупок: 1"):
        assert part in text, (part, text)
    assert g.evaluate(interest) == before
    assert g.evaluate("[rules()[0].cat, rules()[0].occ['2027-02-05'].change.cat, rules()[0].occ['2026-04-05'].expected.cat]") == ["new"] * 3
    assert g.evaluate("(() => { const o = occurrences('2027-01-05','2027-01-05')[0]; return confirm(o, expected(o), () => true).tx.cat })()") == "new"
    # the two budgets are put together, month by month
    assert g.evaluate("['2026-05','2026-07','2026-12'].map(m => baseBudget(m).new)") == [4000, 5000, 4500]
    assert g.evaluate("[db.budgets.int, db.bfrom.int, db.buy['12'][0].cat, db.widgets.quick.cats]") == [None, None, "new", ["new"]]

    # the category the loan itself names, and the one a deposit pays into
    g.evaluate("db.tx.push({id:'i2', date:'2026-05-05', t:9, type:1, acc:db.accounts[0].id, cat:'bank', amt:40, byn:40}); index(); save(); 1")
    before = g.evaluate(interest)
    assert "Кредитов: 1" in remove("bank", "Charges")
    assert g.evaluate("db.loans[0].cat") == "new" and g.evaluate(interest) == before
    assert "Вкладов: 1" in remove("inc", "Other income")
    assert g.evaluate("db.accounts.find(a => a.id === 'dep').deposit.cat") == "inc2"

    # an account with money: the change of the net worth is told before it is deleted
    g.evaluate("S.tab='settings'; 1")
    g.evaluate("accountSheet(db.accounts[0])")
    g.locator("#sheet button", has_text="Удалить счёт").click()
    asked = g.inner_text("#pop").replace("\xa0", " ")
    worth = g.evaluate("toByn(balances()[db.accounts[0].id], db.accounts[0].id)")
    assert "Капитал изменится на " in asked and ("−" if worth > 0 else "+") in asked, (worth, asked)
    assert errors == [], errors
    g.close()
    b.close()
print("deleting a category or an account: ok")
