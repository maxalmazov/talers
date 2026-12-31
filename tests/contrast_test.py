"""Secondary text, income and expense colours read at 4.5:1 or better on every background, in every
style, light and dark: the colours themselves, and every such text as it is drawn."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

import webtest  # noqa: F401  builds the bundles and lets evaluate see the app's names

os.chdir(Path(__file__).parent.parent)
STUB = Path("tests/stub.js").read_text()

SETUP = """(() => {
  db.accounts = [{id:'a', name:'Карта', group:'Card', cur:'BYN'}, {id:'b', name:'Наличные', group:'Cash', cur:'BYN'}];
  db.cats = [{id:'c', name:'Дом', type:1, parent:''}, {id:'s', name:'Зарплата', type:0, parent:''}];
  const r = (id, day, type, acc, amt) => ({id, date:'2026-12-0' + day, t:+id, type, acc, cat: type ? 'c' : 's', amt, byn:amt, note:'заметка'});
  db.tx = [r('1',1,0,'a',500000), r('2',2,1,'b',70000), r('3',10,1,'a',1200), r('4',10,0,'a',900)];
  db.budgets = {c: 1000};
  index();
  addRule({name:'Аренда', type:1, amount:5000, acc:'a', cat:'c', remind:[1], repeat:{unit:'month', every:1, start:'2026-12-05'}});
  save(); })()"""
SCREENS = [
    "S.tab='home'", "S.tab='records';S.sub='days'", "S.tab='records';S.sub='cal'", "S.tab='records';S.sub='months'",
    "S.tab='records';S.sub='sum'", "S.tab='records';S.sub='search'", "S.tab='stats';S.open=''", "S.tab='stats';S.open='donut'", "S.tab='stats';S.open='balance'",
    "S.tab='accounts'",
    "S.tab='payments';S.payView='month'", "S.tab='payments';S.payView='agenda'", "S.tab='payments';S.payView='forecast'",
    "S.tab='goals'", "S.tab='loans'", "S.tab='settings';S.edited=''", "S.tab='settings';S.edited='design'",
    "S.tab='add';S.edit=null;S.form={type:1}",
]
# the colours as the browser paints them, and what lies under a text
AUDIT = r"""([themeOnly]) => {
  const canvas = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
  const rgba = c => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = '#000'; canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1);
    const d = canvas.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, under) => under.slice(0, 3).map((v, i) => top[i] * top[3] + v * (1 - top[3])).concat(1);
  const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const root = getComputedStyle(document.body), v = n => rgba(root.getPropertyValue('--' + n).trim());
  const out = [];
  // the page's colour, the stops of its gradient, the cards and fields, the calendar's chips
  const page = v('bg'), stops = (root.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(c => over(rgba(c), page));
  if (themeOnly) {
    const backs = {card: over(v('card'), page), soft: over(v('soft'), page), tint: over(v('tint'), page)};
    stops.forEach((c, i) => (backs['gradient ' + i] = c));
    /* the teal desktop of Windows 95 cannot carry dark text of any kind: none is put on it */
    if (!(document.body.dataset.style === 'win95' && !document.body.classList.contains('dark'))) backs.bg = page;
    for (const [fg, chip] of [['mute', null], ['in', [46, 180, 125, 0.16]], ['out', [230, 95, 90, 0.15]]])
      for (const [name, bg] of Object.entries(backs)) {
        const under = chip ? over(chip, bg) : bg, r = ratio(v(fg), under);
        if (r < 4.5) out.push('--' + fg + ' on ' + (chip ? 'the chip over ' : '') + name + ' ' + r.toFixed(2));
      }
    return out;
  }
  const watched = ['mute', 'in', 'out'].map(n => v(n).join());
  for (const e of document.querySelectorAll('body *')) {
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const box = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!box.width || !box.height || s.visibility === 'hidden' || e.closest('[hidden], button:disabled')) continue;
    const fg = rgba(s.color);
    if (!watched.includes(fg.join())) continue;
    const layers = [];
    let under = [page];
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p), c = rgba(s.backgroundColor);
      if (c[3]) layers.push(c);
      if (c[3] === 1) break;
      // a bar painted with a gradient only: the text has to read on each of its stops
      const g = p !== document.body && s.backgroundImage.match(/rgba?\([^)]*\)/g);
      if (g && g.every(x => rgba(x)[3] === 1)) { under = g.map(rgba); break; }
    }
    let r = 99, bg = page;
    for (const base of under) {
      let painted = base;
      for (const c of [...layers].reverse()) painted = over(c, painted);
      if (ratio(fg, painted) < r) { r = ratio(fg, painted); bg = painted; }
    }
    if (r < 4.5) out.push((e.className || e.tagName) + ' «' + e.textContent.trim().slice(0, 20) + '» ' + r.toFixed(2)
      + ' on rgb(' + bg.slice(0, 3).map(Math.round) + ')');
  }
  return out;
}"""
PC = """
window.PC = true;
(() => {
  const s = window.Store, later = f => (...a) => new Promise(r => setTimeout(() => r(f(...a)), 5));
  s.dbSend = later(d => s.dbWrite(d)); s.dbRevLater = later(() => s.dbRev()); s.dbSinceLater = later(r => s.dbSince(r));
  s.photoLater = later(n => s.photo(n)); s.login = later(() => true);
  for (const k of ['pcStart', 'pcStatus', 'pcStop', 'lockStatus', 'remindersSet', 'driveStatus']) delete s[k];
})();
"""


def audit(g, screens, computer):
    bad = {}
    styles = g.evaluate("Object.keys(STYLES)")
    for style in styles:
        for dark in (False, True):
            g.evaluate(f"db.style={style!r}; const d = STYLES[db.style][2]; db.ui = d ? {{...d}} : undefined; db.dark={str(dark).lower()};"
                       "db.black=false; applyTheme(); 1")
            name = style + (" dark" if dark else " light")
            found = set(g.evaluate(AUDIT, [True]))
            for js in screens:
                g.evaluate(js + ";draw();1")
                if computer:
                    g.wait_for_timeout(20)
                found |= set(g.evaluate(AUDIT, [False]))
            if found:
                bad[name] = sorted(found)[:6]
    # an accent of the user's own colours the tint too
    for accent in g.evaluate("ACCENTS"):
        for dark in (False, True):
            g.evaluate(f"db.style='classic'; db.ui={{accent:{accent!r}}}; db.dark={str(dark).lower()}; applyTheme(); 1")
            found = g.evaluate(AUDIT, [True])
            if found:
                bad[f"accent {accent} dark={dark}"] = found[:6]
    return bad


with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    bad = {}
    g = b.new_page(viewport={"width": 390, "height": 800})
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.clock.set_fixed_time("2026-12-10T12:00:00")
    g.goto(Path("assets/index.html").resolve().as_uri())
    g.wait_for_timeout(300)
    g.add_style_tag(content="*{transition:none!important;animation:none!important}")
    g.evaluate(SETUP)
    g.evaluate("db.drawerSeen = true; 1")
    bad.update({"phone, " + k: v for k, v in audit(g, SCREENS, False).items()})
    g.close()

    html = Path("assets/index.html").read_text().replace('src="js/app.js"', 'src="js/pc.js"') \
        .replace("</body>", '<link rel="stylesheet" href="pc/pc.css"></body>')
    page = Path("assets/contrast_test_page.html")
    page.write_text(html)
    try:
        g = b.new_page(viewport={"width": 1440, "height": 900})
        g.on("pageerror", lambda e: errors.append(str(e)))
        g.add_init_script(STUB + PC)
        g.clock.set_fixed_time("2026-12-10T12:00:00")
        g.goto(page.resolve().as_uri())
        g.wait_for_timeout(700)
        g.add_style_tag(content="*{transition:none!important;animation:none!important}")
        g.evaluate("closePop(); 1")
        g.evaluate(SETUP)
        screens = [f"pcGo({s!r})" for s in ("board", "records", "cal", "payments", "accounts", "stats", "budget", "goals", "loans", "settings")]
        screens += ["pcGo('stats');S.open='balance';draw()"]
        bad.update({"computer, " + k: v for k, v in audit(g, screens, True).items()})
    finally:
        page.unlink()
    assert not errors, errors
    b.close()

assert not bad, "\n" + "\n".join(f"{k}: {v}" for k, v in bad.items())
print("contrast of secondary text, income and expense: every style, light and dark: ok")
