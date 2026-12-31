"""Instalments, grace period, deposits, investments, debts between people, merged account types: python3 tests/accounts_test.py [folder for screenshots]"""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
STUB = (ROOT / "tests/stub.js").read_text()
SHOTS = sys.argv[1] if len(sys.argv) > 1 else ""
NOW = "2027-01-20T10:00:00"  # a fixed day: every date below is counted from it
ACC = lambda i, n, g, c="BYN", **k: {"id": i, "name": n, "group": g, "cur": c, **k}
DATA = {
    "v": 2, "rates": {"BYN": 1, "USD": 3}, "budgets": {}, "drawerSeen": True, "lastAcc": "card",
    "accounts": [ACC("card", "Моя карта", "Card"), ACC("deb", "Зарплатная", "Debit Card"), ACC("main", "Текущий", "Accounts"),
                 ACC("part", "Халва", "Overdrafts", limit=1000000), ACC("dep", "Вклад", "Savings"), ACC("inv", "Брокер", "Investments", "USD")],
    "cats": [{"id": "food", "name": "Еда", "type": 1, "parent": ""}, {"id": "int", "name": "Проценты", "type": 0, "parent": ""}],
    "tx": [{"id": "a", "date": "2026-11-01", "t": 1, "type": 3, "acc": "card", "amt": 500000, "byn": 500000, "note": ""},
           {"id": "b", "date": "2026-12-10", "t": 1, "type": 1, "acc": "part", "cat": "food", "amt": 120000, "byn": 120000, "note": "Холодильник"},
           {"id": "c", "date": "2026-12-20", "t": 1, "type": 1, "acc": "part", "cat": "food", "amt": 30000, "byn": 30000, "note": "Продукты"},
           {"id": "d", "date": "2027-01-05", "t": 1, "type": 1, "acc": "part", "cat": "food", "amt": 7000, "byn": 7000, "note": "Кафе"},
           {"id": "e", "date": "2026-12-31", "t": 1, "type": 3, "acc": "dep", "amt": 1000000, "byn": 1000000, "note": ""},
           {"id": "f", "date": "2026-12-01", "t": 1, "type": 2, "acc": "card", "to": "inv", "amt": 300000, "toAmt": 100000, "byn": 300000, "note": ""}],
}

# an installation from before 1.0.71, where dollars are shown without cents; the setting stays
DATA.setdefault("cur", {})["USD"] = {"sym": "$", "name": "Доллар США", "dec": 0}

with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={"width": 390, "height": 860})
    errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.install(time=NOW)
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB); g.goto((ROOT / "assets/index.html").as_uri()); g.clock.run_for(500)
    g.evaluate("Store.remindersAllowed = () => true")
    clean = lambda s: s.replace("\u00a0", " ").replace("\u202f", " ")
    main = lambda: clean(g.inner_text("main")); sheet = lambda: clean(g.inner_text("#sheet"))
    acc = lambda i: f"db.accounts.find(a => a.id === '{i}')"
    bal = lambda i: g.evaluate(f"balances()['{i}'] || 0")
    btn = lambda t: g.locator("#sheet button", has_text=t).first.click()
    lab = lambda t: g.get_by_label(t, exact=True)
    n_shot = [0]
    def shot(name):
        g.clock.run_for(400)
        if SHOTS: n_shot[0] += 1; g.screenshot(path=f"{SHOTS}/a{n_shot[0]:02}_{name}.png")
    def choose(pick, option):
        pick.click(); g.locator("#pop button", has_text=option).first.click()
    plan = lambda i: g.evaluate(f"accountPlan({acc(i)})")
    dues = lambda: g.evaluate("dues('2028-12-31').map(x => [x.kind, x.date, x.sum])")

    # ---- one type instead of three; the names for Money Manager files stay
    g.evaluate("S.tab='accounts';draw()"); t = main()
    assert t.count("Счета и карты") == 1 and "Дебетовые" not in t, t
    g.evaluate(f"accountSheet({acc('deb')})"); assert "Счета и карты" in sheet(); g.fill("#sheet input >> nth=0", "Зарплата"); g.click("#sheet button.main")
    assert g.evaluate(f"[{acc('deb')}.name, {acc('deb')}.group]") == ["Зарплата", "Debit Card"]
    g.evaluate(f"accountSheet({acc('deb')})"); g.locator("#sheet .pick").first.click()
    opts = [clean(x) for x in g.locator("#pop button").all_inner_texts()]; assert opts.count("Счета и карты") == 1, opts
    g.evaluate("closePop();closeSheet()")
    assert g.evaluate("DIMS.group[1](db.tx.find(x=>x.id==='a'))") == "Accounts"

    # ---- instalments: taken from the record, a payment passed before today, the rest ahead
    plan("part"); assert "Настроить льготный период" in sheet(); btn("Покупка в рассрочку")
    choose(g.locator("#sheet .pick").first, "Холодильник")
    assert lab("Сумма покупки").input_value() == "1200"
    btn("Сохранить"); assert g.evaluate(f"!{acc('part')}.parts"), "without the number of payments nothing is saved"
    lab("Платежей всего").fill("12"); assert "100,00 Br в месяц, последний платёж 10.12.2027" in sheet(), sheet()
    assert lab("Уже оплачено").input_value() == "1", "10 January has passed"
    shot("part_form")
    lab("Уже оплачено").fill("0"); btn("Сохранить"); assert "0 / 12" in sheet() and "Просрочен" in sheet(); shot("part")
    btn("Внести платёж"); assert "Без записи" in sheet(); choose(g.locator("#sheet .pick").first, "Моя карта"); assert "перевод на счёт «Халва»" in sheet(); shot("pay")
    btn("Записать"); assert "1 / 12" in sheet() and bal("card") == 500000 - 300000 - 10000 and bal("part") == -157000 + 10000
    # without a record the balances stay; undone, the payment is due again
    btn("Внести платёж"); choose(g.locator("#sheet .pick").first, "Без записи"); btn("Записать"); assert "2 / 12" in sheet() and bal("part") == -147000
    g.locator("#sheet .part-rows .link", has_text="Отменить").nth(1).click(); assert "1 / 12" in sheet()
    # its record deleted anywhere: not paid any more
    g.evaluate("window.__x = db.tx.pop(); index()"); assert g.evaluate(f"instalmentState({acc('part')}.parts[0]).paidCount") == 0
    g.evaluate("db.tx.push(window.__x); index()"); assert g.evaluate(f"instalmentState({acc('part')}.parts[0]).paidCount") == 1
    # the bank's own payment that does not fit
    btn("Изменить"); lab("Платёж в месяц").fill("50"); assert "не сходится" in sheet(); btn("Сохранить"); assert g.evaluate(f"{acc('part')}.parts[0].pay === undefined")
    lab("Платёж в месяц").fill("105"); btn("Сохранить"); assert g.evaluate(f"instalmentState({acc('part')}.parts[0]).rows.at(-1).sum") == 120000 - 10000 - 10 * 10500  # 100 paid, the rest at 105
    btn("Изменить"); lab("Платёж в месяц").fill(""); btn("Сохранить"); btn("Назад")

    # ---- grace: December's groceries by 25 January; the fridge has payments of its own, January's café is for later
    btn("Настроить льготный период"); assert "Покупки по 31.12.2026 включительно нужно оплатить до 25.01.2027" in sheet(), sheet(); shot("grace_form")
    lab("День выписки").fill("40"); btn("Сохранить"); assert g.evaluate(f"!{acc('part')}.grace"); lab("День выписки").fill("31"); btn("Сохранить")
    assert "до 25.01.2027" in sheet() and "300,00 Br" in sheet(), sheet(); shot("limit_plan")
    assert g.evaluate(f"graceNeeds({acc('part')})") == [{"statement": "2026-12-31", "due": "2027-01-25", "sum": 30000}]
    # an ordinary transfer counts, whoever wrote it; an instalment payment does not
    g.evaluate("saveEntry(entryDefaults({type:2,acc:'card',to:'part',amt:'100',date:'2027-01-15'}))"); assert g.evaluate(f"graceNeeds({acc('part')})[0].sum") == 20000
    plan("part"); btn("Внести"); g.wait_for_selector("#sheet"); lab("Сумма").fill("200"); btn("Записать"); assert "всё оплачено" in sheet(), sheet()
    g.evaluate("closeSheet()")

    # ---- deposit: added monthly, the interest recorded, the next one ahead
    plan("dep"); assert "посчитает доход" in sheet(); lab("Ставка, % годовых").fill("12")
    g.evaluate("""(() => { const d = [...document.querySelectorAll('#sheet .field')].find(x => x.textContent.startsWith('Открыт')).querySelector('button'); d.value = '2026-12-31' })()""")
    lab("Ставка, % годовых").fill("12"); assert "+101,92 Br" in sheet() and "31.01.2027" in sheet(), sheet(); shot("deposit")
    btn("Сохранить"); assert g.evaluate(f"{acc('dep')}.deposit.rate") == 1200
    first = [d for d in dues() if d[0] == "deposit"][0]; assert first == ["deposit", "2027-01-31", 10192], first
    g.evaluate("S.tab='accounts';draw()"); t = main(); assert "проценты 31.01.2027: +101,92 Br" in t and "внести 100,00 Br" in t, t

    # ---- investments: what the money became
    plan("inv"); btn("Добавить вложение"); lab("Количество").fill("8"); lab("Цена покупки").fill("100"); lab("Цена сейчас").fill("112,5"); btn("Сохранить"); assert "Введите" in g.inner_text("#toast")
    g.locator("#sheet input").first.fill("Фонд акций"); btn("Сохранить"); s = sheet()
    assert "800 $" in s and "900 $" in s and "+100 $ (+12,5 %)" in s and "200 $" in s, s; shot("invest")
    assert g.evaluate(f"worthOf({acc('inv')}, balances().inv)") == 110000 and bal("inv") == 100000
    assert g.evaluate(f"[worthThen({acc('inv')}, 100000, '2027-01-19'), worthThen({acc('inv')}, 100000, '2027-01-20')]") == [100000, 110000], "the past keeps what was known then"
    g.locator("#sheet .item").first.click(); btn("Продать"); lab("Количество").fill("9"); assert "Столько нет" in sheet(); lab("Количество").fill("3"); lab("Цена за одну").fill("110"); assert "+30 $" in sheet(), sheet(); btn("Записать")
    assert bal("inv") == 103000 and g.evaluate(f"worthOf({acc('inv')}, balances().inv)") == 103000 + 5000, "sold with 30 of profit, 50 still on paper"
    btn("Докупить"); lab("Количество").fill("5"); lab("Цена за одну").fill("110"); assert "Средняя цена станет 105 $" in sheet(), sheet(); btn("Записать"); assert g.evaluate(f"{acc('inv')}.hold[0].qty") == 10
    btn("Назад"); btn("Обновить цены"); lab("Фонд акций").fill("90"); btn("Сохранить"); assert "−150 $" in sheet(), sheet(); g.evaluate("closeSheet()")
    # importing a Money Manager file keeps what the file does not know (the list of fields is in one place)
    src = (ROOT / "web/data/moneymanager.ts").read_text(); assert all(f'"{k}"' in src.split("ACC_OWN = [")[1].split("]")[0] for k in ["limit", "parts", "grace", "deposit", "hold", "gains", "people"])

    # ---- debts between people
    g.evaluate("S.tab='loans';S.loan='';draw()"); assert "Долги людям" in main(); g.locator("main button", has_text="Новый долг").click()
    g.locator("#sheet input").nth(0).fill("Саша"); lab("Сумма").fill("300"); assert "Деньги ушли со счёта" in sheet(); was = bal("card")
    # no account is made: the user chooses one
    n = g.evaluate("db.accounts.length"); btn("Сохранить"); assert "Выберите счёт долга" in g.inner_text("#toast") and g.evaluate("db.owes.length") == 0 and bal("card") == was
    choose(g.locator("#sheet .pick").last, "Моя карта"); btn("Сохранить"); assert g.evaluate("db.owes.length") == 0, "the same account twice"
    choose(g.locator("#sheet .pick").last, "Текущий"); assert "«Моя карта» и «Текущий»" in sheet(), sheet(); shot("owe_form")
    btn("Сохранить"); debt = g.evaluate("db.owes[0].acc"); assert debt == "main" and g.evaluate("db.accounts.length") == n; assert "300,00 Br" in sheet() and bal("card") == was - 30000 and bal(debt) == 30000
    btn("Мне вернули"); lab("Сумма").fill("400"); btn("Записать"); assert bal(debt) == 30000, "no more than is owed"
    lab("Сумма").fill("100"); btn("Записать"); assert "200,00 Br" in sheet() and bal(debt) == 20000 and bal("card") == was - 20000; shot("owe")
    g.locator("#sheet button", has_text="Простить").click(); g.locator("#pop button.main").click(); assert "Долг прощён" in sheet() and bal(debt) == 0
    # to another account with everything recorded; an account the app once made goes away empty
    total = bal("card"); g.evaluate("db.accounts.push({id:'auto',name:'Долги людям',group:'Loan',cur:'BYN',people:true}); index(); moveOwe(db.owes[0],'auto'); index()"); assert bal("main") == 0 and bal("auto") == 0 and g.evaluate("db.tx.filter(x => x.acc==='auto' || x.to==='auto').length") == 3
    btn("Изменить"); choose(g.locator("#sheet .pick").last, "Моя карта"); btn("Сохранить"); assert g.evaluate("db.owes[0].acc") == "auto"
    choose(g.locator("#sheet .pick").last, "Брокер"); btn("Сохранить"); assert g.evaluate("[db.owes[0].acc, !!A.auto.gone, oweBack(db.owes[0])[0].sum]") == ["inv", True, 10000] and bal("card") == total
    assert g.evaluate("db.tx.find(x => x.id === db.owes[0].tx).toAmt") == 10000, "300 rubles are 100 dollars"
    btn("Изменить"); choose(g.locator("#sheet .pick").last, "Текущий"); btn("Сохранить"); assert bal("main") == 0 and g.evaluate("usualOweAccount()") == "main"
    # my own, without records, with a date
    g.evaluate("closeSheet();oweForm()"); choose(g.locator("#sheet .pick").first, "Я должен"); g.locator("#sheet input").nth(0).fill("Мама"); lab("Сумма").fill("50")
    g.evaluate("""(() => { const d = [...document.querySelectorAll('#sheet .field')].find(x => x.textContent.startsWith('Вернуть до')).querySelector('button'); d.value = '2027-01-22' })()""")
    choose(g.locator("#sheet .field", has_text="Деньги пришли").locator(".pick"), "Без записи"); assert not g.locator("#sheet .field", has_text="Счёт долга").is_visible(); btn("Сохранить"); assert g.evaluate("[db.owes[1].mine, db.owes[1].tx ?? null, db.owes[1].due]") == [True, None, "2027-01-22"]
    g.evaluate("closeSheet();draw()"); assert "✓ Долг прощён" in main(); shot("loans")

    # ---- what a tap on an account opens, and its balance over a year
    tap = lambda: (g.evaluate("closeSheet();S.tab='accounts';S.edited='';draw()"), g.locator("main .item.tap", has_text="Моя карта").first.click())
    tap(); assert g.evaluate("[S.tab, S.acc]") == ["records", "card"], "as before until chosen"
    def pick(name): g.evaluate("closeSheet();S.acc='';S.tab='settings';S.edited='accounts';draw()"); choose(g.locator("main .pick").first, name)
    pick("Настройки счёта"); tap(); assert "Тип счёта" in sheet() and g.evaluate("S.tab") == "accounts"
    pick("График баланса"); tap(); s = sheet(); assert "Баланс за год" in s and "Последние записи" not in s, s; g.clock.run_for(100); assert g.locator("#sheet canvas").count() == 1
    y = g.evaluate(f"yearBalance({acc('card')})"); at = dict(zip(y["days"], y["values"]))
    assert y["days"][0] == "2026-01-20" and y["days"][-1] == "2027-01-20" and len(y["days"]) == 366
    assert at["2026-10-31"] is None and at["2026-11-01"] == 500000 and at["2026-11-30"] == 500000 and at["2026-12-01"] == 200000 and y["values"][-1] == bal("card"), y["values"][-30:]
    y = g.evaluate(f"yearBalance({acc('part')})"); assert dict(zip(y["days"], y["values"]))["2026-12-10"] == 1000000 - 120000, "with a limit: what can be used"
    y = g.evaluate(f"yearBalance({acc('inv')})"); assert y["values"][-2] == 100000 and y["values"][-1] == g.evaluate(f"shownBalance({acc('inv')}, balances().inv)"), "gains as they were known"
    pick("Всё вместе"); tap(); s = sheet(); assert "Последние записи" in s and "Моя карта → Текущий" in s, s; shot("view")
    g.locator("#sheet .item").first.click(); assert g.evaluate("S.tab") == "add" and g.evaluate("$('shade').hidden")
    tap(); btn("Все записи счёта"); assert g.evaluate("[S.tab, S.acc]") == ["records", "card"]; tap(); btn("Настройки счёта"); assert "Тип счёта" in sheet()
    assert g.evaluate("yearLine({id:'none',cur:'BYN'}).textContent") == "Записей нет"
    # swiping goes a year back and forward, not past the first record or today
    y = g.evaluate(f"yearBalance({acc('card')}, 1)"); assert y["days"][0] == "2025-01-20" and y["days"][-1] == "2026-01-20" and set(y["values"]) == {None}
    g.evaluate("db.tx.unshift({id:'old',date:'2025-06-01',t:1,type:3,acc:'card',amt:7000,byn:7000,note:''}); index()"); g.evaluate("tapAccount(A.card)"); g.clock.run_for(100)
    swipe = lambda dx: g.evaluate("""dx => { const n = document.querySelector('.year-line .box'), t = x => new Touch({identifier: 1, target: n, clientX: x, clientY: 300});
        n.dispatchEvent(new TouchEvent('touchstart', {touches: [t(200)], changedTouches: [t(200)], bubbles: true})); n.dispatchEvent(new TouchEvent('touchend', {touches: [], changedTouches: [t(200 + dx)], bubbles: true})) }""", dx)
    year = lambda: g.inner_text(".year-nav b"); assert year() == "20.01.2026 — 20.01.2027"
    swipe(-120); assert year() == "20.01.2026 — 20.01.2027", "nothing after today"; swipe(30); assert year().startswith("20.01.2026"), "a small move is not a swipe"
    swipe(120); assert year() == "20.01.2025 — 20.01.2026" and "70,00 Br" in sheet(); shot("year_before"); swipe(120); assert year().startswith("20.01.2025"), "nothing before the first record"
    g.click(".year-nav [aria-label='Следующий год']"); assert year().startswith("20.01.2026"); swipe(120); swipe(-120); assert year().startswith("20.01.2026")
    g.evaluate("db.tx.shift(); index(); closeSheet();S.acc=''")

    # ---- the calendar, the list, home, reminders, the forecast
    g.evaluate("S.tab='payments';S.payView='month';S.payDay='2027-01-22';draw()"); assert "Мама" in main() and "−50,00 Br" in main(); shot("calendar")
    g.evaluate("S.payView='agenda';draw()"); t = main(); assert "По счетам, кредитам и долгам" in t and "Холодильник" in t and "Вклад" in t; shot("agenda")
    g.locator("main .pay-row", has_text="Мама").first.click(); assert "Вернуть долг" in sheet(); g.evaluate("closeSheet()")
    r = g.evaluate("reminders()"); assert {"at": "2027-01-21", "title": "Мама"}.items() <= [x for x in r if x["title"] == "Мама"][0].items() and [x["at"] for x in r if x["title"] == "Холодильник" and not x["id"].endswith("|late")] == ["2027-02-09", "2027-03-09"], r
    assert [x["at"] for x in r if x["title"] == "Холодильник" and x["id"].endswith("|late")] == ["2027-02-11", "2027-03-11"], r
    assert len({x["id"] for x in r}) == len(r)
    f = g.evaluate("(() => { const f = forecast('2027-02-10'), l = f.days.length - 1; return [f.balance.card[l], f.balance.part[l], f.balance.dep[l]] })()")
    assert f == [bal("card") - 10000, bal("part") + 10000, 1000000 + 10192], f
    g.evaluate("S.payView='forecast';draw()"); shot("forecast"); g.evaluate("S.tab='accounts';draw()"); shot("accounts")
    # interest recorded on its day is not asked for again
    g.clock.set_system_time("2027-01-31T10:00:00"); g.evaluate("db && 0"); g.reload(); g.clock.run_for(500)
    if g.evaluate("today") == "2027-01-31" and g.evaluate("db.accounts.some(a => a.deposit)"):
        plan("dep"); assert "ещё не записаны: 101,92 Br" in sheet(), sheet(); btn("Записать проценты"); choose(g.locator("#sheet .pick").nth(1), "Проценты"); btn("Записать"); assert bal("dep") == 1010192 and "ещё не записаны" not in sheet()
        assert [d for d in dues() if d[0] == "deposit"][0][1] == "2027-02-28"; print("  payout day checked")
    assert not errors, errors
    b.close()
print("accounts ok")
