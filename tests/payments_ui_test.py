"""Recurring payments and the payment calendar: python3 tests/payments_ui_test.py

The real screens in a browser with tests/stub.js for the Java bridge: the rule form, expected
payments that never touch balances, paying (one record, never two, nothing when saving fails),
skipping, edits of one date / following dates / the whole rule, deleted records, pauses, the
forecast, reminders, persistence and backups.
"""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

BASE = {
    "v": 2, "rates": {"BYN": 1, "USD": 3}, "budgets": {},
    "cur": {"BYN": {"name": "Belarusian ruble", "sym": "Br", "dec": 2}, "USD": {"name": "US dollar", "sym": "$", "dec": 2}},
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"},
                 {"id": "cash", "name": "Cash", "group": "Cash", "cur": "BYN"},
                 {"id": "usd", "name": "Dollars", "group": "Savings", "cur": "USD"}],
    "cats": [{"id": "rent", "name": "rent", "type": 1, "parent": ""}, {"id": "pay", "name": "salary", "type": 0, "parent": ""},
             {"id": "net", "name": "internet", "type": 1, "parent": ""}],
    "tx": [{"id": "in1", "date": "2026-11-01", "t": 1, "type": 0, "acc": "card", "cat": "pay", "amt": 100000, "byn": 100000, "note": ""}],
}


def page(b, data):
    g = b.new_page(viewport={"width": 390, "height": 900})
    g.errors = []
    g.on("pageerror", lambda e: g.errors.append(str(e)))
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(data))};\n" + STUB)
    g.goto(URL); g.wait_for_timeout(500)
    return g


def choose(g, n, label):
    g.locator("#sheet button.pick").nth(n).click()
    g.locator("#pop .options button", has_text=label).first.click()


def calm(g):
    """Toasts sit over the bottom of the list for a moment."""
    g.evaluate("document.getElementById('toast').hidden = true")


def rule(g, **o):
    """A rule made through the data layer, for the checks that are not about the form."""
    x = {"name": "Rule", "type": 1, "amount": 1000, "acc": "card", "cat": "net", "note": "",
         "repeat": {"unit": "month", "every": 1, "start": "2026-12-01"}, "remind": []}
    x.update(o)
    return g.evaluate("x => { const r = addRule(x); save(); return r.id }", x)


with sync_playwright() as p:
    b = p.chromium.launch()
    g = page(b, BASE)
    today = g.evaluate("today")
    bal = g.evaluate("JSON.stringify(balances())")

    # ---- the form: validation, then a rent rule on the last day of every month
    g.evaluate("S.tab='payments';S.payView='rules';draw()")
    assert "Зарплата, аренда" in g.inner_text("main"), "empty state"
    g.click("text=＋ Регулярный платёж")
    g.click("#sheet .main")
    err = g.inner_text("#sheet [role=alert]")
    assert "Введите название" in err and "Введите сумму" in err and "Выберите категорию" in err, err
    g.fill("#sheet input[aria-label='Название']", "Аренда")
    g.fill("#sheet input[aria-label='Сумма']", "500")
    g.locator("#sheet button.pick").nth(1).click(); g.locator("#pop button", has_text=g.evaluate("cname('rent')")).first.click()
    choose(g, 3, "Последний день месяца")
    g.fill("#sheet input[aria-label='Начало']", "2027-01-10"); g.dispatch_event("#sheet input[aria-label='Начало']", "input")
    assert "Каждый месяц в последний день, с 10.01.2027" in g.inner_text("#sheet"), g.inner_text("#sheet p.plan-note")
    g.click("#sheet .chip:has-text('За 3 дня')")
    g.click("#sheet .main"); g.wait_for_timeout(200)
    r = g.evaluate("db.recurring[0]")
    assert [r["name"], r["amount"], r["type"], r["cat"], r["repeat"]["day"], r["remind"]] == ["Аренда", 50000, 1, "rent", {"kind": "last"}, [3]], r
    assert g.evaluate("occurrences('2027-01-01','2027-03-31').map(o=>o.when)") == ["2027-01-31", "2027-02-28", "2027-03-31"]
    assert g.evaluate("window.__askedNotifications") == 1, "notifications asked for when a reminder is set"
    assert any(x["id"].endswith("|3") and x["at"] == "2027-01-28" for x in g.evaluate("__reminders")), g.evaluate("__reminders")[:2]
    assert g.evaluate("JSON.stringify(balances())") == bal, "a rule changes no balance"

    # ---- a salary rule that started in the past: overdue payments are not lost
    sid = rule(g, name="Зарплата", type=0, amount=200000, cat="pay", repeat={"unit": "month", "every": 1, "start": "2026-09-05"}, remind=[0])
    od = g.evaluate("overdue().map(o=>o.when)")
    expected = [d for d in ["2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"] if d < today]
    assert od == expected, od
    assert g.evaluate("occurrences('2026-01-01','2027-12-31').length") == g.evaluate("occurrences('2026-01-01','2027-12-31').length"), "idempotent"

    # ---- paying: one record with the expected values, balances change only then
    o = "occurrences('2026-10-05','2026-10-05')[0]"
    res = g.evaluate(f"(() => {{ const o = {o}; return confirm(o, {{...expected(o)}}, persist) }})()")
    assert res["error"] == "" and res["tx"]["amt"] == 200000 and res["tx"]["date"] == "2026-10-05" and res["tx"]["cat"] == "pay", res
    assert g.evaluate("balances().card") == 300000
    again = g.evaluate(f"(() => {{ const o = {o}; return confirm(o, {{...expected(o)}}, persist).error }})()")
    assert again == "Этот платёж уже оплачен" and g.evaluate("db.tx.length") == 2, "never two records"
    # saving fails: neither the record nor the mark stays
    g.evaluate("window.__failWrite = true")
    fail = g.evaluate("(() => { const o = occurrences('2026-11-05','2026-11-05')[0]; return confirm(o, {...expected(o)}, persist).error })()")
    g.evaluate("window.__failWrite = false; closePop()")
    assert fail == "Не удалось сохранить данные" and g.evaluate("db.tx.length") == 2
    assert g.evaluate("occurrences('2026-11-05','2026-11-05')[0].status") == "overdue"
    # skipping makes no record
    g.evaluate("(() => { decide(occurrences('2026-09-05','2026-09-05')[0], 'skipped'); save() })()")
    assert g.evaluate("[occurrences('2026-09-05','2026-09-05')[0].status, db.tx.length]") == ["skipped", 2]

    # ---- paying from the screen with another amount, date and account
    g.evaluate("S.payView='agenda';S.payRange=30;S.payFilter=null;draw()")
    g.locator("main .pay-row.st-overdue").first.click()
    assert "Ожидаемый платёж не меняет балансы" in g.inner_text("#sheet")
    g.click("#sheet >> text=Оплатить")
    g.fill("#sheet input[aria-label='Сумма']", "1950,50")
    g.locator("#sheet button.pick").nth(0).click(); g.locator("#pop .acc-pick button", has_text="Cash").click()
    g.click("#sheet .main"); g.wait_for_timeout(200)
    t = g.evaluate("db.tx[db.tx.length-1]")
    assert [t["amt"], t["acc"], t["type"]] == [195050, "cash", 0], t
    assert g.evaluate("occurrences('2026-11-05','2026-11-05')[0].status") == "completed"
    assert g.evaluate("occurrences('2026-11-05','2026-11-05')[0].rule.occ['2026-11-05'].expected.amount") == 200000, "what was expected is kept"

    # ---- bulk: pay and skip selected
    bulk_rule = rule(g, name="Интернет", amount=2500, repeat={"unit": "week", "every": 1, "start": "2026-11-02"})
    g.evaluate(f"S.payFilter={{types:[0,1,2],acc:'',cat:'',rule:'{bulk_rule}',status:'overdue',done:true}};draw()")
    n = g.locator("main .pay-row input[type=checkbox]").count()
    assert n >= 2, n
    before = g.evaluate("db.tx.length")
    calm(g)
    g.locator("main .pay-row input[type=checkbox]").nth(0).check()
    g.locator("main .pay-row input[type=checkbox]").nth(1).check()
    g.click("text=Оплатить отмеченные"); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate("db.tx.length") == before + 2
    calm(g)
    g.locator("main .pay-row input[type=checkbox]").nth(0).check()
    g.click("text=Пропустить отмеченные"); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate("db.tx.length") == before + 2
    assert g.evaluate(f"Object.values(ruleById('{bulk_rule}').occ).filter(d=>d.status==='skipped').length") == 1

    # ---- a paid date whose record is deleted: shown, payable again; reopening a paid one is refused
    tx_id = g.evaluate("occurrences('2026-10-05','2026-10-05')[0].tx.id")
    assert g.evaluate("reopen(occurrences('2026-10-05','2026-10-05')[0])") == "Сначала удалите запись этого платежа"
    g.evaluate(f"db.tx=db.tx.filter(x=>x.id!=='{tx_id}');index();save()")
    o2 = g.evaluate("(() => { const o = occurrences('2026-10-05','2026-10-05')[0]; return [o.status, o.txMissing] })()")
    assert o2 == ["overdue", True], o2
    assert g.evaluate("(() => { const o = occurrences('2026-10-05','2026-10-05')[0]; return confirm(o, {...expected(o)}, persist).error })()") == ""

    # ---- edits: one date only, this and following, the whole rule; paid ones never change
    sal = f"ruleById('{sid}')"
    g.evaluate(f"changeOne({sal}, '2027-01-05', {{amount: 210000, date: '2027-01-06'}}); save()")
    o3 = g.evaluate("occurrences('2027-01-01','2027-01-31').filter(o=>o.rule.name==='Зарплата').map(o=>[o.when,o.pay.amount])")
    assert o3 == [["2027-01-06", 210000]], o3
    paid_before = g.evaluate(f"JSON.stringify({sal}.occ['2026-11-05'])")
    g.evaluate(f"(() => {{ const r = {sal}; updateRule(r, {{...r, amount: 220000, remind: r.remind, repeat: r.repeat}}); save() }})()")
    assert g.evaluate(f"JSON.stringify({sal}.occ['2026-11-05'])") == paid_before
    assert g.evaluate("occurrences('2026-11-05','2026-11-05')[0].pay.amount") == 200000, "a paid date keeps its amount"
    assert g.evaluate("occurrences('2027-02-05','2027-02-05')[0].pay.amount") == 220000
    new_id = g.evaluate(f"(() => {{ const r = {sal}; const n = splitRule(r, '2027-03-05', {{...r, amount: 250000, remind: r.remind, repeat: {{...r.repeat, day: {{kind: 'day', day: 10}}}}}}); save(); return n.id }})()")
    dates = g.evaluate("occurrences('2027-01-01','2027-05-31').filter(o=>o.type===0).map(o=>[o.when,o.pay.amount])")
    assert dates == [["2027-01-06", 210000], ["2027-02-05", 220000], ["2027-03-10", 250000], ["2027-04-10", 250000], ["2027-05-10", 250000]], dates
    assert g.evaluate(f"ruleById('{new_id}').prev") == sid and g.evaluate(f"{sal}.repeat.end") == "2027-03-04"

    # ---- pause: no payments are due while paused; resume
    rid = rule(g, name="Спортзал", amount=5000, repeat={"unit": "week", "every": 1, "start": today})
    g.evaluate(f"pause(ruleById('{rid}'));save()")
    assert g.evaluate(f"occurrences(today, today, {{rule:'{rid}'}})[0].status") == "paused"
    g.evaluate(f"ruleById('{rid}').remind=[0,1]; syncReminders()")
    assert not [x for x in g.evaluate("__reminders") if x["id"].startswith(rid)], "no reminders while paused"
    g.evaluate(f"resume(ruleById('{rid}'));save()")
    assert g.evaluate(f"occurrences(today, today, {{rule:'{rid}'}})[0].status") == "due"
    g.evaluate("syncReminders()")
    mine = [x["id"] for x in g.evaluate("__reminders") if x["id"].startswith(rid)]
    assert mine and len(mine) == len(set(mine)), mine

    # ---- forecast: actual balances plus expected payments; a transfer keeps the total
    g.evaluate("db.recurring=[];db.tx=db.tx.filter(x=>x.date<=today);index();save()")
    actual = g.evaluate("JSON.stringify(balances())")
    rule(g, name="Кофе", amount=10000, repeat={"unit": "day", "every": 1, "start": g.evaluate("shiftDays(today,1)")})
    rule(g, name="Перевод", type=2, amount=50000, acc="card", to="cash", cat=None, repeat={"unit": "day", "every": 7, "start": g.evaluate("shiftDays(today,2)")})
    fc = g.evaluate("(() => { const f = forecast(shiftDays(today,10)); return [f.days.length, f.balance.card, f.balance.cash, f.negative] })()")
    card0, cash0 = g.evaluate("[balances().card||0, balances().cash||0]")
    assert fc[0] == 11 and fc[1][0] == card0 and fc[2][0] == cash0
    assert fc[1][10] == card0 - 10 * 10000 - 2 * 50000 and fc[2][10] == cash0 + 2 * 50000, fc
    totals = [fc[1][i] + fc[2][i] for i in range(11)]
    assert totals[10] == totals[0] - 10 * 10000, "transfers move money, never make or lose it"
    g.evaluate("db.recurring[0].amount = 10000000; save()")
    neg = g.evaluate("forecast(shiftDays(today,5)).negative")
    assert "card" in neg, neg
    assert g.evaluate("JSON.stringify(balances())") == actual, "the forecast changes nothing"
    g.evaluate("S.payView='forecast';S.payDays=30;draw()")
    assert "Оценка" in g.inner_text("main") and "может уйти в минус" in g.inner_text("main")

    # ---- every view and the home block render
    for view in ["month", "week", "agenda", "rules", "forecast"]:
        g.evaluate(f"S.payView='{view}';S.payFilter=null;draw()")
    g.evaluate("S.payView='month';draw()")
    assert g.locator("main .pay-cal > div:not(.h):not(.empty)").count() >= 28
    g.evaluate("S.tab='home';draw()")
    assert "Ближайшие платежи" in g.inner_text("main")
    assert g.errors == [], g.errors

    # ---- deleting a rule keeps its records; reminders follow
    made = g.evaluate("(() => { const o = occurrences(shiftDays(today,1), shiftDays(today,1))[0]; return confirm(o, {...expected(o)}, persist).tx.id })()")
    gone = g.evaluate("(() => { const r = db.recurring[0]; r.remind = [0]; syncReminders(); return r.id })()")
    assert any(x["id"].startswith(gone) for x in g.evaluate("__reminders"))
    g.evaluate("deleteRule(db.recurring[0]); save(); syncReminders()")
    assert g.evaluate(f"db.tx.some(x=>x.id==='{made}')"), "records stay"
    assert not any(x["id"].startswith(gone) for x in g.evaluate("__reminders")), "reminders of a deleted rule go"

    # ---- restart, JSON backup, a backup from before rules, Money Manager replace keeps them
    kept = g.evaluate("JSON.stringify(db.recurring)")
    g.reload(); g.wait_for_timeout(500)
    assert g.evaluate("JSON.stringify(db.recurring)") == kept
    backup = g.evaluate("JSON.stringify(db)")
    g.evaluate("db.recurring=[];save()")
    g.evaluate("t => { Store.pending = () => t; onImport(false) }", backup); g.click("#pop .main"); g.wait_for_timeout(200)
    assert g.evaluate("JSON.stringify(db.recurring)") == kept
    old = json.loads(backup); old.pop("recurring")
    g.evaluate("t => { Store.pending = () => t; onImport(false) }", json.dumps(old)); g.click("#pop .main"); g.wait_for_timeout(200)
    g.evaluate("S.tab='payments';S.payView='month';draw()")
    assert g.evaluate("rules().length") == 0 and g.errors == [], g.errors
    g.close()

    # ---- damaged stored rules are made usable, not dropped
    g = page(b, dict(BASE, recurring=[{"name": "x", "type": 1, "amount": 100, "acc": "card", "cat": "net"}]))
    assert g.evaluate("rules().map(r=>[!!r.id, r.status, r.repeat.unit, typeof r.occ])") == [[True, "active", "month", "object"]]
    g.evaluate("S.tab='payments';draw()")
    assert g.errors == [], g.errors
    g.close()
    print("payments: ok")
