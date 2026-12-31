"""Savings goals and the loan planner in the app: python3 tests/plans_ui_test.py

Runs the real screens in a browser with tests/stub.js for the Java bridge: forms, validation,
account-linked goals, persistence across restarts, JSON backup and restore, and that net worth
never changes because of goals or loans.
"""
import json, sqlite3, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import mm_sql
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
sys.argv = sys.argv[:1]

BASE = {
    "v": 2, "rates": {"BYN": 1, "USD": 3}, "budgets": {},
    "cur": {"BYN": {"name": "Belarusian ruble", "sym": "Br", "dec": 2}, "USD": {"name": "US dollar", "sym": "$", "dec": 2}},
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"},
                 {"id": "usd", "name": "Dollars", "group": "Savings", "cur": "USD"},
                 {"id": "debt", "name": "Debt", "group": "Loan", "cur": "BYN"}],
    "cats": [{"id": "food", "name": "food", "type": 1, "parent": ""}, {"id": "pay", "name": "salary", "type": 0, "parent": ""},
             {"id": "fee", "name": "bank commission", "type": 1, "parent": ""}],
    "tx": [{"id": "in1", "date": "2026-11-01", "t": 1, "type": 0, "acc": "card", "cat": "pay", "amt": 200000, "byn": 200000, "note": ""},
           {"id": "in2", "date": "2026-11-01", "t": 2, "type": 0, "acc": "usd", "cat": "pay", "amt": 100000, "byn": 300000, "note": ""},
           {"id": "loan", "date": "2026-10-01", "t": 1, "type": 3, "acc": "debt", "amt": -1000000, "byn": -1000000, "note": ""}],
}


def page(b, data):
    g = b.new_page(viewport={"width": 390, "height": 860})
    g.errors = []
    g.on("pageerror", lambda e: g.errors.append(str(e)))
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(data))};\n" + STUB)
    g.goto(URL); g.wait_for_timeout(500)
    return g


def choose(g, n, label):
    """Picks an option of the n-th list picker in the open sheet."""
    g.locator("#sheet button.pick").nth(n).click()
    g.locator("#pop .options button", has_text=label).first.click()


def sheet_fill(g, values):
    """Fills the open sheet's inputs by placeholder or aria-label."""
    for key, value in values.items():
        box = g.locator(f"#sheet input[placeholder='{key}'], #sheet input[aria-label='{key}']").first
        box.fill(value)


def goals_ui(b):
    g = page(b, BASE)
    worth = "Object.values(balances()).length && db.accounts.reduce((s,a)=>s+toByn(balances()[a.id]||0,a.id),0)"
    before = g.evaluate(worth)
    g.evaluate("S.tab='goals';draw()")
    assert "＋ Новая цель" in g.inner_text("main"), "empty state with a button"

    # an independent goal with an amount already saved; validation first
    g.click("text=＋ Новая цель")
    g.click("#sheet .main")
    assert "Введите название" in g.inner_text("#sheet") and "больше нуля" in g.inner_text("#sheet")
    sheet_fill(g, {"Название": "Отпуск", "Сумма цели": "1000", "Уже отложено (необязательно)": "250"})
    g.fill("#sheet input[aria-label='Срок']", "2027-12-31")
    g.click("#sheet .main"); g.wait_for_timeout(200)
    goal = g.evaluate("db.goals[0]")
    assert [goal["name"], goal["target"], goal["cur"], goal["status"], len(goal["moves"])] == ["Отпуск", 100000, "BYN", "active", 1], goal
    assert "25%" in g.inner_text("main") and "Откладывать в месяц" in g.inner_text("main")

    # take out more than saved: refused; then a contribution and a withdrawal
    g.click("text=Снять"); sheet_fill(g, {"Сумма": "300"}); g.click("#sheet .main")
    assert "больше, чем отложено" in g.inner_text("#sheet")
    sheet_fill(g, {"Сумма": "50"}); g.click("#sheet .main"); g.wait_for_timeout(150)
    g.click("text=Пополнить"); sheet_fill(g, {"Сумма": "100", "Комментарий": "премия"}); g.click("#sheet .main"); g.wait_for_timeout(150)
    assert g.evaluate("goalProgress(db.goals[0]).saved") == 30000
    assert "премия" in g.inner_text("main")

    # editing the target does not touch the history
    moves = g.evaluate("JSON.stringify(db.goals[0].moves)")
    g.click("text=Изменить"); sheet_fill(g, {"Сумма цели": "1200"}); g.click("#sheet .main"); g.wait_for_timeout(150)
    assert g.evaluate("[db.goals[0].target, JSON.stringify(db.goals[0].moves)]") == [120000, moves]

    # pause, resume, complete, archive, restore
    for button, status in [("Пауза", "paused"), ("Возобновить", "active"), ("Выполнена", "completed"),
                           ("Вернуть в работу", "active"), ("В архив", "archived"), ("Из архива", "active")]:
        g.locator("main button", has_text=button).first.click(); g.wait_for_timeout(100)
        assert g.evaluate("db.goals[0].status") == status, button
    assert g.evaluate("db.goals[0].done") is None

    # two goals on one account cannot take the same money (card holds 2000)
    g.evaluate("S.goal='';draw()")
    for name, amount in [("Подушка", "1500"), ("Ремонт", "800")]:
        g.evaluate("S.goal='';draw()")
        g.click("text=＋ Новая цель")
        sheet_fill(g, {"Название": name, "Сумма цели": "3000"})
        g.locator("#sheet .pick").first.click(); g.locator("#pop .acc-pick button", has_text="Card").click(); g.click("#pop button.main")
        if amount:
            sheet_fill(g, {"Уже отложено (необязательно), BYN": amount})
        g.click("#sheet .main"); g.wait_for_timeout(150)
        if name == "Ремонт":
            assert "нет столько свободных денег" in g.inner_text("#sheet"), "second goal over-allocates"
            assert g.evaluate("db.goals.length") == 2, "a refused goal is not kept"
            sheet_fill(g, {"Уже отложено (необязательно), BYN": "500"}); g.click("#sheet .main"); g.wait_for_timeout(150)
    share = g.evaluate("accountShare('card')")
    assert [share["balance"], share["allocated"], share["free"], share["short"]] == [200000, 200000, 0, False], share
    # money spent from the account: the goals share what is left, never more than the balance
    g.evaluate("db.tx.push({id:'spent',date:'2026-11-10',t:3,type:1,acc:'card',cat:'food',amt:100000,byn:100000,note:''});index();save()")
    saved = g.evaluate("db.goals.filter(x=>x.accs.includes('card')).map(x=>goalProgress(x).saved)")
    assert sum(saved) <= 100000 and saved == [75000, 25000], saved
    assert g.evaluate(worth) == before - 100000, "net worth changes only by the expense, never by goals"
    # a transfer between accounts is not a contribution
    g.evaluate("db.tx.push({id:'tr',date:'2026-11-11',t:4,type:2,acc:'usd',to:'card',amt:10000,byn:30000,toAmt:30000,note:''});index();save()")
    assert g.evaluate("db.goals.filter(x=>x.accs.includes('card')).map(x=>x.moves.length)") == [1, 1]
    # a deleted account: the goal says so and holds nothing
    g.evaluate("A.card.gone=true;db.accounts.find(a=>a.id==='card').gone=true;save()")
    assert g.evaluate("db.goals.filter(x=>x.accs.includes('card')).map(x=>goalProgress(x).saved)") == [0, 0]
    g.evaluate("S.goal=db.goals[1].id;draw()")
    assert "Счёт этой цели удалён" in g.inner_text("main")
    g.evaluate("A.card.gone=false;db.accounts.find(a=>a.id==='card').gone=false;save()")

    # a goal in dollars: totals convert through the rates
    g.evaluate("S.goal='';draw()")
    g.click("text=＋ Новая цель")
    sheet_fill(g, {"Название": "Машина", "Сумма цели": "100", "Уже отложено (необязательно)": "10"})
    choose(g, 1, "USD")
    g.click("#sheet .main"); g.wait_for_timeout(150)
    assert g.evaluate("[db.goals[3].cur, exchange(db.goals[3].target,'USD','BYN')]") == ["USD", 30000]

    # reorder and delete
    ids = g.evaluate("db.goals.map(x=>x.id)")
    g.locator("main button", has_text="Выше в списке").click(); g.wait_for_timeout(100)
    assert g.evaluate("db.goals.map(x=>x.id)") == ids[:2] + [ids[3], ids[2]]
    g.locator("main button", has_text="Удалить").last.click(); g.click("#pop .main"); g.wait_for_timeout(150)
    assert g.evaluate("db.goals.length") == 3 and g.evaluate("S.goal") == ""
    assert g.evaluate(worth) == before - 100000

    # the list: totals, sections
    text = g.inner_text("main").lower()
    assert "все активные цели" in text and "активные" in text
    assert g.errors == [], g.errors

    # survives a restart (SQLite meta in the app, the stub keeps it across reloads)
    kept = g.evaluate("JSON.stringify(db.goals)")
    g.reload(); g.wait_for_timeout(500)
    assert g.evaluate("JSON.stringify(db.goals)") == kept

    # JSON backup and restore; a backup from before goals restores without them
    backup = g.evaluate("JSON.stringify(db)")
    g.evaluate("db.goals=[];save()")
    g.evaluate("t => { Store.pending = () => t; onImport(false) }", backup); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate("JSON.stringify(db.goals)") == kept, "goals come back from a JSON backup"
    old = json.loads(backup); old.pop("goals")
    g.evaluate("t => { Store.pending = () => t; onImport(false) }", json.dumps(old)); g.click("#pop .main"); g.wait_for_timeout(200)
    g.evaluate("S.tab='goals';S.goal='';draw()")
    assert g.evaluate("goals().length") == 0 and "＋ Новая цель" in g.inner_text("main")
    assert g.errors == [], g.errors
    g.close()

    # damaged stored goals are made usable, not dropped
    data = dict(BASE, goals=[{"name": "без id", "target": "x"}, None and {}, {"id": "k", "name": "Ok", "target": 500, "cur": "BYN", "moves": "bad", "status": "?"}])
    data["goals"] = [x for x in data["goals"] if x]
    g = page(b, data)
    assert g.evaluate("goals().map(x=>[!!x.id, x.target, x.status, Array.isArray(x.moves)])") == [[True, 0, "active", True], [True, 500, "active", True]]
    g.evaluate("S.tab='goals';draw()")
    assert g.errors == [], g.errors
    g.close()
    print("goals: ok")


def loans_ui(b):
    g = page(b, BASE)
    worth = "db.accounts.reduce((s,a)=>s+toByn(balances()[a.id]||0,a.id),0)"
    before = g.evaluate(worth)
    g.evaluate("S.tab='loans';draw()")
    g.click("text=＋ Новый кредит")
    g.click("#sheet .main")
    assert "Введите название" in g.inner_text("#sheet") and "Введите ставку" in g.inner_text("#sheet")
    sheet_fill(g, {"Название": "Ипотека", "Сумма кредита": "100000", "Ставка, % годовых": "12", "Срок, месяцев": "12"})
    g.fill("#sheet input[aria-label='Первый платёж']", "2027-01-15")
    assert "15.12.2027" in g.inner_text("#sheet"), "the last payment date is shown while typing"
    g.click("#sheet .main"); g.wait_for_timeout(200)
    loan = g.evaluate("db.loans[0]")
    assert [loan["principal"], loan["rateBp"], loan["term"], loan["day"], loan["kind"]] == [10000000, 1200, 12, 15, "annuity"], loan
    st = g.evaluate("(() => { const s = loanState(db.loans[0]); return [s.plan.interest, s.plan.rows.length, s.next.total, s.owedFrom] })()")
    assert st == [661853, 12, 888488, "plan"], st
    text = g.inner_text("main")
    assert "8 884,88" in text and "Оценка" in text and "Это оценка, а не график банка" in text
    assert g.locator(".plan-table").first.locator("tr").count() == 13, "header and 12 payments"
    g.locator(".plan-table tr.tap").nth(2).click()
    assert "Платёж №3" in g.inner_text("#sheet") and "Плановый" in g.inner_text("#sheet")
    g.evaluate("closeSheet()")

    # scenarios: a quick one, then one-off payments with the lower-payment strategy
    assert g.locator("main button", has_text="Если ставка вырастет").count() == 1
    g.locator("main button", has_text="в месяц").first.click(); g.wait_for_timeout(150)
    cmp = g.evaluate("loanComparison(db.loans[0]).map(c=>[c.payments,c.interestSaved])")
    assert len(cmp) == 2 and cmp[1][1] > 0 and cmp[1][0] <= 12, cmp
    g.click("text=＋ Сценарий")
    sheet_fill(g, {"Название": "Премия"})
    choose(g, 0, "Уменьшить платёж")
    g.locator("#sheet .scenario-line .line-x").first.click()  # no regular payment
    g.click("text=＋ Разовая доплата")
    g.locator("#sheet .scenario-line input[type=month]").first.fill("2027-03")
    g.locator("#sheet .scenario-line input[aria-label='Сумма']").first.fill("10000")
    g.click("#sheet .main"); g.wait_for_timeout(150)
    sc = g.evaluate("db.loans[0].scenarios[1]")
    assert [sc["strategy"], sc["once"], sc["regular"]] == ["payment", [{"month": "2027-03", "amount": 1000000}], []], sc
    cmp = g.evaluate("loanComparison(db.loans[0]).map(c=>[c.payments,c.schedule.interest])")
    assert cmp[2] == [12, 611191], cmp  # the reference value of tests/plan_test.mjs
    assert g.locator("main .plan-table:not(.paid-table)").nth(1).locator("tr").count() == 4
    assert "На 1 доплаты" in g.inner_text("main")
    # a "what if the rate rises" scenario: 12 % becomes 18 % from June (reference of tests/plan_test.mjs)
    g.click("text=＋ Сценарий")
    sheet_fill(g, {"Название": "Рост ставки"})
    g.locator("#sheet .scenario-line .line-x").first.click()
    g.click("#sheet >> text=＋ Изменение ставки")
    g.locator("#sheet .rate-line input[type=month]").fill("2027-06")
    g.locator("#sheet .rate-line input[aria-label='Ставка, %']").fill("18")
    g.click("#sheet .main"); g.wait_for_timeout(150)
    assert g.evaluate("db.loans[0].scenarios[2].rates") == [{"from": "2027-06", "rateBp": 1800}]
    cmp = g.evaluate("loanComparison(db.loans[0]).map(c=>[c.schedule.interest,c.interestSaved])")
    assert cmp[3] == [753823, 661853 - 753823], cmp

    # linking the loan account and the interest category; actual payments come from the records
    g.click("main >> text=Изменить")
    choose(g, 3, "Debt")
    g.locator("#sheet .pick").nth(4).click(); g.locator("#pop button", has_text=g.evaluate("cname('fee')")).first.click()
    g.click("#sheet .main"); g.wait_for_timeout(150)
    assert g.evaluate("[db.loans[0].acc, db.loans[0].cat]") == ["debt", "fee"]
    # the payments below are dated January 2027: only records up to today are on an account
    g.clock.set_system_time("2027-01-20T12:00:00")
    g.evaluate("refreshDay()")
    g.evaluate("""db.tx.push({id:'p1',date:'2027-01-15',t:5,type:2,acc:'card',to:'debt',amt:80000,toAmt:80000,byn:80000,note:''},
                             {id:'i1',date:'2027-01-15',t:6,type:1,acc:'card',cat:'fee',amt:9000,byn:9000,note:''});index();save();draw()""")
    assert g.evaluate("actualIn(db.loans[0],'2027-01')") == {"principal": 80000, "interest": 9000}
    st = g.evaluate("(() => { const s = loanState(db.loans[0]); return [s.owed, s.owedFrom] })()")
    assert st == [920000, "account"], st
    assert g.evaluate("interestPaid(db.loans[0],'2027')") == 9000
    # reconciliation: the plan restarts from what is really owed; the records stay as they were
    tx = g.evaluate("JSON.stringify(db.tx)")
    g.click("text=Сверить с фактом")
    assert g.input_value("#sheet input[aria-label='Остаток долга']") == "9200"
    g.click("#sheet .main"); g.wait_for_timeout(150)
    rec = g.evaluate("db.loans[0].recon")
    assert len(rec) == 1 and rec[0]["balance"] == 920000 and rec[0]["from"] == "account", rec
    assert g.evaluate("JSON.stringify(db.tx)") == tx, "records untouched"
    assert g.evaluate("currentTerms(db.loans[0]).principal") == 920000
    assert g.evaluate(worth) == before - 9000, "net worth moves only with records"

    # a floating rate in the loan itself: known changes by date
    g.click("main >> text=Изменить")
    g.click("#sheet >> text=＋ Изменение ставки")
    g.locator("#sheet .rate-line input[type=date]").fill("2027-06-15")
    g.locator("#sheet .rate-line input[aria-label='Ставка, %']").fill("18")
    g.click("#sheet .main"); g.wait_for_timeout(150)
    assert g.evaluate("db.loans[0].rates") == [{"from": "2027-06-15", "rateBp": 1800}]
    rates = g.evaluate("loanState(db.loans[0]).plan.rows.map(r=>r.rateBp)")
    assert rates[:5] == [1200] * 5 and set(rates[5:]) == {1800}, rates  # the plan restarts in February
    assert "плавающая" in g.inner_text("main") and "18 %" in g.inner_text("main .plan-table:not(.paid-table)")
    g.click("main >> text=Изменить")
    g.locator("#sheet .rate-line input[aria-label='Ставка, %']").fill("abc")
    g.click("#sheet .main")
    assert "Проверьте изменения ставки" in g.inner_text("#sheet"); g.evaluate("closeSheet()")
    assert g.evaluate("db.loans[0].rates") == [{"from": "2027-06-15", "rateBp": 1800}]

    # invalid input never saves
    g.click("main >> text=Изменить"); sheet_fill(g, {"Ставка, % годовых": "1000000"}); g.click("#sheet .main")
    assert "Ставка от 0 до 1000 %" in g.inner_text("#sheet"); g.evaluate("closeSheet()")
    assert g.evaluate("db.loans[0].rateBp") == 1200

    # home blocks are off until switched on in the layout
    g.evaluate("S.tab='home';S.loan='';draw()")
    assert g.locator("[data-widget=loans]").count() == 0
    g.evaluate("const l=layout('home');l.forEach(b=>{if(b.id==='loans'||b.id==='goals')b.on=true});setLayout('home',l);draw()")
    assert "Следующий платёж" in g.inner_text("[data-widget=loans]")

    # persistence, JSON backup, Money Manager "replace all" keeps the plans
    kept = g.evaluate("JSON.stringify(db.loans)")
    g.reload(); g.wait_for_timeout(500)
    assert g.evaluate("JSON.stringify(db.loans)") == kept
    backup = g.evaluate("JSON.stringify(db)")
    g.evaluate("db.loans=[];save()")
    g.evaluate("t => { Store.pending = () => t; onImport(false) }", backup); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate("JSON.stringify(db.loans)") == kept, "loans come back from a JSON backup"
    sql = mm_sql.queries()
    c = sqlite3.connect(ROOT / "assets/template.mmbak")
    raw = {}
    for name, q in sql.items():
        try:
            raw[name] = [["" if v is None else str(v) for v in r] for r in c.execute(q)]
        except sqlite3.OperationalError:
            pass
    raw["accounts"] = [["a1", "Cash", "g1", "0", "", "1"]]; raw["groups"] = [["g1", "Cash"]]
    g.evaluate("t => { Store.pending = () => t; onImport(true) }", json.dumps(raw))
    g.click("#pop >> text=Заменить всё"); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate("[db.accounts.length, JSON.stringify(db.loans)]") == [1, kept], "Money Manager import keeps loans"
    g.evaluate("S.tab='loans';S.loan=db.loans[0].id;draw()")
    assert g.errors == [], g.errors
    g.close()
    print("loans: ok")


with sync_playwright() as p:
    browser = p.chromium.launch()
    goals_ui(browser)
    if "loans_ui" in globals():
        loans_ui(browser)  # noqa: F821
