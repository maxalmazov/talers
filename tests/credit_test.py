"""Accounts with a limit (overdrafts, instalments): what is owed, what is left, what goes into net worth: python3 tests/credit_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
STUB = (ROOT / "tests/stub.js").read_text()
DATA = {
    "v": 2, "rates": {"BYN": 1, "USD": 3}, "budgets": {}, "drawerSeen": True,
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"}, {"id": "part", "name": "Halva", "group": "Overdrafts", "cur": "BYN"},
                 {"id": "over", "name": "Over", "group": "Overdrafts", "cur": "USD"}],
    "cats": [{"id": "food", "name": "food", "type": 1, "parent": ""}],
    "tx": [{"id": "a", "date": "2026-02-01", "t": 1, "type": 3, "acc": "card", "amt": 300000, "byn": 300000, "note": ""},
           # kept as "money left": 10 000 of the limit put on the account, half of it spent
           {"id": "b", "date": "2026-03-01", "t": 1, "type": 3, "acc": "part", "amt": 1000000, "byn": 1000000, "note": ""},
           {"id": "c", "date": "2026-03-05", "t": 2, "type": 1, "acc": "part", "cat": "food", "amt": 500000, "byn": 500000, "note": ""},
           # kept as a debt: from zero down
           {"id": "d", "date": "2026-04-01", "t": 1, "type": 1, "acc": "over", "cat": "food", "amt": 20000, "byn": 60000, "note": ""}],
}

with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={"width": 390, "height": 860})
    errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB); g.goto((ROOT / "assets/index.html").as_uri()); g.wait_for_timeout(500)
    worth = lambda: g.evaluate("(() => { const b = balances(); return db.accounts.filter(counted).reduce((s, a) => s + toByn(worthOf(a, b[a.id]), a.id), 0) })()")
    acc = lambda i: f"db.accounts.find(a => a.id === '{i}')"
    c = lambda i: g.evaluate(f"credit({acc(i)}, balances()['{i}'])")
    # without a limit nothing changes for anyone
    assert c("part") is None and worth() == 300000 + 500000 - 60000
    text = lambda: g.inner_text("main").replace("\u00a0", " ")
    g.evaluate("S.tab='accounts';draw()"); assert "доступно" not in text()

    # the limit is set in the account; money on it is taken for what is left, the preview says what comes out
    g.evaluate(f"accountSheet({acc('part')})"); sheet = lambda: g.inner_text("#sheet").replace("\u00a0", " ")
    assert g.is_visible("#sheet input[aria-label='Лимит']") and "В общий капитал" not in sheet()
    g.fill("#sheet input[aria-label='Лимит']", "abc"); g.click("#sheet button.main"); assert g.is_visible("#sheet") and g.evaluate(f"{acc('part')}.limit === undefined")
    g.fill("#sheet input[aria-label='Лимит']", "10000"); assert "В счёте: 5 000,00 Br. Погасить 5 000,00 Br, можно потратить 5 000,00 Br. В капитал: −5 000,00 Br" in sheet(), sheet()
    g.click("#sheet button.main"); g.wait_for_timeout(100)
    assert c("part") == {"limit": 1000000, "left": 500000, "debt": 500000} and worth() == 300000 - 500000 - 60000
    t = text(); assert "погасить 5 000,00 Br · доступно 5 000,00 Br из 10 000,00 Br" in t and "\n5 000,00 Br" in t and "−5 000,00 Br" not in t, t
    # the account shows what can still be used, net worth takes the debt; an untouched limit is zero for it
    shown = lambda i, raw=None: g.evaluate(f"r => shownBalance({acc(i)}, r ?? balances()['{i}'])", raw)
    assert g.evaluate("(a => [shownBalance(a, -400000), worthOf(a, -400000), shownBalance(a, 0), worthOf(a, 0)])({group:'Overdrafts',limit:1000000,cur:'BYN'})") == [600000, -400000, 1000000, 0]
    assert g.evaluate("(a => [shownBalance(a, 600000), worthOf(a, 600000), shownBalance(a, 1000000), worthOf(a, 1000000)])({group:'Overdrafts',limit:1000000,limitAs:'left',cur:'BYN'})") == [600000, -400000, 1000000, 0]
    assert shown("part") == 500000
    def show(name):
        g.evaluate(f"accountSheet({acc('part')})"); g.locator("#sheet .entry-loan .pick").nth(1).click(); g.locator("#pop .options button", has_text=name).click(); g.click("#sheet button.main"); g.wait_for_timeout(100)
    w = worth(); show("долг со знаком минус"); assert shown("part") == -500000 and worth() == w
    show("сколько можно потратить"); assert shown("part") == 500000 and g.evaluate(f"'limitShow' in {acc('part')}") is False
    assert g.evaluate("[...document.querySelectorAll('.credit .progress i')].map(i => i.style.width)") == ["50%"]
    # the other way of keeping it, in dollars
    g.evaluate(f"accountSheet({acc('over')})"); g.fill("#sheet input[aria-label='Лимит']", "500"); assert "Погасить 200,00 $" in sheet() and "можно потратить 300,00 $" in sheet(), sheet(); g.click("#sheet button.main"); g.wait_for_timeout(100)
    assert c("over") == {"limit": 50000, "left": 30000, "debt": 20000} and worth() == 300000 - 500000 - 60000

    # what is counted is the user's choice
    def count(name):
        g.evaluate(f"accountSheet({acc('part')})"); g.locator("#sheet .entry-loan .pick").last.click(); g.locator("#pop .options button", has_text=name).click(); g.click("#sheet button.main"); g.wait_for_timeout(100)
    count("прибавлять доступные"); assert worth() == 300000 + 500000 - 60000
    count("вычитать долг"); assert worth() == 300000 - 500000 - 60000 and g.evaluate(f"'limitCount' in {acc('part')}") is False
    g.evaluate(f"accountSheet({acc('part')})"); g.click("#sheet .switch[aria-label='Учитывать в общих итогах']"); assert "В капитал: не входит" in sheet(); g.click("#sheet button.main"); g.wait_for_timeout(100)
    assert worth() == 300000 - 60000; g.evaluate(f"{acc('part')}.excluded = false; save(); draw()")

    # spending, repaying, going over
    add = lambda i, t, amt, **o: g.evaluate("x => { db.tx.push(x); index(); save(); draw() }", {"id": i, "date": "2026-05-01", "t": 9, "type": t, "acc": "part", "amt": amt, "byn": amt, "note": "", **o})
    add("s1", 1, 100000, cat="food"); assert c("part")["debt"] == 600000 and c("part")["left"] == 400000
    w = worth(); add("r1", 2, 600000, acc="card", to="part", toAmt=600000); assert c("part")["debt"] == 0 and worth() == w, "repaying moves money, net worth stays"
    assert "погасить" not in text().split("Halva")[1].split("Over")[0]
    add("s2", 1, 1050000, cat="food"); assert c("part")["left"] == -50000; assert "сверх лимита 500,00" in text() and g.locator(".credit .over").count() == 1
    g.evaluate("db.tx = db.tx.filter(x => !['s1','r1','s2'].includes(x.id)); index(); save(); draw()")

    # the bar: the debt as ever; exactly the limit is full in the sum's colour; more adds green in proportion
    bar = lambda: g.locator("#view .row.item", has_text="Halva").locator(".progress i").evaluate_all("l => l.map(i => [i.className, i.style.width, getComputedStyle(i).backgroundColor])")
    assert [x[:2] for x in bar()] == [["", "50%"]], bar()
    sum_ = lambda: g.locator("#view .row.item", has_text="Halva").locator(".sum").evaluate("e => getComputedStyle(e).color")
    add("r2", 2, 500000, acc="card", to="part", toAmt=500000); assert [x[:2] for x in bar()] == [["full", "100%"]] and bar()[0][2] == sum_(), bar()
    add("r3", 2, 250000, acc="card", to="part", toAmt=250000); assert [x[:2] for x in bar()] == [["full", "80%"], ["more", "20%"]] and bar()[0][2] != bar()[1][2] == sum_(), bar()
    g.screenshot(path="/tmp/bar.png")
    g.evaluate("db.tx = db.tx.filter(x => !['r2','r3'].includes(x.id)); index(); save(); draw()")

    # the same everywhere: home, capital, its history, the forecast, goals
    g.evaluate("S.tab='home';draw()"); assert "−2 600,00" in text(), text()[:600]
    net = g.evaluate("netByMonth(db.accounts.filter(counted), 24)"); assert net[-1][1] == worth()
    g.evaluate("db.capView='months';db.capMonth='2026-02';S.tab='accounts';draw()"); assert "3 000,00" in g.inner_text(".capital .big").replace("\u00a0", " "), "before the account there was no debt"
    g.evaluate("db.capMonth='2026-03';draw()"); assert "−2 000,00" in g.inner_text(".capital .big").replace("\u00a0", " ")
    g.evaluate("db.capView='total'"); assert g.evaluate("accountShare('part').free") == 0, "borrowed money is not free for a goal"
    f = g.evaluate("(() => { db.tx.push({id:'f',date:addDays(today,3),t:1,type:1,acc:'over',cat:'food',amt:40000,byn:120000,note:''},{id:'f2',date:addDays(today,3),t:1,type:1,acc:'part',cat:'food',amt:400000,byn:400000,note:''}); index(); const r = forecast(addDays(today,5)).negative; db.tx = db.tx.filter(x => x.id[0] !== 'f'); index(); return [r, addDays(today,3)] })()")
    assert f[0] == {"over": f[1]}, ("over the limit, not below zero", f)
    g.evaluate("S.tab='payments';S.payView='forecast';draw()"); g.evaluate("S.mode='all';S.tab='stats';openChart('balance')"); g.wait_for_timeout(400)
    assert abs(g.evaluate("chart.data.datasets[0].data.at(-1)") * 100 - worth()) < 1
    # choosing an account to pay from shows what can still be used
    g.evaluate("openEntry(null,{type:1})"); g.locator("main .pick", has_text="Card").first.click(); assert "доступно 5 000,00" in g.inner_text("#pop").replace("\u00a0", " "); g.evaluate("closePop()")

    # a new account of this type asks for its limit; another type has no such field
    g.evaluate("S.tab='settings';S.edited='accs';draw()"); g.fill("main input[placeholder='Название счёта']", "New"); g.locator("main .card", has_text="Новый счёт").locator(".pick").first.click()
    g.locator("#pop .options button", has_text="Овердрафт и рассрочка").click(); g.click("main button:has-text('Добавить счёт')"); g.wait_for_timeout(100)
    assert g.is_visible("#sheet input[aria-label='Лимит']"); g.fill("#sheet input[aria-label='Лимит']", "100"); assert "Погасить 0,00" in sheet() and "Остаток по записям" not in sheet(); g.click("#sheet button.main")
    before = worth(); g.wait_for_timeout(100); assert g.evaluate("credit(db.accounts.at(-1)).left") == 10000 and before == 300000 - 500000 - 60000
    g.evaluate(f"accountSheet({acc('card')})"); assert not g.is_visible("#sheet input[aria-label='Лимит']"); g.evaluate("closeSheet()")
    g.evaluate("db.accounts.at(-1).group='Card'"); assert g.evaluate("credit(db.accounts.at(-1), 5)") is None; g.evaluate("db.accounts.at(-1).group='Overdrafts';save()")
    kept = g.evaluate("JSON.stringify(db.accounts)"); g.reload(); g.wait_for_timeout(500); assert g.evaluate("JSON.stringify(db.accounts)") == kept
    g.evaluate("S.tab='accounts';draw()"); assert "undefined" not in text() and "null" not in text() and g.evaluate("document.documentElement.scrollWidth <= innerWidth") and errors == [], errors
    g.screenshot(path="/tmp/credit.png", full_page=True); g.evaluate(f"accountSheet({acc('part')})"); g.wait_for_timeout(300); g.screenshot(path="/tmp/credit2.png")
    print("accounts with a limit: ok")
