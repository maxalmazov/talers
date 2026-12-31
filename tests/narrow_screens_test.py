"""Lists and narrow screens: huge sums stay apart on narrow phones in three languages, a saved
record leaves the list where it was, and the computer's panel does not cover the sums."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

import webtest  # noqa: F401  builds the bundles and lets evaluate see the app's names

os.chdir(Path(__file__).parent.parent)
STUB = Path("tests/stub.js").read_text()
BIG = 1234567890123  # 12 345 678 901.23

SETUP = """(B) => {
  db.accounts = [{id:'a',name:'Зарплатная карта банка',group:'Card',cur:'BYN'},
    {id:'b',name:'Наличные',group:'Cash',cur:'BYN'}, {id:'u',name:'Dollars',group:'Card',cur:'USD'}];
  db.rates = {BYN:1, USD:3};
  db.cats = [{id:'c',name:'Продукты и хозяйство',type:1,parent:''}, {id:'s',name:'Зарплата',type:0,parent:''}];
  const r = (id, day, type, acc, amt, byn = amt) =>
    ({id, date:'2026-12-0' + day, t:+id, type, acc, cat: type ? 'c' : 's', amt, byn, note:''});
  db.tx = [r('1',1,0,'a',B), r('2',2,1,'b',B), r('3',3,1,'a',B), r('4',3,0,'u',B,B*3)];
  db.budgets = {c:B};
  index(); save(); }"""
SCREENS = {
    "home": "S.tab='home'",
    "days": "S.tab='records';S.sub='days'",
    "calendar": "S.tab='records';S.sub='cal'",
    "months": "S.tab='records';S.sub='months'",
    "stats": "S.tab='stats';S.open=''",
    "accounts": "S.tab='accounts'",
    "forecast": "S.tab='payments';S.payView='forecast'",
}
# texts past the window or their card, and texts lying over each other
BROKEN = """() => { const W = innerWidth, out = [], texts = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement;
    if (!n.textContent.trim() || e.closest('[hidden], #toast, nav, #tabs, canvas, script, style')) continue;
    if (getComputedStyle(e).visibility === 'hidden') continue;
    let skip = false;
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) skip = true;
      if (s.textOverflow === 'ellipsis' || s.display === 'none') skip = true;
    }
    if (skip) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    for (const q of range.getClientRects()) if (q.width > 1) texts.push({e, q, t: n.textContent.trim()});
  }
  for (const a of texts) {
    if (a.q.right > W + 1 || a.q.left < -1) out.push('edge: ' + a.t);
    const card = a.e.closest('.card, td');
    if (card && a.q.right > card.getBoundingClientRect().right + 1) out.push('out of its card: ' + a.t);
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.e === b.e) continue;
      const x = Math.min(a.q.right, b.q.right) - Math.max(a.q.left, b.q.left);
      const y = Math.min(a.q.bottom, b.q.bottom) - Math.max(a.q.top, b.q.top);
      if (x > 1.5 && y > 4) out.push('overlap: ' + a.t + ' | ' + b.t);
    }
  if (document.documentElement.scrollWidth > W) out.push('page is wider: ' + document.documentElement.scrollWidth);
  return [...new Set(out)].slice(0, 8); }"""

PC = """
window.PC = true;
(() => {
  const s = window.Store, later = f => (...a) => new Promise(r => setTimeout(() => r(f(...a)), 5));
  s.dbSend = later(d => s.dbWrite(d)); s.dbRevLater = later(() => s.dbRev()); s.dbSinceLater = later(r => s.dbSince(r));
  s.photoLater = later(n => s.photo(n)); s.login = later(() => true);
  for (const k of ['pcStart', 'pcStatus', 'pcStop', 'lockStatus', 'remindersSet', 'driveStatus']) delete s[k];
})();
"""
# what of the page lies under the panel, and sums cut off in the records table
COVERED = """() => { const left = document.getElementById('pc-panel').getBoundingClientRect().left, out = [];
  for (const e of document.querySelectorAll('header *, main td, main th, main .card')) {
    const q = e.getBoundingClientRect();
    let right = q.right;  // what a scrolling box hides covers nothing
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement)
      if (getComputedStyle(p).overflowX !== 'visible') right = Math.min(right, p.getBoundingClientRect().right);
    if (q.width && q.height && !e.closest('#pc-panel') && right > left + 1) out.push(e.tagName + '.' + e.className);
  }
  for (const td of document.querySelectorAll('.records-table td.r'))
    if (td.scrollWidth > td.clientWidth + 1) out.push('cut sum: ' + td.textContent);
  return [...new Set(out)].slice(0, 6); }"""


def phone(browser, width, lang="ru"):
    g = browser.new_page(viewport={"width": width, "height": 800})
    g.add_init_script(STUB.replace("lang() {", "lang() { return '%s';" % lang, 1))
    g.clock.set_fixed_time("2026-12-10T12:00:00")
    g.goto(Path("assets/index.html").resolve().as_uri())
    g.wait_for_timeout(300)
    return g


with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    bad = {}
    for lang in ("ru", "en", "be"):
        for w in (360, 390, 412):
            g = phone(b, w, lang)
            g.on("pageerror", lambda e: errors.append(str(e)))
            g.evaluate(SETUP, BIG)
            for name, js in SCREENS.items():
                g.evaluate(js + ";db.drawerSeen=true;draw();1")
                g.wait_for_timeout(200)
                found = g.evaluate(BROKEN)
                if found:
                    bad[lang, w, name] = found
            g.close()
    assert not bad, "\n" + "\n".join(f"{k}: {v}" for k, v in bad.items())

    # a record opened far down the list and saved: the list stays where it was
    g = phone(b, 390)
    g.evaluate(SETUP, BIG)
    g.evaluate("""(() => { for (let i = 0; i < 60; i++)
        db.tx.push({id:'n' + i, date:'2026-12-05', t:100 + i, type:1, acc:'a', cat:'c', amt:100, byn:100, note:'n' + i});
      index(); save(); S.tab = 'records'; S.sub = 'days'; draw(); })()""")
    g.wait_for_timeout(200)
    g.evaluate("window.scrollTo(0, 1200); 1")
    y = g.evaluate("scrollY")
    assert y > 800, y
    g.evaluate("openEntry(db.tx.find(x => x.id === 'n20')); 1")
    g.wait_for_timeout(200)
    assert g.evaluate("S.tab") == "add" and g.evaluate("scrollY") == 0
    g.get_by_role("button", name="Сохранить", exact=True).click()
    g.wait_for_timeout(300)
    assert g.evaluate("S.tab") == "records"
    assert abs(g.evaluate("scrollY") - y) < 5, (g.evaluate("scrollY"), y)
    # another section opened afterwards still starts at the top
    g.evaluate("S.tab = 'accounts'; draw(); 1")
    assert g.evaluate("scrollY") == 0
    g.close()

    # the computer: the panel with a record or the form stays clear of the sums
    html = Path("assets/index.html").read_text().replace('src="js/app.js"', 'src="js/pc.js"') \
        .replace("</body>", '<link rel="stylesheet" href="pc/pc.css"></body>')
    page = Path("assets/narrow_test_page.html")
    page.write_text(html)
    try:
        for w in (1280, 1440):
            g = b.new_page(viewport={"width": w, "height": 800})
            g.on("pageerror", lambda e: errors.append(str(e)))
            g.add_init_script(STUB + PC)
            g.clock.set_fixed_time("2026-12-10T12:00:00")
            g.goto(page.resolve().as_uri())
            g.wait_for_timeout(700)
            g.evaluate("closePop(); 1")
            g.evaluate(SETUP, BIG)
            g.evaluate("pcGo('records'); setPcPeriod('all'); draw(); 1")
            g.wait_for_timeout(300)
            g.locator(".pc-records tbody tr").first.click()
            g.wait_for_timeout(300)
            assert g.evaluate(COVERED) == [], (w, "record", g.evaluate(COVERED))
            g.evaluate("closePanel(); entryPanel(null); 1")
            g.wait_for_timeout(300)
            assert g.evaluate(COVERED) == [], (w, "form", g.evaluate(COVERED))
            g.evaluate("closePanel(); pcGo('accounts'); 1")
            g.wait_for_timeout(200)
            g.locator(".pc-table tr.go").first.click()
            g.wait_for_timeout(300)
            assert g.evaluate(COVERED) == [], (w, "account", g.evaluate(COVERED))
            g.close()
    finally:
        page.unlink()
    assert not errors, errors
    b.close()

print("Narrow screens OK: three widths in three languages, the list keeps its place, the panel covers nothing")
