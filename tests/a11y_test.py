"""Keyboard, screen reader, finger and large text: everything that can be tapped takes the focus and is
44 px each way, messages are read out, the page says its language, and at 130 % nothing falls apart."""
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
# what can be tapped and does not take the focus
FOCUS = """() => { const out = new Set();
 for (const e of document.querySelectorAll('body *')) {
  if (!e.onclick || e.closest('[hidden]') || ['shade','pop','sheet','lock'].includes(e.id)) continue;
  const r = e.getBoundingClientRect(); if (!r.width) continue;
  if (e.tabIndex < 0 && !e.matches('[tabindex]')) out.add(e.tagName+'.'+e.className+' «'+e.textContent.trim().slice(0,20)+'»'); }
 return [...out].slice(0,6); }"""
# what is smaller than a finger
SMALL = """() => { const out = new Map();
 for (const e of document.querySelectorAll('button, [role=button], input, select, textarea, a[href]')) {
  if (e.closest('[hidden]') || e.type==='range' || e.id==='drawer-tab') continue;   // stays narrow: content lies beside it
  const r = (e.tagName==='INPUT' && e.closest('label') || e).getBoundingClientRect(); if (!r.width || !r.height) continue;
  let w=r.width, h=r.height;
  for (const which of ['::before','::after']) { const a = getComputedStyle(e, which);
    if (a.position==='absolute' && a.content!=='none') { w=Math.max(w, parseFloat(a.width)||0); h=Math.max(h, parseFloat(a.height)||0); } }
  if (w < 43.5 || h < 43.5) out.set(e.tagName+'.'+e.className+'#'+e.id, Math.round(w)+'x'+Math.round(h)); }
 return [...out].map(x=>x.join(' ')); }"""
# a control whose middle belongs to another one: a widened target lies over its neighbour
COVERED = """() => { const out = [], C = 'button, [role=button], input, select, textarea, a[href], label';
 for (const e of document.querySelectorAll(C)) {
  const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('[hidden]')) continue;
  const top = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2)?.closest(C);
  if (!top || top === e || top.contains(e) || e.contains(top) || e.closest('label') === top) continue;
  if (top.closest('nav, #sheet, #pop, #shade, #toast, #drawer, #tabs')) continue;
  out.push(e.tagName+'.'+e.className+'#'+e.id+' under '+top.tagName+'.'+top.className+'#'+top.id); }
 return [...new Set(out)].slice(0,6); }"""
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

# the phone's own "larger text": every letter grows, the boxes stay
LARGER = """(k) => { const all = [...document.querySelectorAll('body, body *')];
  for (const e of all) e.style.fontSize = '';
  const sizes = all.map(e => parseFloat(getComputedStyle(e).fontSize));
  all.forEach((e, i) => e.style && (e.style.fontSize = sizes[i] * k + 'px')); }"""


def phone(b, width, lang="ru"):
    g = b.new_page(viewport={"width": width, "height": 800})
    g.add_init_script(STUB.replace("lang() {", "lang() { return '%s';" % lang, 1))
    g.clock.set_fixed_time("2026-12-10T12:00:00")
    g.goto(Path("assets/index.html").resolve().as_uri())
    g.wait_for_timeout(300)
    g.evaluate(SETUP)
    g.evaluate("db.drawerSeen = true; 1")
    return g


with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    g = phone(b, 360)
    g.on("pageerror", lambda e: errors.append(str(e)))
    nofocus, small, covered = {}, {}, {}

    def look(js):
        for x in g.evaluate(FOCUS):
            nofocus.setdefault(x, js)
        for x in g.evaluate(COVERED):
            covered.setdefault(x, js)
        for x in g.evaluate(SMALL):
            what, size = x.rsplit(" ", 1)
            small.setdefault(what, (size, js))

    extra=["S.tab='chat'","S.tab='marks'","S.tab='stats';S.open='donut'","S.tab='stats';S.open='heat'","S.tab='settings';S.edited='general'","S.tab='settings';S.edited='cats'","S.tab='settings';S.edited='accs'","S.tab='settings';S.edited='home'","S.tab='settings';S.edited='backup'","S.tab='settings';S.edited='navbar'"]
    for js in SCREENS + extra:
        g.evaluate(js + ";draw();1")
        g.wait_for_timeout(60)
        look(js)
    opens=["S.tab='add';S.edit=null;S.form={type:1};draw();document.querySelector('.pick.date').click()","S.tab='home';draw();document.querySelector('.month-pick').click()",
      "S.tab='records';S.sub='days';draw();document.getElementById('plabel').click()","S.tab='records';draw();openEntry(db.tx[0])","S.tab='accounts';draw();document.querySelector('.row.item.tap').click()",
      "S.tab='payments';S.payView='rules';draw();document.querySelector('main button.main, main button.sec').click()","S.tab='accounts';draw();[...document.querySelectorAll('main button')].at(-1).click()"]
    for js in opens:
        g.evaluate("closePop();closeSheet();1")
        g.evaluate(js + ";1")
        g.wait_for_timeout(80)
        look(js)
    assert not nofocus, nofocus
    assert not small, small
    assert not covered, covered

    # a row of a list is opened from the keyboard; the message after it is told to a screen reader
    g.evaluate("closePop();closeSheet();S.tab='records';S.sub='days';draw();1")
    row = g.locator("main .row.tap").first
    assert row.get_attribute("role") == "button" and row.get_attribute("tabindex") == "0"
    row.focus()
    g.keyboard.press("Enter")
    g.wait_for_timeout(100)
    assert g.evaluate("S.tab") == "add"
    g.evaluate("toast('ok'); notify('Проверка'); 1")
    assert g.locator("#toast").get_attribute("role") == "status"
    assert g.locator("#popbox").get_attribute("role") == "alertdialog"
    g.close()

    for lang in ("ru", "en", "be"):
        g = phone(b, 360, lang)
        assert g.evaluate("document.documentElement.lang") == lang
        g.close()
    # the fingers may enlarge the page
    assert "user-scalable" not in Path("assets/index.html").read_text()
    java = Path("src/by/finance/app/MainActivity.java").read_text()
    assert "setBuiltInZoomControls(true)" in java and "getConfiguration().fontScale" in java

    bad = {}
    for width in (360, 412):
        g = phone(b, width)
        g.on("pageerror", lambda e: errors.append(str(e)))
        for js in SCREENS:
            g.evaluate(js + ";draw();1")
            g.wait_for_timeout(60)
            g.evaluate(LARGER, 1.3)
            g.wait_for_timeout(60)
            found = g.evaluate(BROKEN)
            if found:
                bad[width, js] = found
        g.close()
    assert not bad, "\n" + "\n".join(f"{k}: {v}" for k, v in bad.items())
    assert not errors, errors
    b.close()

print("focus, 44 px, messages, language and 130 % text: ok")
