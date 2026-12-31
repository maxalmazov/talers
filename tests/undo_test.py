"""A deleted record comes back as it was, with what counted it; the words for money in and out; resetting
the settings resets the style."""

import json
from pathlib import Path

from playwright.sync_api import sync_playwright

import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

SETUP = """(() => {
  db.accounts = [{id: 'card', name: 'Card', group: 'Card', cur: 'BYN'}];
  db.cats = [{id: 'food', name: 'Food', type: 1, parent: ''}, {id: 'pay', name: 'Salary', type: 0, parent: ''}];
  const t = (id, extra) => ({id, date: today, t: 1, type: 1, acc: 'card', cat: 'food', amt: 1000, byn: 1000, note: id, ...extra});
  db.tx = [t('first'), t('full', {desc: 'long text', tags: ['g'], photo: 'p.jpg', mark: true}), t('last')];
  db.tags = [{id: 'g', name: 'tag'}];
  db.recurring = [];
  index(); save(); S.tab = 'records'; draw();
  return 1;
})()"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 390, "height": 850})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(500)
    g.evaluate(SETUP)
    stored = lambda: g.evaluate("JSON.parse(Store.dbLoad()).tx.map(x => x.id).sort()")
    records = lambda: g.evaluate("JSON.stringify(db.tx)")
    undo = g.locator("#toast button", has_text="Вернуть")

    # ---- from the record's own screen: every field and the place in the list
    before = records()
    g.evaluate("openEntry(db.tx[1])")
    g.click("#view button.out:has-text('Удалить')"); g.click("#pop .main")
    assert stored() == ["first", "last"] and "Запись удалена" in g.inner_text("#toast")
    box = undo.bounding_box()
    assert box["height"] >= 44 and box["width"] >= 44, box
    undo.click()
    assert records() == before and stored() == ["first", "full", "last"], records()
    assert g.locator("#toast").is_hidden()

    # ---- a payment's record: the payment is waiting again, and paid again after the way back
    g.evaluate("""(() => {
      db.recurring = [{id: 'r', name: 'Rent', type: 1, status: 'active', acc: 'card', cat: 'food', amount: 500,
        repeat: {unit: 'month', every: 1, start: today}, occ: {}}];
      const o = occurrences(today, today)[0];
      return confirm(o, expected(o), persist).error;
    })()""")
    status = "occurrences(today, today)[0].status"
    assert g.evaluate(status) == "completed"
    g.evaluate("askDelete(db.tx[db.tx.length - 1], () => draw())"); g.click("#pop .main")
    assert g.evaluate(status) != "completed"
    undo.click()
    assert g.evaluate(status) == "completed" and len(stored()) == 4

    # ---- a repayment of a debt: the record and the line in the debt's history
    g.evaluate("""(() => {
      db.owes = [{id: 'o', who: 'Ann', mine: false, sum: 5000, cur: 'BYN', date: today,
        back: [{id: 'b', date: today, sum: 1000, tx: 'first'}]}];
      save(); oweSheet(db.owes[0]); return 1;
    })()""")
    g.click("#sheet >> text=Отменить возврат"); g.click("#pop .main")
    assert g.evaluate("[db.owes[0].back.length, db.tx.some(x => x.id === 'first')]") == [0, False]
    undo.click()
    assert g.evaluate("[db.owes[0].back.map(x => x.tx), db.tx.some(x => x.id === 'first')]") == [["first"], True]
    assert g.evaluate("JSON.parse(Store.dbLoad()).meta.owes").count('"first"') == 1
    g.evaluate("closeSheet()")

    # ---- what was said stays said: a later message takes the button away
    g.evaluate("askDelete(db.tx[0], () => draw())"); g.click("#pop .main")
    g.evaluate("toast('x')")
    assert undo.count() == 0

    # ---- income is received, a payment that will not happen is not "cancelled"
    g.evaluate("""(() => {
      db.recurring.push({id: 's', name: 'Salary', type: 0, status: 'active', acc: 'card', cat: 'pay', amount: 900,
        repeat: {unit: 'month', every: 1, start: today}, occ: {}});
      occSheet(occurrences(today, today).find(o => o.type === 0)); return 1;
    })()""")
    sheet = g.inner_text("#sheet")
    assert "Получить" in sheet and "Оплатить" not in sheet and "Не будет" in sheet and "Отменить" not in sheet, sheet

    # ---- resetting the settings resets the style, records stay
    g.evaluate("closeSheet();setStyle('newyork');save()")
    kept = stored()
    g.evaluate("resetSettings(false)"); g.wait_for_timeout(600)
    assert g.evaluate("[styleId(), db.styles === undefined]") == ["classic", True]
    assert stored() == kept and g.evaluate("db.tx.length") == len(kept)
    assert errors == [], errors
    b.close()

print("undo of a deletion, words for income, reset of the style: ok")
