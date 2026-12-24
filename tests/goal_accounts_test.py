"""A savings goal on several accounts in different currencies: python3 tests/goal_accounts_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
open_ = lambda i, acc, amt, byn: {"id": i, "date": "2026-01-01", "t": 1, "type": 3, "acc": acc, "amt": amt, "byn": byn, "note": ""}
DATA = {
    "v": 2, "rates": {"BYN": 1, "USD": 3, "EUR": 3.5}, "budgets": {}, "drawerSeen": True,
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"}, {"id": "usd", "name": "Dollars", "group": "Savings", "cur": "USD"},
                 {"id": "eur", "name": "Euros", "group": "Savings", "cur": "EUR"}],
    "cats": [{"id": "food", "name": "food", "type": 1, "parent": ""}],
    "tx": [open_("a", "card", 300000, 300000), open_("b", "usd", 100000, 300000), open_("c", "eur", 20000, 70000)],
    # as version 1.0.56 and older kept it: one account, moves without one
    "goals": [{"id": "old", "name": "Old", "target": 100000, "cur": "BYN", "acc": "card", "status": "active", "created": "2026-01-01",
               "moves": [{"id": "m", "date": "2026-02-01", "amount": 50000}]}],
}

with sync_playwright() as p:
    g = p.chromium.launch().new_page(viewport={"width": 390, "height": 860})
    errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB)
    g.goto(URL); g.wait_for_timeout(500)
    prog = lambda i: g.evaluate(f"goalProgress(goals()[{i}]).saved")
    pick = lambda *names: [g.locator("#sheet .pick").first.click(), [g.locator("#pop .acc-pick button", has_text=n).click() for n in names], g.click("#pop button.main")]

    # an old goal is read as one with a single account
    assert g.evaluate("(({accs,moves,...x}) => [accs, moves[0].acc, 'acc' in x])(goals()[0])") == [["card"], "card", False] and prog(0) == 50000

    # a new goal on three accounts, counted in dollars, everything free set aside at once
    worth = g.evaluate("db.accounts.reduce((s,a)=>s+toByn(balances()[a.id],a.id),0)")
    g.evaluate("S.tab='goals';draw()"); g.click("text=＋ Новая цель")
    g.fill("#sheet input[aria-label='Название']", "Дом"); g.fill("#sheet input[aria-label='Сумма цели']", "5000")
    pick("Card", "Dollars", "Euros")
    assert "Счета в USD, EUR пересчитываются в BYN" in g.inner_text("#sheet"), g.inner_text("#sheet")
    g.locator("#sheet .pick").nth(1).click(); g.locator("#pop .options button", has_text="USD").click()
    assert "Счета в BYN, EUR пересчитываются в USD" in g.inner_text("#sheet")
    assert not g.is_visible("#sheet input[placeholder^='Уже отложено']"), "one sum for three accounts would be unclear"
    g.click("#sheet label.check:has-text('всё свободное')"); g.click("#sheet button.main:last-child"); g.wait_for_timeout(150)
    goal = g.evaluate("goals()[1]")
    assert goal["cur"] == "USD" and goal["accs"] == ["card", "usd", "eur"]
    assert {m["acc"]: m["amount"] for m in goal["moves"]} == {"card": 250000, "usd": 100000, "eur": 20000}, "the old goal keeps its 500 on the card"
    want = round(250000 / 3) + 100000 + round(20000 * 3.5 / 3); assert prog(1) == want, (prog(1), want)
    t = g.inner_text("main"); assert "Выделено со счетов" in t and "≈" in t and "1 USD = 3 BYN" in t and "null" not in t, t
    assert "другим целям 500,00" in t, t
    assert g.evaluate("db.accounts.reduce((s,a)=>s+toByn(balances()[a.id],a.id),0)") == worth, "no money is added"

    # the rate moves the amount in the goal, not what is set aside
    g.evaluate("db.rates.EUR=6;save();draw()"); assert prog(1) == round(250000 / 3) + 100000 + 40000
    g.evaluate("db.rates.EUR=3.5;save();draw()")
    # money spent on one account: only its part shrinks, shared with the other goal
    g.evaluate("db.tx.push({id:'s',date:today,t:9,type:1,acc:'card',cat:'food',amt:150000,byn:150000,note:''});index();save();draw()")
    assert prog(0) == 25000 and prog(1) == round(125000 / 3) + 100000 + round(20000 * 3.5 / 3)
    assert "На счёте меньше" in g.inner_text("main")
    g.evaluate("db.tx=db.tx.filter(x=>x.id!=='s');index();save();draw()")

    # taking out: from the chosen account, in its currency
    g.click("main button:has-text('Освободить')"); sel = g.locator("#sheet .pick").first
    sel.click(); g.locator("#pop .options button", has_text="Euros").click()
    assert "Можно снять: 200,00" in g.inner_text("#sheet")
    g.fill("#sheet input[aria-label='Сумма']", "300"); g.click("#sheet button.main"); assert "больше, чем отложено" in g.inner_text("#sheet")
    g.click("#sheet button:has-text('Всё')"); assert "≈" in g.inner_text("#sheet"); g.click("#sheet button.main"); g.wait_for_timeout(100)
    assert g.evaluate("heldOn(goals()[1],'eur')") == 0 and g.evaluate("heldOn(goals()[1],'usd')") == 100000
    # putting aside on an account of another currency; not more than is free there
    assert g.evaluate("addMove(goals()[1], 20001, today, '', 'eur')") and g.evaluate("addMove(goals()[1], 5000, today, '', 'eur')") == ""
    # a move that later ones on the same account stand on cannot be dropped
    first = g.evaluate("goals()[1].moves.find(m=>m.acc==='eur'&&m.amount>0).id"); assert g.evaluate(f"dropMove(goals()[1], '{first}')") != ""

    # an account with the goal's money on it cannot just be taken off; an empty one can
    g.evaluate("draw()"); g.click("main button:has-text('Изменить')"); pick("Euros"); g.click("#sheet button.main:last-child")
    assert "Сначала освободите деньги цели на счёте «Euros»" in g.inner_text("#sheet"), (g.inner_text("#sheet"), g.evaluate("goals()[1]"))
    g.evaluate("closeSheet();addMove(goals()[1], -5000, today, '', 'eur');save();draw()")
    g.click("main button:has-text('Изменить')"); pick("Euros"); g.click("#sheet button.main:last-child"); g.wait_for_timeout(100)
    assert g.evaluate("goals()[1].accs") == ["card", "usd"]

    # one of the accounts is deleted: the rest counts on, and it can be taken off
    g.evaluate("db.accounts.find(a=>a.id==='usd').gone=true;index();save();draw()")
    assert prog(1) == round(250000 / 3) and "Удалённых счетов: 1" in g.inner_text("main")
    g.evaluate("saveGoal({...goals()[1], accs:['card']}, goals()[1].id);save();draw()")
    assert g.evaluate("goalAccs(goals()[1])") == ["card"] and g.evaluate("heldOn(goals()[1],'usd')") == 0
    # the forecast counts moves in the goal's currency
    g.evaluate("saveGoal({name:'F',target:1000000,cur:'USD',accs:['card']});goals()[2].moves=[{id:'x',date:addDays(today,-60),amount:18000,acc:'card'}];save()")
    f = g.evaluate("goalProgress(goals()[2]).forecast"); assert f == g.evaluate("addDays(today, Math.ceil((1000000 - goalProgress(goals()[2]).saved) / (6000 / 60)))"), f

    # an entry of the history is changed in place: a wrong date, the sum, the note
    g.evaluate("""(() => { const l = saveGoal({name:'Edit',target:1000000,cur:'USD',accs:['eur']});
      addMove(l, 10000, '2026-10-05', 'a', 'eur'); addMove(l, -4000, '2026-11-05', '', 'eur'); save(); S.goal = l.id; draw(); })()""")
    G = "goals().find(x=>x.name==='Edit')"; ids = g.evaluate(f"{G}.moves.map(m=>m.id)")
    g.locator("main .row.item.tap", has_text="05.10.2026").click()
    assert "Euros" in g.inner_text("#sheet h2") and g.input_value("#sheet input[type=date]") == "2026-10-05" and g.input_value("#sheet input[aria-label='Сумма']") == "100"
    g.fill("#sheet input[type=date]", "2026-11-20"); g.click("#sheet button.main")
    assert "уйдёт в минус" in g.inner_text("#sheet"), "after the withdrawal that takes from it"
    g.fill("#sheet input[type=date]", "2026-09-01"); g.fill("#sheet input[aria-label='Сумма']", "241"); g.click("#sheet button.main")
    assert "нет столько свободных" in g.inner_text("#sheet")
    g.fill("#sheet input[aria-label='Сумма']", "150,5"); g.fill("#sheet input[aria-label='Комментарий']", "b"); g.click("#sheet button.main"); g.wait_for_timeout(100)
    assert g.evaluate(f"{G}.moves") == [{"id": ids[0], "date": "2026-09-01", "amount": 15050, "acc": "eur", "note": "b"}, {"id": ids[1], "date": "2026-11-05", "amount": -4000, "acc": "eur"}]
    g.locator("main .row.item.tap", has_text="05.11.2026").click(); g.fill("#sheet input[aria-label='Сумма']", "20"); g.click("#sheet button.main"); g.wait_for_timeout(100)
    assert g.evaluate(f"heldOn({G},'eur')") == 13050, "a withdrawal stays one"
    g.locator("main .row.item.tap", has_text="05.11.2026").locator("button.link").click(); assert not g.is_visible("#sheet"), "the cross only deletes"
    g.click("#pop button.main"); assert g.evaluate(f"{G}.moves.length") == 1
    # one without an account
    g.evaluate("(() => { const l = saveGoal({name:'Free',target:1000,cur:'BYN'}); addMove(l, 500, '2026-10-05'); save(); S.goal=l.id; draw() })()")
    g.locator("main .row.item.tap").click(); g.fill("#sheet input[type=date]", "2026-10-06"); g.click("#sheet button.main")
    assert g.evaluate("goals().at(-1).moves[0].date") == "2026-10-06"

    kept = g.evaluate("JSON.stringify(db.goals)"); g.reload(); g.wait_for_timeout(400); assert g.evaluate("JSON.stringify(goals())") == kept
    g.evaluate("S.tab='goals';S.goal='';draw()"); assert g.evaluate("document.documentElement.scrollWidth <= innerWidth") and errors == [], errors
    print("goals on several accounts: ok")
