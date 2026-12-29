"""The user's own charts: the circle, every category shown, putting some together; the same choice in the
ready ones; on the phone and on the computer: python3 tests/charts_test.py"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
STUB = (ROOT / "tests/stub.js").read_text()
N = 24  # categories, more than any old limit and than the palette
tx = []
for y in (2023, 2024, 2025):
    for i in range(N):
        amt = (N - i) * 1000 * (y - 2022)
        tx.append({"id": f"{y}-{i}", "date": f"{y}-03-{i + 1:02d}", "t": len(tx), "type": 1, "acc": "a", "cat": f"c{i}", "amt": amt, "byn": amt, "note": f"n{i}"})
WHOLE = sum(x["byn"] for x in tx) / 100
OLD = {"id": "c:old", "name": "Old", "data": "exp", "measure": "sum", "group": "year", "split": "cat", "type": "stack", "period": "all",
       "accounts": [], "cats": [], "note": "", "min": "", "max": "", "sort": "value", "top": "10"}
DATA = {"v": 2, "rates": {"BYN": 1}, "budgets": {}, "drawerSeen": True, "custom": [OLD], "tx": tx,
        "accounts": [{"id": "a", "name": "Card", "group": "Card", "cur": "BYN"}], "cats": [{"id": f"c{i}", "name": f"cat{i:02d}", "type": 1, "parent": ""} for i in range(N)]}
SEED = f"window.__OLD={json.dumps(json.dumps(DATA))};\n"
near = lambda a, b: abs(a - b) < 0.02

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 390, "height": 860}); errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(SEED + STUB); g.goto((ROOT / "assets/index.html").as_uri()); g.wait_for_timeout(500)
    data = lambda **o: g.evaluate("o => customData({...newChart(), period:'all', ...o})", o)

    # every category by default, by groups and by colors; nothing is lost from the total
    d = data(); assert len(d["labels"]) == N and "Остальное" not in d["labels"] and near(d["total"], WHOLE) and d["count"] == 3 * N
    d = data(group="year", split="cat", type="stack")
    assert d["labels"] == ["2023", "2024", "2025"] and [s["name"] for s in d["series"]] == [f"cat{i:02d}" for i in range(N)], "largest first"
    assert near(sum(sum(s["data"]) for s in d["series"]), WHOLE)
    # a chart saved by an older version shows everything too, without being edited
    d = g.evaluate("customData(db.custom[0])"); assert len(d["series"]) == N and near(d["total"], WHOLE)
    # each part has a color of its own
    colors = g.evaluate(f"[...Array({N * 2})].map((_, i) => colorAt(i))"); assert len(set(colors)) == N * 2 and all(len(c) == 7 for c in colors)

    # the largest five and the rest: joined or left out, and the total says which
    d = data(top="5"); assert len(d["labels"]) == 6 and d["labels"][-1] == "Остальное" and near(sum(d["series"][0]["data"]), WHOLE) and near(d["total"], WHOLE)
    five = sum(x["byn"] for x in tx if int(x["cat"][1:]) < 5) / 100
    assert near(d["series"][0]["data"][-1], WHOLE - five)
    d = data(top="5", rest="hide"); assert len(d["labels"]) == 5 and near(d["total"], five) and d["count"] == 15
    d = data(group="year", split="cat", partTop="5"); assert len(d["series"]) == 6 and d["series"][-1]["name"] == "Остальное" and near(sum(sum(s["data"]) for s in d["series"]), WHOLE)
    d = data(group="year", split="cat", partTop="5", rest="hide"); assert len(d["series"]) == 5 and near(d["total"], five)
    # chosen ones put together, alone and along with a limit
    two = sum(x["byn"] for x in tx if x["cat"] in ("c0", "c3")) / 100
    d = data(merge=["c0", "c3"]); assert len(d["labels"]) == N - 1 and "cat00" not in d["labels"] and near(d["series"][0]["data"][-1], two)
    d = data(merge=["c0", "c3"], top="5"); assert d["labels"] == ["cat01", "cat02", "cat04", "cat05", "cat06", "Остальное"]
    d = data(group="year", split="cat", merge=["c0", "c3"]); assert len(d["series"]) == N - 1 and near(sum(d["series"][-1]["data"]), two)
    # an average of the rest is over its records, not a sum of averages
    d = data(measure="avg", merge=["c0", "c3"]); assert near(d["series"][0]["data"][d["labels"].index("Остальное")], two / 6)
    # dates are never cut or put together, and go in order
    d = data(group="day", top="5"); assert len(d["labels"]) == 3 * N and near(d["total"], WHOLE)
    assert [s["name"] for s in data(group="cat", split="year", type="bar")["series"]] == ["2023", "2024", "2025"]
    assert g.evaluate("[mergeDim({...newChart(),group:'year',split:'cat'}), mergeDim({...newChart(),group:'year'}), mergeDim({...newChart(),data:'both'}), mergeDim({...newChart(),group:'acc',split:'cat',type:'pie'})]") == ["cat", "", "", "acc"]
    # comments are endless: a hundred and the rest
    g.evaluate("db.tx.push(...[...Array(130)].map((_, i) => ({id:'z'+i,date:'2025-05-01',t:1,type:1,acc:'a',cat:'c1',amt:100,byn:100,note:'zz'+i})));index()")
    d = data(group="note"); assert len(d["labels"]) == 101 and d["labels"][-1] == "Остальное" and near(d["total"], WHOLE + 130)
    g.evaluate("db.tx=db.tx.filter(x=>x.id[0]!=='z');index()")

    # the builder: a circle, without a hole
    look = lambda: g.evaluate("(() => { const m = chart.getDatasetMeta(0); return {type: chart.config.type, n: m.data.length, hole: m.data[0].innerRadius ?? null, sets: chart.data.datasets.length, colors: new Set([].concat(chart.data.datasets[0].backgroundColor)).size} })()")
    choose = lambda label, text: (g.locator("main .card > div", has=g.locator("small", has_text=label)).locator(".pick").click(), g.locator("#pop .options button", has_text=text).first.click(), g.wait_for_timeout(100))
    g.evaluate("S.tab='stats';S.open='';draw()"); g.click("text=＋ Создать свой график")
    choose("Период", "Всё время"); choose("Вид", "Круг"); g.wait_for_timeout(700)
    assert look() == {"type": "pie", "n": N, "hole": 0, "sets": 1, "colors": N}, look()
    t = g.inner_text("main"); assert "Разделить цветом по" not in t and "· 8.0%" in t and all(f"cat{i:02d}" in t for i in range(N)), "colors divide no slices"
    choose("Вид", "Кольцо"); g.wait_for_timeout(700); assert look()["type"] == "doughnut" and look()["hole"] > 0
    choose("Вид", "Круг")
    # put together by hand
    g.click("main button:has-text('Объединить: ничего')")
    for n in ("cat00", "cat03"): g.click(f"#sheet .pill:has-text('{n}')")
    g.click("#sheet button.main"); g.wait_for_timeout(600)
    assert look()["n"] == N - 1 and "Объединить: 2" in g.inner_text("main") and "Остальное" in g.inner_text("main")
    choose("Что не вошло", "Не показывать"); assert g.evaluate("chart.data.labels.length") == N - 2
    choose("Что не вошло", "Собрать в"); choose("Сколько показать", "5"); assert g.evaluate("chart.data.labels.length") == 6
    choose("Сколько показать", "Все")
    g.click("main button:has-text('Сохранить график')"); g.wait_for_timeout(300)
    saved = g.evaluate("db.custom[1]"); assert (saved["type"], saved["merge"], saved["top"], saved["rest"]) == ("pie", ["c0", "c3"], "0", "join")
    g.reload(); g.wait_for_timeout(500); g.evaluate("openChart(db.custom[1].id)"); g.wait_for_timeout(600); assert look()["type"] == "pie" and look()["n"] == N - 1
    # another dimension: the choice of categories does not stay for it
    g.evaluate("openBuilder(db.custom[1])"); choose("Разложить по", "Год"); assert g.evaluate("S.draft.merge") == [] and "Объединить" not in g.inner_text("main")
    choose("Вид", "Стопкой"); choose("Разделить цветом по", "Категория"); g.wait_for_timeout(600)
    assert g.evaluate("chart.data.datasets.length") == N and "Сколько показать: категория" in g.inner_text("main")
    assert g.evaluate("chart.chartArea.height") > 200, "a long legend does not squeeze the columns"
    # negative numbers do not break a circle, no data says so
    g.evaluate("Object.assign(S.draft,{type:'pie',group:'cat',split:'',data:'net'});draw()"); g.wait_for_timeout(100); assert g.evaluate("chart.data.datasets[0].data.every(v => v >= 0)")
    g.evaluate("Object.assign(S.draft,{data:'inc'});draw()"); assert "Нет данных" in g.inner_text("main")

    # ready charts: all categories, or the main ones by a button; a ring or a circle
    g.evaluate("S.mode='all';openChart('stack')"); g.wait_for_timeout(500)
    assert g.evaluate("chart.data.datasets.length") == N and near(g.evaluate("chart.data.datasets.reduce((s,d)=>s+d.data.reduce((a,v)=>a+v,0),0)"), WHOLE)
    for i in ("share", "acccat", "wdcat"): g.evaluate(f"openChart('{i}')"); assert g.evaluate("chart.data.datasets.length") == N, i
    g.click("main button:has-text('Показаны все')"); assert g.evaluate("chart.data.datasets.length") == 8 and g.evaluate("chart.data.datasets[7].label") == "Остальное"
    for i in ("stack", "share", "acccat"): g.evaluate(f"openChart('{i}')"); assert g.evaluate("chart.data.datasets.length") == 8, i
    g.click("main button:has-text('Главные и остальное')")
    g.evaluate("openChart('donut')"); assert look()["type"] == "doughnut"; g.click("main button:has-text('Кольцо')"); g.wait_for_timeout(500)
    assert look()["type"] == "pie" and look()["hole"] == 0 and look()["n"] == N
    g.evaluate("for (const c of Object.values(CATALOG).flat()) openChart(c[0])"); assert errors == [], errors
    assert g.evaluate("document.documentElement.scrollWidth <= innerWidth")
    for lang in ("en", "be"):
        q = b.new_page(); q.on("pageerror", lambda e: errors.append(str(e))); q.add_init_script(f"window.__OLD={json.dumps(json.dumps({**DATA, 'lang': lang}))};\n" + STUB)
        q.goto((ROOT / "assets/index.html").as_uri()); q.wait_for_timeout(400); assert q.evaluate("[TYPES.pie, TYPES.donut]") == {"en": ["Pie", "Ring"], "be": ["Круг", "Кольца"]}[lang] or q.evaluate("TYPES.pie !== TYPES.donut"); q.close()

    # the scale: from zero, by the data, logarithmic, own bounds; kept for each chart
    ax = lambda a="y": g.evaluate(f"(() => {{ const s = chart.scales.{a}; return [s.type, s.min, s.max] }})()")
    def scale(name, lo=None, hi=None):
        g.click("main .scale-row button"); g.locator("#sheet .pick").click(); g.locator("#pop .options button", has_text=name).click()
        if lo is not None: g.fill("#sheet input[aria-label='Снизу']", lo)
        if hi is not None: g.fill("#sheet input[aria-label='Сверху']", hi)
        g.click("#sheet button.main"); g.wait_for_timeout(500)
    g.evaluate("S.mode='all';openChart('years')"); g.wait_for_timeout(500); assert ax()[:2] == ["linear", 0]
    g.evaluate("openChart('trend')"); g.wait_for_timeout(500); zero = ax(); assert zero[:2] == ["linear", 0]
    scale("Свои границы", "100", "2 500,5"); assert ax() == ["linear", 100, 2500.5] and "свои границы" in g.inner_text("main .scale-row")
    g.evaluate("openChart('years')"); g.wait_for_timeout(500); assert ax()[1] == 0, "each chart has its own"
    g.evaluate("openChart('trend')"); g.wait_for_timeout(500); assert ax() == ["linear", 100, 2500.5]
    # wrong bounds are refused
    g.click("main .scale-row button")
    for lo, hi, why in (("5", "5", "больше нижней"), ("abc", "", "Введите числа"), ("", "", "хотя бы одну")):
        g.fill("#sheet input[aria-label='Снизу']", lo); g.fill("#sheet input[aria-label='Сверху']", hi); g.click("#sheet button.main"); assert why in g.inner_text("#sheet")
    g.evaluate("closeSheet()"); assert ax() == ["linear", 100, 2500.5]
    scale("Логарифмическая"); assert ax()[0] == "logarithmic" and ax()[1] > 0
    g.reload(); g.wait_for_timeout(500); g.evaluate("S.mode='all';openChart('trend')"); g.wait_for_timeout(500); assert ax()[0] == "logarithmic"
    scale("От нуля"); assert ax() == zero and g.evaluate("'trend' in db.scales") is False
    # sideways bars have their values along x; losses have no logarithm; circles have no scale
    g.evaluate("openChart('bars')"); g.wait_for_timeout(500); scale("Свои границы", "", "500"); assert ax("x")[2] == 500 and ax("y")[0] == "category"
    g.evaluate("openChart('balance')"); g.wait_for_timeout(500); scale("Логарифмическая"); assert ax()[0] == "linear"
    scale("По данным"); lo, hi = g.evaluate("(() => { const d = chart.data.datasets[0].data; return [Math.min(...d), Math.max(...d)] })()"); assert ax()[1] <= lo and ax()[2] >= hi
    g.evaluate("openChart('donut')"); assert g.locator("main .scale-row").count() == 0
    # the user's own chart keeps it with itself
    g.evaluate("openChart('c:old')"); g.wait_for_timeout(500); scale("Свои границы", "1000", ""); assert ax()[1] == 1000 and g.evaluate("db.custom[0].scale") == {"mode": "own", "min": 1000}
    g.reload(); g.wait_for_timeout(500); g.evaluate("openChart('c:old')"); g.wait_for_timeout(500); assert ax()[1] == 1000
    assert errors == [], errors

    # the computer's overview: the same numbers and settings
    page = ROOT / "assets/pc_charts_page.html"
    page.write_text((ROOT / "assets/index.html").read_text().replace('src="js/app.js"', 'src="js/pc.js"').replace("</body>", '<link rel="stylesheet" href="pc/pc.css"></body>'))
    try:
        src = (ROOT / "tests/pc_ui_test.py").read_text(); PC = STUB + src.split('PC = STUB + """')[1].split('"""')[0]
        g = b.new_page(viewport={"width": 1440, "height": 900}); g.on("pageerror", lambda e: errors.append(str(e)))
        g.add_init_script(SEED + PC); g.goto(page.as_uri()); g.wait_for_timeout(900)
        g.evaluate("pcEditor()"); g.wait_for_timeout(300)
        pick = lambda label, text: (g.locator("#sheet .pc-form label, #sheet .pc-form > div", has_text=label).locator("button, select").first.click(), g.locator("button, [role=option]", has_text=text).locator("visible=true").last.click(), g.wait_for_timeout(150))
        w = g.evaluate("""() => { const w = {...pcNewWidget(), period:'all', type:'pie', merge:['c0','c3']}, box = document.createElement('div');
          document.body.append(box); box.style.cssText = 'width:600px;height:400px'; const c = pcPlot(box, w, pcWidgetData(w));
          const r = [c.config.type, c.data.labels.length, c.getDatasetMeta(0).data[0].innerRadius]; c.destroy(); box.remove(); return r }""")
        assert w[0] == "pie" and w[1] == N - 1 and not w[2], w
        assert g.evaluate("(() => { const w = {...pcNewWidget(), period:'all', group:'year', split:'cat', type:'stack'}; return pcWidgetData(w).series.length })()") == N
        assert "Круг" in g.evaluate("Object.values(TYPES)") and g.locator("#sheet .pc-merge").count() == 1
        g.click("#sheet .pc-merge summary"); g.locator("#sheet .pc-merge label").first.click(); assert "Объединить: 1" in g.inner_text("#sheet .pc-merge")
        g.evaluate("closeSheet()")
        flow = g.locator(".pc-widget[data-id=flow]"); flow.locator(".tool[aria-label^='Шкала']").click(); g.locator("#sheet .pick").click(); g.locator("#sheet .opt", has_text="Свои границы").click()
        g.fill("#sheet input[aria-label='Сверху']", "777"); g.click("#sheet button.main"); g.wait_for_timeout(500)
        assert g.evaluate("Chart.getChart(document.querySelector('.pc-widget[data-id=flow] canvas')).scales.y.max") == 777 and g.evaluate("pcs().scales.flow.max") == 777
        assert g.locator(".pc-widget[data-id=where] .tool[aria-label^='Шкала']").count() == 0
        assert errors == [], errors
    finally:
        page.unlink()
    print("charts: ok")
