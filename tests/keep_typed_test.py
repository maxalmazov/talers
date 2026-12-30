"""No way of closing a window or leaving the record form throws away what was typed without asking,
and the lock hides an open window instead of closing it. Run: python3 tests/keep_typed_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
ASK = "Закрыть без сохранения?"

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script(STUB)
    g.goto(URL); g.wait_for_timeout(400)
    shade, pop = g.locator("#shade"), g.locator("#pop")
    name = g.locator("#sheet").get_by_placeholder("Имя")
    asked = lambda: pop.is_visible() and ASK in pop.inner_text()
    stay = lambda: pop.locator("button", has_text="Отмена").click()
    back = lambda: g.evaluate("goBack()")
    backdrop = lambda: shade.click(position={"x": 5, "y": 5})

    # nothing typed: closes at once
    for close in (back, backdrop):
        g.evaluate("oweForm(); 1"); close()
        assert shade.is_hidden() and pop.is_hidden()

    g.evaluate("oweForm(); 1")
    name.fill("Alex")
    for close in (back, backdrop):
        close()
        assert asked() and shade.is_visible(), "asks before closing"
        stay()
        assert name.input_value() == "Alex"
    # a swipe down
    g.evaluate("""(() => { const box = document.querySelector('#sheet h2');
      const t = (type, y) => { const p = new Touch({identifier:1, target:box, clientX:100, clientY:y});
        box.dispatchEvent(new TouchEvent(type, {bubbles:true, cancelable:true,
          touches: type === 'touchend' ? [] : [p], changedTouches:[p]})); };
      t('touchstart', 100); t('touchmove', 130); t('touchmove', 500); t('touchend', 500); })()""")
    g.wait_for_timeout(400)
    assert asked() and shade.is_visible(), "a swipe asks"
    # "back" closes the question only
    back()
    assert pop.is_hidden() and shade.is_visible() and name.input_value() == "Alex"
    # typed and taken back again: nothing to lose
    name.fill("")
    back()
    assert shade.is_hidden()

    # a choice made with a picker counts too
    g.evaluate("oweForm(); 1")
    g.locator("#sheet .field", has_text="Напомнить").locator("button").click()
    pop.locator(".options button").last.click()
    back()
    assert asked()
    pop.locator("button.main").click()
    assert shade.is_hidden()

    # the lock hides the window and keeps it
    g.evaluate("oweForm(); 1"); name.fill("Alex")
    g.evaluate("Store.lockStatus = () => JSON.stringify({pin: true}); showLock(false); 1")
    assert g.locator("#lock").is_visible()
    assert name.is_hidden() and g.evaluate("document.getElementById('shade').inert")
    g.evaluate("Store.lockUnlock = () => 'ok'; 1")
    for k in "1234":
        g.locator("#lock .pinpad button", has_text=k).click()
    g.wait_for_timeout(300)
    assert shade.is_visible() and name.input_value() == "Alex", "the window is still there"
    g.evaluate("closeSheet(); 1")

    # the record form: "back" on the screen and of the phone
    g.get_by_label("Новая запись").click(); g.wait_for_timeout(150)
    back()
    assert pop.is_hidden() and g.evaluate("S.tab") == "home"
    g.get_by_label("Новая запись").click(); g.wait_for_timeout(150)
    g.evaluate("S.form.amt = '12'; draw(); 1")
    for close in (back, lambda: g.locator("#back").click()):
        close()
        assert asked() and g.evaluate("[S.tab, S.form.amt]") == ["add", "12"]
        stay()
    back()
    assert asked()
    stay()
    g.evaluate("goNav('records'); 1")
    assert asked() and g.evaluate("S.tab") == "add", "the side menu asks too"
    pop.locator("button.main").click()
    assert g.evaluate("S.tab") == "records"
    assert errors == [], errors
    g.close()
    b.close()
print("typed data is kept: ok")
