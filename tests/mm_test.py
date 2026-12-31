"""Money Manager round trips: python3 tests/mm_test.py

The app's backupOps() SQL is applied to a real .mmbak (assets/template.mmbak) with SQLite, the file
is read back with the app's own queries (as MmBackup.java does) and converted again. Checks the
amounts of transfers and adjustments both ways, repeated exports, edits and deletions of one side of
a transfer, the three-way merge policy, the equality rules and the checks on imported rows.
"""
import json, shutil, sqlite3, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
import mm_sql
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
work = Path(tempfile.mkdtemp())


def rows(path, sql):
    """What MmBackup.read gives the app: every value as text, NULL as ""."""
    c = sqlite3.connect(path)
    out = {}
    for name, q in sql.items():
        try:
            out[name] = [["" if v is None else str(v) for v in r] for r in c.execute(q)]
        except sqlite3.OperationalError:
            if not name.startswith(("tags", "txtags")): raise
    c.close()
    return out


def apply(src, ops, dest):
    """What MmBackup.build does: a copy of the base file with every change in one transaction."""
    shutil.copy(src, dest)
    c = sqlite3.connect(dest)
    with c:
        for sql, args in mm_sql.statements(ops):
            c.execute(sql, args)
    c.close()


SETUP = """(() => {
  db.cur = db.cur || {};
  Object.assign(db.cur, {BYN: {name: 'Belarusian ruble', sym: 'Br', dec: 2},
    USD: {name: 'US dollar', sym: '$', dec: 2}, EUR: {name: 'Euro', sym: '€', dec: 2}});
  db.rates = {BYN: 1, USD: 3, EUR: 3.5};
  db.accounts = [{id: 'cash', name: 'Cash', group: 'Cash', cur: 'BYN'},
    {id: 'card', name: 'Card', group: 'Card', cur: 'BYN'},
    {id: 'usd', name: 'Dollars', group: 'Savings', cur: 'USD'},
    {id: 'eur', name: 'Euros', group: 'Savings', cur: 'EUR'}];
  db.cats = [{id: 'food', name: 'food', type: 1, parent: ''}, {id: 'pay', name: 'salary', type: 0, parent: ''}];
  db.tags = []; db.budgets = {}; db.fromMm = true;
  const t = (id, o) => Object.assign({id, date: '2026-11-0' + (1 + db.tx.length % 9), t: db.tx.length, note: ''}, o);
  db.tx = [
    t('exp', {type: 1, acc: 'cash', cat: 'food', amt: 1250, byn: 1250, note: 'bread'}),
    t('inc', {type: 0, acc: 'card', cat: 'pay', amt: 300000, byn: 300000, desc: 'November'}),
    t('zero', {type: 1, acc: 'cash', cat: 'food', amt: 0, byn: 0}),
    t('same', {type: 2, acc: 'cash', to: 'card', amt: 5000, byn: 5000, toAmt: 5000}),
    t('buy', {type: 2, acc: 'card', to: 'usd', amt: 30000, byn: 30000, toAmt: 9950}),
    t('cross', {type: 2, acc: 'usd', to: 'eur', amt: 2000, byn: 6000, toAmt: 1700}),
    t('plus', {type: 3, acc: 'cash', amt: 777, byn: 777}),
    t('minus', {type: 3, acc: 'card', amt: -1234, byn: -1234}),
  ];
  index();
  return [TRF, ADJ];
})()"""
FIELDS_JS = "FIELDS.tx"


def main():
    with sync_playwright() as p:
        g = p.chromium.launch().new_page()
        errors = []
        g.on("pageerror", lambda e: errors.append(str(e)))
        g.add_init_script(STUB + ";Store.baseRows=()=>window.__base;")
        g.goto(URL); g.wait_for_timeout(500)
        sql = mm_sql.queries()
        trf, adj = g.evaluate(SETUP)
        assert (trf, adj) == (2, 3)

        base = work / "base.mmbak"; shutil.copy(ROOT / "assets/template.mmbak", base)
        g.evaluate("r => { window.__base = r }", json.dumps(rows(base, sql)))
        assert g.evaluate("checkRows(JSON.parse(__base))") == []

        def export(name):
            ops = g.evaluate("backupOps()")
            out = work / name
            apply(base, ops, out)
            return ops, out

        def imported(path):
            return g.evaluate("r => convert(JSON.parse(r)).tx", json.dumps(rows(path, sql)))

        def by_id(l): return {x["id"]: x for x in l}

        def check_same(path, what):
            back = by_id(imported(path))
            mine = by_id(g.evaluate("db.tx"))
            assert back.keys() == mine.keys(), (what, sorted(back), sorted(mine))
            for i, x in mine.items():
                assert g.evaluate("([a, b]) => same(a, b, FIELDS.tx)", [x, back[i]]), (what, x, back[i])
            return back

        # 1. app -> Money Manager -> app: every field, transfer and adjustment amounts exact
        ops, f1 = export("one.mmbak")
        back = check_same(f1, "first export")
        assert back["buy"]["toAmt"] == 9950 and back["cross"]["toAmt"] == 1700 and back["cross"]["byn"] == 6000
        assert back["minus"]["amt"] == -1234 and back["minus"]["byn"] == -1234 and back["plus"]["amt"] == 777
        c = sqlite3.connect(f1)
        assert c.execute("select count(*) from INOUTCOME where DO_TYPE in ('3','4') and ifnull(IS_DEL,0)=0").fetchone()[0] == 6
        c.close()

        # 2. the exported file becomes the base: a second export changes no record, a merge of it changes nothing
        base = f1
        g.evaluate("r => { window.__base = r }", json.dumps(rows(base, sql)))
        ops, f2 = export("two.mmbak")
        assert not [o for o in ops if o[1] == "INOUTCOME"], [o for o in ops if o[1] == "INOUTCOME"]
        before = g.evaluate("JSON.stringify(db.tx)")
        st = g.evaluate("(() => { const b = readBase().data; return mergeData(b, b, []) })()")
        assert st == {"added": 0, "changed": 0, "removed": 0, "conflicts": 0}, st
        assert json.loads(g.evaluate("JSON.stringify(db.tx)")) == json.loads(before)

        # 3. one side of a transfer edited: both rows follow, no extra rows
        g.evaluate("(() => { const x = db.tx.find(x => x.id === 'buy'); x.toAmt = 10000; x.note = 'rate changed' })()")
        ops, f3 = export("three.mmbak")
        back = check_same(f3, "edited transfer")
        assert back["buy"]["toAmt"] == 10000
        c = sqlite3.connect(f3)
        assert c.execute("select count(*) from INOUTCOME where DO_TYPE='4' and ifnull(IS_DEL,0)=0").fetchone()[0] == 3
        c.close()

        # 4. a deleted transfer: both of its rows are marked deleted
        g.evaluate("db.tx = db.tx.filter(x => x.id !== 'same'); index()")
        ops, f4 = export("four.mmbak")
        check_same(f4, "deleted transfer")
        c = sqlite3.connect(f4)
        assert c.execute("select count(*) from INOUTCOME where DO_TYPE in ('3','4') and ifnull(IS_DEL,0)=0").fetchone()[0] == 4
        c.close()

        # 5. a transfer whose incoming row is missing: the amount received is taken as the amount sent
        r = rows(f1, sql)
        r["tx"] = [x for x in r["tx"] if not (x[1] == "4" and x[6] == "eur")]
        t = by_id(g.evaluate("r => convert(JSON.parse(r)).tx", json.dumps(r)))
        assert t["cross"]["toAmt"] == t["cross"]["amt"] == 2000

        # 6. rows that must not be imported
        bad = {
            "repeated record": lambda r: r["tx"].append(list(r["tx"][0])),
            "record without id": lambda r: r["tx"].__setitem__(0, [""] + r["tx"][0][1:]),
            "bad date": lambda r: r["tx"][0].__setitem__(2, "01.11.2026"),
            "bad amount": lambda r: r["tx"][0].__setitem__(4, "abc"),
            "missing table": lambda r: r.pop("cats"),
            "short rows": lambda r: r["accounts"].__setitem__(0, r["accounts"][0][:3]),
            "repeated account": lambda r: r["accounts"].append(list(r["accounts"][0])),
        }
        for what, change in bad.items():
            r = rows(f1, sql); change(r)
            assert g.evaluate("r => checkRows(JSON.parse(r))", json.dumps(r)), what
        assert g.evaluate("d => checkData(d)", {"v": 2, "tx": [{"id": "a", "date": "2026-01-01", "amt": 1, "byn": 1}] * 2,
                                               "accounts": [{"id": "x"}], "cats": []})
        # an import of a bad file changes nothing
        snapshot = g.evaluate("JSON.stringify(db)")
        r = rows(f1, sql); r["tx"].append(list(r["tx"][0]))
        g.evaluate("r => { Store.pending = () => r; onImport(true) }", json.dumps(r))
        assert g.evaluate("JSON.stringify(db)") == snapshot
        g.evaluate("closePop()")

        # 7. equality: 0, false, null, "" and absent are told apart where they mean different things
        eq = lambda a, b, f: g.evaluate("([a, b, f]) => same(a, b, [f])", [a, b, f])
        assert not eq({"amt": 0}, {}, "amt") and not eq({"amt": 0}, {"amt": "0"}, "amt")
        assert eq({"amt": None}, {}, "amt") and eq({"amt": 0}, {"amt": 0}, "amt")
        assert eq({"note": ""}, {}, "note") and eq({"note": None}, {"note": ""}, "note")
        assert not eq({"note": "0"}, {"note": 0}, "note") and not eq({"note": "false"}, {"note": False}, "note")
        assert eq({"gone": False}, {}, "gone") and not eq({"gone": True}, {}, "gone") and not eq({"gone": "1"}, {"gone": True}, "gone")
        assert eq({"tags": []}, {}, "tags") and not eq({"tags": ["a,b"]}, {"tags": ["a", "b"]}, "tags")
        assert not eq({"t": 0}, {"t": None}, "t") and not eq({"type": 1}, {"type": True}, "type")

        # 8. the three-way merge policy
        merge = """([base, theirs, ours, deleted]) => {
          db.tx = ours; const st = mergeData({tx: base, accounts: [], cats: [], rates: {}},
            {tx: theirs, accounts: [], cats: [], rates: {}, tags: []}, deleted || []);
          return [st, Object.fromEntries(db.tx.map(x => [x.id, x]))] }"""
        r0 = {"id": "r", "date": "2026-01-01", "t": 1, "type": 1, "acc": "cash", "cat": "food", "amt": 100, "byn": 100, "note": "a"}
        mm = dict(r0, amt=200)       # changed in Money Manager
        me = dict(r0, note="mine")   # changed in the app
        local = {"mark": "red", "unread": True, "photos": ["p.jpg"], "custom": 5}
        cases = [
            ("only Money Manager changed", [r0], [mm], [dict(r0, **local)], {"r": dict(mm, **local)}, {"changed": 1, "conflicts": 0}),
            ("only the app changed", [r0], [r0], [me], {"r": me}, {"changed": 0}),
            ("both, the same", [r0], [mm], [mm], {"r": mm}, {"changed": 0, "conflicts": 0}),
            ("both, differently", [r0], [mm], [dict(me, **local)], {"r": dict(mm, **local)}, {"changed": 1, "conflicts": 1}),
            ("deleted in Money Manager", [r0], [], [r0], {}, {"removed": 1}),
            ("marked deleted in Money Manager", [r0], [], [r0], {}, {"removed": 1}, ["r"]),
            ("deleted in the app", [r0], [r0], [], {}, {"added": 0}),
            ("deleted there, changed here", [r0], [], [me], {"r": me}, {"removed": 0, "conflicts": 1}, ["r"]),
            ("deleted here, changed there", [r0], [mm], [], {"r": mm}, {"added": 1}),
            ("new on both sides", [], [dict(r0, id="mm")], [dict(r0, id="app")],
             {"mm": dict(r0, id="mm"), "app": dict(r0, id="app")}, {"added": 1, "removed": 0}),
        ]
        for case in cases:
            what, b0, th, ours, want, counts = case[:6]
            deleted = case[6] if len(case) > 6 else []
            st, got = g.evaluate(merge, [b0, th, ours, deleted])
            assert got == want, (what, got)
            for k, v in counts.items(): assert st[k] == v, (what, st)
        # local fields of accounts and categories survive their change in Money Manager
        st = g.evaluate("""(() => {
          db.accounts = [{id: 'a', name: 'A', group: 'Cash', cur: 'BYN', excluded: true}];
          db.cats = [{id: 'c', name: 'C', type: 1, parent: '', icon: 'X', ord: 4, tr: {en: 'See'}}];
          db.tx = [];
          mergeData({tx: [], accounts: [{id: 'a', name: 'A', group: 'Cash', cur: 'BYN'}], cats: [{id: 'c', name: 'C', type: 1, parent: ''}], rates: {}},
                    {tx: [], accounts: [{id: 'a', name: 'B', group: 'Cash', cur: 'BYN'}], cats: [{id: 'c', name: 'D', type: 1, parent: ''}], rates: {}, tags: []}, []);
          return [db.accounts[0], db.cats[0]] })()""")
        assert st[0] == {"id": "a", "name": "B", "group": "Cash", "cur": "BYN", "excluded": True}, st[0]
        assert st[1] == {"id": "c", "name": "D", "type": 1, "parent": "", "icon": "X", "ord": 4, "tr": {"en": "See"}}, st[1]

        assert errors == [], errors
    print("money manager: ok")


main()
