"""What the phone is handed to remind of: the hour, the text in three languages, no sum on a locked
screen or with hidden amounts, one more reminder after a missed payment, and the permission."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

import webtest  # noqa: F401  builds the bundles and lets evaluate see the app's names

os.chdir(Path(__file__).parent.parent)
STUB = Path("tests/stub.js").read_text()

SETUP = """(() => {
  db.accounts = [{id:'a', name:'Карта', group:'Card', cur:'BYN'}];
  db.cats = [{id:'c', name:'Дом', type:1, parent:''}]; index();
  const rule = (name, start) => addRule({name, type:1, amount:123450, acc:'a', cat:'c', remind:[1],
    repeat:{unit:'month', every:1, start}});
  rule('Аренда', '2026-12-15'); rule('Интернет', '2026-12-09');
  save(); syncReminders(); })()"""
LANGS = {
    "ru": ("Через 1 дн.", "Платёж просрочен", "Платежи"),
    "en": ("In 1 d.", "Payment overdue", "Payments"),
    "be": ("Праз 1 дн.", "Плацёж пратэрмінаваны", "Плацяжы"),
}

with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    for lang, (soon, late_word, channel) in LANGS.items():
        g = b.new_page(viewport={"width": 390, "height": 800})
        g.on("pageerror", lambda e: errors.append(str(e)))
        g.add_init_script(STUB.replace("lang() {", "lang() { return '%s';" % lang, 1))
        g.clock.set_fixed_time("2026-12-10T12:00:00")
        g.goto(Path("assets/index.html").resolve().as_uri())
        g.wait_for_timeout(300)
        g.evaluate(SETUP)
        sent = lambda: {r["id"].split("|", 1)[1]: r for r in g.evaluate("window.__reminders") if r["title"] == "Аренда"}
        first = sent()
        r = first["2026-12-15|1"]
        assert (r["at"], r["time"], r["channel"]) == ("2026-12-14", "09:00", channel), r
        assert r["public"].startswith(soon[:4]) and "234" not in r["public"], r
        sum_text = g.evaluate("money(123450, 'BYN')")
        assert r["text"] == r["public"] + " · " + sum_text, (r, sum_text)
        # the day after the payment, once more
        r = first["2026-12-15|late"]
        assert (r["at"], r["public"]) == ("2026-12-16", late_word), r
        # yesterday's unpaid payment still gets its repeat today
        ids = [x["id"].split("|", 1)[1] for x in g.evaluate("window.__reminders") if x["title"] == "Интернет"]
        assert "2026-12-09|late" in ids and "2026-12-09|1" not in ids, ids

        # hidden amounts: the list is handed over again, without sums
        g.click("#eye")
        g.wait_for_timeout(100)
        assert all(x["text"] == x["public"] for x in g.evaluate("window.__reminders"))
        g.click("#eye")
        g.wait_for_timeout(100)

        # paid: neither it nor its repeat is left
        g.evaluate("""(() => { const r = db.recurring.find(x => x.name === 'Аренда');
          confirm(occurrence(r, '2026-12-15'), {amount:123450, acc:'a', cat:'c', date:today}, save); syncReminders(); })()""")
        assert not [k for k in sent() if k.startswith("2026-12-15")], sent()
        g.close()

    # the hour is a setting
    g = b.new_page(viewport={"width": 390, "height": 800})
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.clock.set_fixed_time("2026-12-10T12:00:00")
    g.goto(Path("assets/index.html").resolve().as_uri())
    g.wait_for_timeout(300)
    g.evaluate(SETUP)
    g.evaluate("S.tab = 'settings'; S.edited = 'general'; draw(); 1")
    field = g.get_by_label("Время напоминаний о платежах")
    assert field.input_value() == "09:00"
    field.fill("19:45")
    field.dispatch_event("change")
    assert g.evaluate("db.remindAt") == "19:45"
    assert {x["time"] for x in g.evaluate("window.__reminders")} == {"19:45"}
    # words about the permission only after Android was refused
    g.evaluate("closePop(); window.onRemindersAnswer(true); 1")
    assert g.evaluate("document.getElementById('pop').hidden")
    g.evaluate("window.onRemindersAnswer(false); 1")
    assert "Разрешите уведомления" in g.inner_text("#pop")
    assert not errors, errors
    b.close()

print("reminders handed to Android: three languages, the hour, no sums on a locked screen: ok")
