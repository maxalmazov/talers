"""The computer's own interface in a real browser: python3 tests/pc_ui_test.py

Typing records with the keyboard, drafts, the records table (sorting, filters, choosing, changes in
place and many at once), the panel, search and commands, the overview, every section at five window
sizes and three zooms, the styles. The page is the computer's, its calls are answered by the
stand-in of tests/stub.js; pc_test.py and sync_test.py use the real server.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
STUB = (ROOT / "tests/stub.js").read_text()
# the stand-in made to answer like assets/pc/bridge.js: saving and refreshing without waiting
PC = STUB + """
window.PC = true;
(() => {
  const s = window.Store, later = f => (...a) => new Promise(r => setTimeout(() => r(f(...a)), 5));
  s.dbSend = later(d => s.dbWrite(d)); s.dbRevLater = later(() => s.dbRev()); s.dbSinceLater = later(r => s.dbSince(r));
  s.photoLater = later(n => s.photo(n)); s.login = later(() => true);
  s.addPhoto = () => setTimeout(() => window.onPhoto('receipt.jpg'), 5);
  for (const k of ['pcStart', 'pcStatus', 'pcStop', 'lockStatus', 'remindersSet', 'driveStatus']) delete s[k];
})();
"""
HTML = (ROOT / "assets/index.html").read_text().replace('src="js/app.js"', 'src="js/pc.js"') \
    .replace("</body>", '<link rel="stylesheet" href="pc/pc.css"></body>')
PAGE = ROOT / "assets/pc_test_page.html"

CATS = [("food", "Еда", ""), ("shop", "Продукты", "food"), ("cafe", "Кафе", "food"), ("car", "Машина", ""), ("fuel", "Бензин", "car"),
        ("gifts", "Подарки", "")]
DATA = {
    "v": 2, "rates": {"BYN": 1, "USD": 3}, "budgets": {}, "favs": ["donut"], "custom": [],
    "accounts": [{"id": "card", "name": "Карта", "group": "Card", "cur": "BYN"}, {"id": "cash", "name": "Наличные", "group": "Cash", "cur": "BYN"},
                 {"id": "usd", "name": "Доллары", "group": "Savings", "cur": "USD"}, {"id": "debt", "name": "Долг", "group": "Debt", "cur": "BYN"}],
    "cats": [{"id": i, "name": n, "type": 1, "parent": p} for i, n, p in CATS] + [{"id": "pay", "name": "Зарплата", "type": 0, "parent": ""}],
    "tx": [{"id": "s%d" % k, "date": "2026-%02d-%02d" % (k % 12 + 1, k % 27 + 1), "t": k, "type": 1, "acc": "card" if k % 3 else "cash",
            "cat": ["shop", "cafe", "fuel", "gifts"][k % 4], "amt": 1000 + k * 7, "byn": 1000 + k * 7, "note": ["Евроопт", "", "Заправка", "Книга"][k % 4]}
           for k in range(400)]
    + [{"id": "in", "date": "2026-12-05", "t": 1, "type": 0, "acc": "card", "cat": "pay", "amt": 300000, "byn": 300000, "note": "Аванс"},
       {"id": "tr", "date": "2026-12-06", "t": 1, "type": 2, "acc": "card", "to": "usd", "amt": 30000, "toAmt": 10000, "byn": 30000, "note": ""}],
}
SECTIONS = ["board", "home", "records", "cal", "payments", "search", "stats", "budget", "accounts", "goals", "loans", "cats", "marks", "settings"]


def last(g, k=None):
    x = g.evaluate("db.tx.reduce((a, b) => (b.t > a.t ? b : a))")
    return x if k is None else x[k]


def focus(g):
    return g.evaluate("document.activeElement.getAttribute('aria-label') || document.activeElement.textContent")


def saved(g):
    """Everything has reached the database."""
    g.wait_for_timeout(80)
    assert g.evaluate("saveState") == "saved" and not g.evaluate("changesWaiting()")


PAGE.write_text(HTML)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        g = b.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        g.on("pageerror", lambda e: errors.append(str(e)))
        g.on("console", lambda m: m.type == "error" and errors.append(m.text))
        g.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + PC)
        g.goto(PAGE.as_uri()); g.wait_for_timeout(700)
        assert g.evaluate("S.tab") == "board" and g.evaluate("db.tx.length") == 402, errors
        g.evaluate("closePop()")

        # ==== an expense with the keyboard only, from any page: N, sum, category, Enter
        g.keyboard.press("n"); g.wait_for_timeout(60)
        assert focus(g) == "Сумма, BYN" and g.is_visible("#pc-panel") and g.locator("#shade:not([hidden])").count() == 0
        g.keyboard.type("12,5*2+3")
        assert "= 28" in g.inner_text(".sum-in")
        g.keyboard.press("Tab"); assert focus(g) == "Расход"
        g.keyboard.press("Tab"); assert focus(g) == "Категория"
        g.keyboard.type("прод"); assert g.locator(".combo-list .opt.at").inner_text().strip().endswith("Еда / Продукты")
        g.keyboard.press("Enter"); assert focus(g) == "Категория" and g.locator(".combo-list:not([hidden])").count() == 0
        g.keyboard.press("Enter"); g.wait_for_timeout(60)
        x = last(g); assert (x["amt"], x["cat"], x["type"], x["acc"], x["date"]) == (2800, "shop", 1, "card", g.evaluate("today")), x
        assert not g.is_visible("#pc-panel"); saved(g)

        # save and add another: kind, account and date stay, the rest is empty, the sum has the keyboard
        g.keyboard.press("n"); g.wait_for_timeout(60); g.keyboard.type("1 250.5")
        g.fill("#pc-panel [data-field=date] input", "2026-12-20")
        acc = g.locator("#pc-panel [data-field=acc] input"); acc.click(); g.keyboard.type("нал"); g.keyboard.press("Enter")
        g.locator("#pc-panel .often .chip", has_text="Бензин").click()
        note = g.locator("#pc-panel [data-field=note] input"); note.click(); g.keyboard.type("Стоянка"); g.keyboard.press("Shift+Enter"); g.wait_for_timeout(60)
        x = last(g); assert (x["amt"], x["acc"], x["cat"], x["date"], x["note"]) == (125050, "cash", "fuel", "2026-12-20", "Стоянка"), x
        assert focus(g) == "Сумма, BYN" and g.input_value("#pc-panel [data-field=amt] input") == ""
        assert g.input_value("#pc-panel [data-field=acc] input") == "Наличные" and g.input_value("#pc-panel [data-field=date] input") == "2026-12-20"
        assert g.input_value("#pc-panel [data-field=note] input") == "" and g.input_value("#pc-panel [data-field=cat] input") == ""
        n = g.evaluate("db.tx.length")

        # what is wrong is said at the field and nothing is saved
        g.keyboard.press("Enter"); assert "Введите сумму" in g.inner_text("[data-field=amt]") and focus(g) == "Сумма, BYN"
        for bad in ("abc", "0", "5/0", "2-3", "1+"):
            g.fill("#pc-panel [data-field=amt] input", bad)
            if bad != "1+":
                g.keyboard.press("Enter"); assert "Введите сумму" in g.inner_text("[data-field=amt]"), bad
        g.fill("#pc-panel [data-field=amt] input", "5"); g.keyboard.press("Enter")
        assert "Выберите категорию" in g.inner_text("[data-field=cat]") and focus(g) == "Категория" and g.evaluate("db.tx.length") == n
        assert [g.evaluate("([s, c]) => sumTyped(s, c)", [s, c]) and g.evaluate("([s, c]) => sumTyped(s, c).cents", [s, c]) for s, c in
                (("0,1+0,2", "BYN"), ("10/3", "BYN"), ("2x3", "BYN"), ("1 000,99", "BYN"), (",5", "BYN"), ("2+3*4", "BYN"))] == [30, 333, 600, 100099, 50, 1400]

        # closed half-way: the draft waits; the category follows the comment typed before
        g.keyboard.press("Escape"); assert g.is_visible("#pc-panel"), "Esc closes the open list first"
        note = g.locator("#pc-panel [data-field=note] input"); note.click(); g.keyboard.type("запр"); g.keyboard.press("ArrowDown"); g.keyboard.press("Enter")
        assert g.input_value("#pc-panel [data-field=note] input") == "Заправка" and "Бензин" in g.input_value("#pc-panel [data-field=cat] input")
        g.locator("#pc-panel .panel-head .tool").click(); assert not g.is_visible("#pc-panel")
        g.evaluate("document.activeElement.blur()"); g.keyboard.press("n"); g.wait_for_timeout(60)
        assert g.input_value("#pc-panel [data-field=amt] input") == "5" and g.input_value("#pc-panel [data-field=note] input") == "Заправка" and g.is_visible(".draft-note")
        g.click(".draft-note .link"); g.wait_for_timeout(60); assert g.input_value("#pc-panel [data-field=amt] input") == "" and g.input_value("#pc-panel [data-field=date] input") == g.evaluate("today")

        # income, tags (a new one too), a photo, a description, Ctrl+Enter from a text area
        g.keyboard.type("300"); g.keyboard.press("Tab"); g.keyboard.press("ArrowRight"); assert focus(g) == "Доход"
        g.keyboard.press("Tab"); g.keyboard.type("зар"); g.keyboard.press("Enter")
        g.locator("#pc-panel [data-field=tags] input").click(); g.keyboard.type("премия"); g.keyboard.press("ArrowDown"); g.keyboard.press("Enter"); g.wait_for_timeout(60)
        g.click("#pc-panel [data-field=photos] .chip"); g.wait_for_timeout(100); assert g.locator("#pc-panel .thumb").count() == 1
        g.locator("#pc-panel textarea").click(); g.keyboard.type("строка"); g.keyboard.press("Enter"); g.keyboard.type("вторая"); g.keyboard.press("Control+Enter"); g.wait_for_timeout(250)
        assert not g.is_visible("#pc-panel"), g.inner_text("#pc-panel") + focus(g)
        x = last(g); assert (x["type"], x["amt"], x["cat"], x["desc"], x["photos"]) == (0, 30000, "pay", "строка\nвторая", ["receipt.jpg"]), x
        assert g.evaluate("tagNames(db.tx.find(x => x.desc))") == ["премия"]; saved(g)

        # a transfer into another currency, and one that pays a loan early
        g.evaluate("entryPanel(null, {type: 2})"); g.wait_for_timeout(60)
        g.keyboard.type("60"); g.locator("#pc-panel [data-field=to] input").click(); g.keyboard.type("долл"); g.keyboard.press("Enter"); g.wait_for_timeout(60)
        assert g.input_value("#pc-panel [data-field=toAmt] input") != "", "worked out by the rate"
        g.fill("#pc-panel [data-field=toAmt] input", ""); g.keyboard.press("Control+Enter"); assert "Введите сумму" in g.inner_text("[data-field=toAmt]")
        g.fill("#pc-panel [data-field=rate] input", "4"); assert g.input_value("#pc-panel [data-field=toAmt] input") == "15"
        g.fill("#pc-panel [data-field=toAmt] input", "20"); assert g.input_value("#pc-panel [data-field=rate] input") == "3"; g.keyboard.press("Enter"); g.wait_for_timeout(60)
        x = last(g); assert (x["type"], x["amt"], x["toAmt"], x["to"]) == (2, 6000, 2000, "usd"), x
        g.evaluate("saveLoan({name:'Кредит',cur:'BYN',principal:1200000,rateBp:1200,rates:[],kind:'annuity',start:'2026-01-10',first:'2026-02-10',term:12,day:10,fee:0,initialFee:0,acc:'debt',cat:''});save()")
        g.evaluate("entryPanel(null, {type: 2, amt: '100'})"); g.wait_for_timeout(60)
        g.locator("#pc-panel label.check", has_text="Перевод по кредиту").locator("input").check(); g.wait_for_timeout(60)
        assert g.input_value("#pc-panel [data-field=to] input") == "Долг"
        g.locator("#pc-panel label.check", has_text="Досрочное").locator("input").check()
        g.click("#pc-panel .panel-foot .main"); g.wait_for_timeout(60)
        x = last(g); assert x["to"] == "debt" and g.evaluate("loans()[0].marks[db.tx.reduce((a,b)=>b.t>a.t?b:a).id].as") == "early"
        saved(g)

        # ==== the table: everything of all time, sorted, filtered, drawn as needed
        g.evaluate("pcGo('records'); setPcPeriod('all'); draw()"); g.wait_for_timeout(300)
        total = g.evaluate("db.tx.length"); rows = g.locator(".pc-records tbody tr")
        assert g.evaluate("pcList().length") == total and rows.count() < total and f"Записей: {total}" in g.inner_text(".pc-sum")
        g.evaluate("document.querySelector('.pc-records').scrollTop = 1e6"); g.wait_for_timeout(500); assert rows.count() > 150, rows.count()
        head = g.evaluate("(() => { const a = document.querySelector('.pc-records').getBoundingClientRect(), b = document.querySelector('.pc-records thead th').getBoundingClientRect(); return Math.abs(a.top - b.top) })()")
        assert head < 3, "the head stays in place"
        g.evaluate("document.querySelector('.pc-records').scrollTop = 0")
        g.locator(".pc-records th button", has_text="Сумма").click()
        sums = g.evaluate("pcList().map(x => x.byn * (x.type === 1 ? -1 : 1))"); assert sums == sorted(sums, reverse=True)
        g.locator(".pc-records th button", has_text="Сумма").click(); assert g.evaluate("pcList()[0].byn * (pcList()[0].type === 1 ? -1 : 1)") == min(sums)
        assert g.locator(".pc-records th[aria-sort=ascending]").count() == 1
        g.locator(".pc-records th button", has_text="Дата").click()
        # search while typing keeps the keyboard; several filters at once; each can be taken off
        g.evaluate("document.activeElement.blur()"); g.keyboard.press("/"); assert g.evaluate("document.activeElement.classList.contains('pc-q')")
        g.keyboard.type("евроопт"); g.wait_for_timeout(300)
        assert g.evaluate("document.activeElement.classList.contains('pc-q')") and set(g.evaluate("pcList().map(x=>x.note)")) == {"Евроопт"}
        g.click(".more-filters"); g.fill(".pc-filters input[placeholder='Сумма от']", "20"); g.keyboard.press("Tab"); g.wait_for_timeout(100)
        assert min(g.evaluate("pcList().map(x=>x.byn)")) >= 2000 and g.locator(".pc-filters .chip.on").count() == 2
        inc = g.evaluate("pcList().reduce((s,x)=>s+x.byn,0)")
        assert g.evaluate("k => money(-k)", inc) in g.inner_text(".pc-sum b"), g.inner_text(".pc-sum")
        g.locator(".pc-filters .chip.on", has_text="Евроопт").click(); assert g.locator(".pc-filters .chip.on").count() == 1
        g.click("text=Сбросить всё"); assert g.evaluate("pcList().length") == total
        # another currency is converted and said so
        g.evaluate("db.tx.push({id:'usd1',date:'2026-12-22',t:1,type:1,acc:'usd',cat:'gifts',amt:1000,byn:3000,note:'Подарок'});index();save();draw()")
        assert "≈" in g.inner_text(".pc-sum") and "пересчитаны" in g.inner_text(".pc-sum")
        # columns: hidden, wider, kept after a reload
        g.click(".cols-menu > button"); g.locator(".cols-menu .opt", has_text="Вид").locator("input").check(); g.wait_for_timeout(100)
        assert g.locator(".pc-records th[data-col=type]").count() == 1; g.keyboard.press("Escape")
        box = g.locator(".pc-records th[data-col=note] .grip").bounding_box()
        g.mouse.move(box["x"] + 3, box["y"] + 5); g.mouse.down(); g.mouse.move(box["x"] + 63, box["y"] + 5, steps=4); g.mouse.up(); saved(g)
        w = g.evaluate("pcs().colW.note"); assert w > 100
        g.reload(); g.wait_for_timeout(600); g.evaluate("closePop();pcGo('records');setPcPeriod('all');draw()")
        assert g.evaluate("[pcs().colW.note, pcs().colsOff.length]") == [w, 0] and g.locator(".pc-records th[data-col=type]").count() == 1

        # a click shows the record beside the table; arrows go on; Esc closes
        rows = g.locator(".pc-records tbody tr"); rows.nth(2).click(); g.wait_for_timeout(300)
        assert g.is_visible("#pc-panel") and g.evaluate("S.tab") == "records" and rows.nth(2).evaluate("r => r.classList.contains('shown')")
        first = g.evaluate("shownRecord()"); g.keyboard.press("ArrowDown"); assert g.evaluate("shownRecord()") == g.evaluate("pcList()[3].id") != first
        g.keyboard.press("e"); g.wait_for_timeout(60); assert g.evaluate("panelKey()").startswith("edit:")
        g.fill("#pc-panel [data-field=note] input", "Изменено"); g.keyboard.press("Escape"); g.wait_for_timeout(30)
        g.keyboard.press("Escape") if g.is_visible("#pc-panel") else None
        g.evaluate("entryPanel(pcList()[3].id)"); g.wait_for_timeout(60); assert g.input_value("#pc-panel [data-field=note] input") == "Изменено", "a change not saved yet is kept"
        g.click("#pc-panel .panel-foot .main"); g.wait_for_timeout(60)
        assert g.evaluate("pcList()[3].note") == "Изменено" and g.evaluate("panelKey()").startswith("tx:") and "Изменено" in g.inner_text("#pc-panel")
        g.keyboard.press("Escape"); assert not g.is_visible("#pc-panel")

        # changing cells in place
        g.evaluate("Object.assign(pcR, pcBlank(), {type: '1', accs: ['card']}); draw()"); rows = g.locator(".pc-records tbody tr")
        rid = g.evaluate("pcList()[4].id"); cell = lambda k: g.locator(f".pc-records tr[data-id='{rid}'] td[data-col={k}]")
        rec = lambda k: g.evaluate("([i, k]) => db.tx.find(x => x.id === i)[k]", [rid, k])
        cell("note").dblclick(); g.keyboard.press("Control+a"); g.keyboard.type("на месте"); g.keyboard.press("Enter"); assert rec("note") == "на месте"
        cell("cat").dblclick(); g.keyboard.type("подар"); g.keyboard.press("Enter"); g.wait_for_timeout(50); assert rec("cat") == "gifts"
        cell("acc").dblclick(); assert g.locator(".combo-list:not([hidden]) .opt").count() == 3, "only accounts in the same currency"
        g.keyboard.press("Escape"); g.wait_for_timeout(50); assert rec("acc") == "card" and g.locator("td.editing").count() == 0
        cell("date").dblclick(); g.fill("td.editing input", "2026-12-21"); g.keyboard.press("Enter"); assert rec("date") == "2026-12-21"
        rows.nth(0).click(); g.keyboard.press("F2"); assert g.locator("td.editing input").count() == 1; g.keyboard.press("Escape"); g.keyboard.press("Escape"); saved(g)

        # many at once: checkboxes, a Shift range, the keyboard; category, tag, delete with a question
        g.evaluate("Object.assign(pcR, pcBlank(), {q: 'Книга'}); closePanel(); draw()"); rows = g.locator(".pc-records tbody tr")
        rows.nth(0).locator("input").click(); rows.nth(3).locator("input").click(modifiers=["Shift"])
        assert g.evaluate("picked.size") == 4 and "Выбрано: 4" in g.inner_text(".bulk") and "Выбрано: 4" in g.inner_text(".pc-sum")
        ids = g.evaluate("[...picked]"); rev = g.evaluate("revision")
        g.locator(".bulk .combo input").first.click(); g.keyboard.type("кафе"); g.keyboard.press("Enter"); g.wait_for_timeout(100)
        assert g.evaluate("ids => ids.map(i => db.tx.find(x => x.id === i).cat)", ids) == ["cafe"] * 4; saved(g)
        assert g.evaluate("revision") == rev + 1, "one save for all"
        g.locator(".bulk .combo input").nth(1).click(); g.keyboard.type("оптом"); g.keyboard.press("ArrowDown"); g.keyboard.press("Enter"); g.wait_for_timeout(100)
        assert g.evaluate("ids => ids.every(i => tagNames(db.tx.find(x => x.id === i)).includes('оптом'))", ids)
        before = g.evaluate("db.tx.length"); g.locator(".bulk .out").click(); assert "4" in g.inner_text("#pop") and g.evaluate("db.tx.length") == before
        g.click("#pop .main"); g.wait_for_timeout(100); assert g.evaluate("db.tx.length") == before - 4 and g.evaluate("picked.size") == 0; saved(g)
        rows.nth(0).focus(); g.keyboard.press(" "); g.keyboard.press("Shift+ArrowDown"); assert g.evaluate("picked.size") == 2
        g.keyboard.press("Control+a"); assert g.evaluate("picked.size === pcList().length")
        if g.evaluate("panelKey()"): g.keyboard.press("Escape"); assert g.evaluate("!panelKey() && picked.size > 0"), "the open panel goes first"
        g.keyboard.press("Escape"); assert g.evaluate("picked.size") == 0
        g.evaluate("Object.assign(pcR, pcBlank()); draw()")
        g.locator(".pc-records tr[data-id=in] input").click(); g.locator(".pc-records tr[data-id=tr] input").click()
        assert "разные виды" in g.inner_text(".bulk"); g.keyboard.press("Escape")
        g.evaluate("picked.clear();repaint()")

        # keys do nothing special while typing, and leave the browser's own combinations alone
        g.fill(".pc-q", ""); g.locator(".pc-q").click(); g.keyboard.type("nе/?"); assert g.input_value(".pc-q") == "nе/?" and not g.is_visible("#pc-panel")
        g.fill(".pc-q", ""); g.wait_for_timeout(250); g.evaluate("document.activeElement.blur()")
        g.evaluate("window.__stopped = 0; window.addEventListener('keydown', e => { if (e.defaultPrevented) __stopped++ })")
        for k in ("Control+r", "Control+f", "Control+n", "Control+p"):
            g.evaluate("k => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, code: 'Key' + k.toUpperCase(), ctrlKey: true, bubbles: true, cancelable: true}))", k[-1])
        assert g.evaluate("__stopped") == 0

        # ==== search and commands
        g.keyboard.press("Control+k"); assert focus(g) == "Поиск и команды"; assert g.locator(".hit").count() >= 14
        def find(q):
            g.fill("#pc-over input", q); return g.locator(".hit").all_inner_texts()
        assert "Карта" in find("карт")[0] and any("Еда / Кафе" in t for t in find("кафе")) and any("Кредит" in t for t in find("креди"))
        assert any("22.12.2026" in t for t in find("Подарок")) and find("нет такого слова") == []
        find("бюдж"); g.keyboard.press("Enter"); g.wait_for_timeout(100); assert g.evaluate("[S.tab,S.open]") == ["stats", "budget_screen"] and not g.evaluate("paletteOpen()")
        g.keyboard.press("Control+k"); find("доход"); g.keyboard.press("Enter"); g.wait_for_timeout(80)
        assert g.locator("#pc-panel [data-field=type] .on").inner_text() == "Доход"; g.keyboard.press("Escape")
        g.keyboard.press("Control+k"); find("Подарок"); g.keyboard.press("Enter"); g.wait_for_timeout(100); assert g.evaluate("shownRecord()") == "usd1"
        g.keyboard.press("Escape"); g.keyboard.press("?"); assert "Shift + Enter" in g.inner_text("#pc-over"); g.keyboard.press("Escape"); assert not g.evaluate("paletteOpen()")

        # ==== the overview: blocks moved and resized without a mouse, kept after a reload
        g.evaluate("addRule({name:'Аренда',type:1,amount:50000,acc:'card',cat:'gifts',repeat:{unit:'month',every:1,start:today},remind:[]});saveGoal({name:'Отпуск',target:100000,cur:'BYN'});saveBudget('total',pkey(today),500000,true);save();pcGo('board')"); g.wait_for_timeout(300)
        assert "Аренда" in g.inner_text(".pc-widget[data-id=upcoming]") and "Отпуск" in g.inner_text(".pc-widget[data-id=plans]") and "Осталось" in g.inner_text(".pc-widget[data-id=budget]")
        order = lambda: g.evaluate("pcLayout().filter(x=>!x.off).map(x=>x.id)")
        was = order(); g.locator(".pc-widget[data-id=where] .tool[title='Переставить раньше']").click(); now = order()
        assert now[:2] == [was[1], was[0]]; g.locator(".pc-widget[data-id=where] .tool[title='Ширина']").click(); saved(g)
        g.reload(); g.wait_for_timeout(700); g.evaluate("closePop()"); assert order() == now and g.evaluate("pcLayout()[0].w") == 2
        g.locator(".pc-widget[data-id=upcoming] .line-row").first.click(); assert "Аренда" in g.inner_text("#sheet")
        r = g.locator("#sheet").bounding_box(); assert r["x"] + r["width"] >= 1439 and r["height"] >= 890, "windows open at the right edge"
        g.keyboard.press("Escape"); assert not g.is_visible("#sheet")

        # accounts, goals, loans: tables; an account's details in the panel
        g.evaluate("pcGo('accounts')"); g.locator(".pc-table tr.go", has_text="Карта").first.click(); assert "Последние записи" in g.inner_text("#pc-panel")
        g.evaluate("pcGo('loans')"); assert not g.is_visible("#pc-panel"); g.locator("main tr.go").first.click(); assert g.evaluate("!!S.loan") and g.is_visible("#back")
        g.click("#back"); assert g.evaluate("S.loan") == "" and g.locator("main .pc-table").count() == 1

        # ==== every section at five sizes and three zooms: nothing outside the window, no errors
        wide = """(() => { const W = document.documentElement.clientWidth, z = pcs().scale / 100;
          return [document.documentElement.scrollWidth > W + 1 ? 'page' : '', ...[...document.querySelectorAll('header *, main *, #pc-panel *')].filter(e => { const b = e.getBoundingClientRect();
            return b.width && b.height && b.right > innerWidth + 2 && !e.closest('.pc-records,.pc-records-wide,.table-scroll,.box,.film,svg') }).slice(0, 3).map(e => e.tagName + '.' + e.className)].filter(Boolean) })()"""
        for w, h in ((1920, 1080), (1440, 900), (1280, 800), (1024, 768), (800, 900)):
            g.set_viewport_size({"width": w, "height": h}); g.wait_for_timeout(350)
            assert g.evaluate("document.body.dataset.side") == ("icons" if w < 1100 else "full"), w
            for s in SECTIONS:
                g.evaluate(f"pcGo({s!r})"); g.wait_for_timeout(60)
                assert g.evaluate(wide) == [], (w, s, g.evaluate(wide))
                assert "undefined" not in g.inner_text("main") and "NaN" not in g.inner_text("main") and "null" not in g.inner_text("main"), s
            g.evaluate("pcGo('records'); entryPanel(null)"); g.wait_for_timeout(80); assert g.evaluate(wide) == [], (w, "form")
            foot = g.locator("#pc-panel .panel-foot .main").bounding_box(); assert foot["y"] + foot["height"] <= h, "the button is always in sight"
            g.keyboard.press("Escape")
        g.set_viewport_size({"width": 1280, "height": 800})
        for z in (80, 110, 125):
            g.evaluate(f"pcSet('scale', {z}); applyTheme(); draw()"); g.wait_for_timeout(100)
            for s in ("board", "records", "accounts", "loans"):
                g.evaluate(f"pcGo({s!r})"); g.wait_for_timeout(60); assert g.evaluate("document.documentElement.scrollWidth - innerWidth") <= 1, (z, s)
        g.evaluate("pcSet('scale', 100); applyTheme(); draw()")
        # the menu folds and unfolds; every style draws; the phone's look stays its own
        g.set_viewport_size({"width": 1440, "height": 900}); g.wait_for_timeout(350); g.click("nav .fold"); assert g.evaluate("document.body.dataset.side") == "icons"
        assert g.locator("nav button[data-nav=records]").get_attribute("title") == "Записи"; g.click("nav .fold"); saved(g)
        phone = g.evaluate("JSON.stringify([db.dark, db.style, db.ui])")
        for st in g.evaluate("Object.keys(STYLES)"):
            g.evaluate("s => { pcSet('style', s); applyTheme(); pcGo('records') }", st)
            c = g.evaluate("(() => { const s = e => getComputedStyle(e); return [s(document.querySelector('nav button[data-nav=cal]')).color, s(document.querySelector('nav')).backgroundColor] })()")
            assert c[0] != c[1], st
        g.evaluate("pcSet('style', 'phone'); applyTheme(); draw()"); assert g.evaluate("JSON.stringify([db.dark, db.style, db.ui])") == phone
        assert errors == [], errors
    print("the computer's interface: ok")
finally:
    PAGE.unlink()
