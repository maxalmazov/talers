"""Side menu, reordering by drag, the payments button in Accounts: python3 tests/nav_test.py

Touches are dispatched as real TouchEvents (a touch-enabled page), the mouse through Playwright.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

DATA = {
    "v": 2, "rates": {"BYN": 1}, "budgets": {},
    "accounts": [{"id": "card", "name": "Card", "group": "Card", "cur": "BYN"}],
    "cats": [{"id": "a", "name": "food", "type": 1, "parent": ""}, {"id": "b", "name": "car", "type": 1, "parent": ""},
             {"id": "c", "name": "home", "type": 1, "parent": ""}, {"id": "b1", "name": "fuel", "type": 1, "parent": "b"},
             {"id": "b2", "name": "repair", "type": 1, "parent": "b"}],
    "tx": [],
}

TOUCH = """
window.__touch = (type, sel, x, y) => {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
  el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t],
    targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true, composed: true }));
};
"""


def mid(g, loc):
    b = loc.bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


def touch_drag(g, loc, dy, hold=400):
    """Press and hold a row with a finger, move it by dy, let go."""
    x, y = mid(g, loc)
    h = loc.element_handle()
    g.evaluate("([e, x, y]) => __touch('touchstart', e, x, y)", [h, x, y])
    g.wait_for_timeout(hold)
    for k in range(1, 9):
        g.evaluate("([e, x, y]) => __touch('touchmove', e, x, y)", [h, x, y + dy * k / 8])
        g.wait_for_timeout(15)
    g.evaluate("([e, x, y]) => __touch('touchend', e, x, y)", [h, x, y + dy])
    g.wait_for_timeout(150)


def mouse_drag(g, loc, dy, hold=400):
    x, y = mid(g, loc)
    g.mouse.move(x, y); g.mouse.down(); g.wait_for_timeout(hold)
    g.mouse.move(x, y + dy, steps=8); g.mouse.up(); g.wait_for_timeout(150)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 860}, has_touch=True, is_mobile=True)
    g = ctx.new_page()
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(f"window.__OLD={json.dumps(json.dumps(DATA))};\n" + STUB + TOUCH)
    g.goto(URL); g.wait_for_timeout(500)

    # ---- Accounts has a way to the payments
    g.evaluate("goNav('accounts')")
    g.click(".plan-links button:has-text('Платежи')")
    assert g.evaluate("S.tab") == "payments", g.evaluate("S.tab")

    # ---- the tab on the edge: a bubble until the menu was opened once, a tap opens it
    g.evaluate("goNav('home')")
    assert g.is_visible("#drawer-tab.hint .drawer-bubble"), "first time: the bubble says what it is"
    g.click("#drawer-tab"); g.wait_for_timeout(300)
    assert g.evaluate("drawerOpen()") and g.evaluate("db.drawerSeen") is True
    assert not g.is_visible("#drawer-tab .drawer-bubble") and g.is_visible("#drawer-tab"), "then only the strip"
    g.evaluate("closeDrawer()"); g.wait_for_timeout(300)

    # ---- the side menu: from the edge, following the finger
    g.evaluate("__touch('touchstart', 'main', 6, 400)")
    g.evaluate("__touch('touchmove', 'main', 60, 402)")
    shift = g.evaluate("getComputedStyle(document.getElementById('drawer')).transform")
    assert shift != "none" and g.evaluate("drawerOpen()") is False, shift  # half way, still following
    g.evaluate("__touch('touchmove', 'main', 240, 404)"); g.evaluate("__touch('touchend', 'main', 240, 404)")
    g.wait_for_timeout(300)
    assert g.evaluate("drawerOpen()"), "a long swipe opens it"
    names = g.locator("#drawer .drawer-item").all_inner_texts()
    assert len(names) == g.evaluate("Object.keys(NAV).length") and any("Платежи" in n for n in names), names
    assert g.evaluate("S.tab") == "home", "the swipe did not change the screen under it"
    # a section opens and the menu closes
    g.click("#drawer .drawer-item:has-text('Кредиты')"); g.wait_for_timeout(300)
    assert g.evaluate("[S.tab, drawerOpen()]") == ["loans", False]
    # a short swipe from the edge snaps back
    g.evaluate("__touch('touchstart', 'main', 6, 400)"); g.evaluate("__touch('touchmove', 'main', 40, 401)")
    g.evaluate("__touch('touchend', 'main', 40, 401)"); g.wait_for_timeout(300)
    assert g.evaluate("drawerOpen()") is False
    # a swipe that starts away from the edge is not the menu's
    g.evaluate("__touch('touchstart', 'main', 120, 400)"); g.evaluate("__touch('touchmove', 'main', 330, 402)")
    g.evaluate("__touch('touchend', 'main', 330, 402)"); g.wait_for_timeout(300)
    assert g.evaluate("drawerOpen()") is False
    # pins put sections on the bottom menu, at most four; back closes the menu
    g.evaluate("openDrawer()")
    g.click("#drawer .drawer-item:has-text('Платежи') .drawer-pin"); g.wait_for_timeout(100)
    assert g.evaluate("navItems()") == ["home", "records", "stats", "accounts"], "full: not added"
    g.click("#drawer .drawer-item:has-text('Графики') .drawer-pin")
    g.click("#drawer .drawer-item:has-text('Платежи') .drawer-pin")
    assert g.evaluate("navItems()") == ["home", "records", "accounts", "payments"], g.evaluate("navItems()")
    assert g.locator("#tabs [data-nav=payments]").count() == 1 and g.evaluate("drawerOpen()"), "pinning keeps the menu open"
    assert g.evaluate("goBack()") is True and g.evaluate("drawerOpen()") is False
    # nothing opens over a sheet
    g.evaluate("sheet('x')")
    g.evaluate("__touch('touchstart', 'main', 6, 400)"); g.evaluate("__touch('touchmove', 'main', 250, 402)")
    g.evaluate("__touch('touchend', 'main', 250, 402)"); g.wait_for_timeout(300)
    assert g.evaluate("drawerOpen()") is False
    g.evaluate("closeSheet()")

    # ---- the tab can be turned off in the bottom menu settings
    g.evaluate("S.tab='settings';S.edited='navbar';draw()")
    g.locator("main .row", has_text="Ярлычок бокового меню").locator(".switch").click()
    assert g.evaluate("db.drawerTab") is False and not g.is_visible("#drawer-tab")
    g.locator("main .row", has_text="Ярлычок бокового меню").locator(".switch").click()
    assert g.is_visible("#drawer-tab")

    # ---- dragging: the bottom menu by finger
    g.evaluate("S.tab='settings';S.edited='navbar';draw()")
    rows = g.locator("main .card .row.item.sortable")
    assert rows.count() == 4, rows.count()
    step = rows.nth(1).bounding_box()["y"] - rows.nth(0).bounding_box()["y"]
    touch_drag(g, rows.nth(1), step * 2.1)
    assert g.evaluate("navItems()") == ["home", "accounts", "payments", "records"], g.evaluate("navItems()")
    # a quick move is a scroll, not a drag
    touch_drag(g, g.locator("main .card .row.item.sortable").nth(3), -step * 2, hold=60)
    assert g.evaluate("navItems()") == ["home", "accounts", "payments", "records"]
    # the arrows still work
    g.locator("main .row.item.sortable").nth(3).locator("button.up").click()
    assert g.evaluate("navItems()") == ["home", "accounts", "records", "payments"]

    # ---- the blocks of a screen, with the mouse
    g.evaluate("S.edited='home';draw()")
    before = g.evaluate("layout('home').map(b=>b.id)")
    rows = g.locator("main .row.item.sortable")
    step = rows.nth(1).bounding_box()["y"] - rows.nth(0).bounding_box()["y"]
    mouse_drag(g, rows.nth(0).locator(".grow"), step * 2.2)
    after = g.evaluate("layout('home').map(b=>b.id)")
    assert after == before[1:3] + before[:1] + before[3:], (before, after)
    assert g.evaluate("S.edited") == "home" and not g.locator("#shade:not([hidden])").count(), "the drop did not tap"

    # ---- favourite charts
    g.evaluate("db.favs=['donut','bars','tree'];save();S.edited='favs';draw()")
    rows = g.locator("main .row.sortable")
    step = rows.nth(1).bounding_box()["y"] - rows.nth(0).bounding_box()["y"]
    touch_drag(g, rows.nth(2).locator(".grow"), -step * 2.2)
    assert g.evaluate("db.favs") == ["tree", "donut", "bars"], g.evaluate("db.favs")

    # ---- categories: only among their own siblings
    g.evaluate("S.edited='cats';S.catType=1;S.arrange=true;S.openCats=new Set(['b']);draw()")
    order = lambda parent: g.evaluate(f"manualOrdered(db.cats.filter(c=>c.type===1&&!c.gone&&(c.parent||'')==='{parent}')).map(c=>c.id)")
    assert order("") == ["a", "b", "c"] and order("b") == ["b1", "b2"]
    kid = g.locator("main .arranging .row.item", has_text=g.evaluate("catName(C.b2)"))
    step = kid.bounding_box()["height"]
    touch_drag(g, kid.locator(".grow"), -step * 1.2)
    assert order("b") == ["b2", "b1"] and order("") == ["a", "b", "c"], (order("b"), order(""))
    top = g.locator("main .arranging .row.item", has_text=g.evaluate("catName(C.a)"))
    last = g.locator("main .arranging .row.item", has_text=g.evaluate("catName(C.c)"))
    touch_drag(g, top.locator(".grow"), last.bounding_box()["y"] - top.bounding_box()["y"] + 4)
    assert order("") == ["b", "c", "a"] and order("b") == ["b2", "b1"], order("")
    g.reload(); g.wait_for_timeout(500)
    assert order("") == ["b", "c", "a"] and g.evaluate("navItems()") == ["home", "accounts", "records", "payments"]
    assert errors == [], errors
    g.close()
    print("navigation and dragging: ok")
