"""One reading of a typed number for every field of the phone and the computer: extra places and
"1e9" are refused, never rounded; the keypad refuses a result that is too large; an unexpected answer
of a rates site says so and changes no rate. Run: python3 tests/numbers_test.py"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
# typed text -> a sum in kopecks, None when it is not one
SUMS = [["12,50", 1250], ["12.5", 1250], ["1 234,56", 123456], ["1 000", 100000], ["0", 0],
        ["1,234", None], ["1e9", None], ["1E2", None], ["-5", None], ["+5", None], ["0x10", None], ["Infinity", None],
        ["12,", None], ["1.234,5", None], ["", None], ["abc", None], ["99999999999", None]]
# every reader of a sum on the phone and the computer: what each gives for what is not one
READERS = {"readAmount": "v => Number.isNaN(v) ? null : v", "parseAmount": "v => Number.isNaN(v) ? null : v",
           "typedAmount": "v => v || (null)"}
# and on the computer: the filter's limits and the record form (which also counts "12.5*2")
PC_READERS = {"readAmount": "v => Number.isNaN(v) ? null : v", "pcCents": "v => v", "sumTyped": "v => v ? v.cents : null"}
PC = """window.PC = true; (() => { const s = window.Store, later = f => (...a) => new Promise(r => setTimeout(() => r(f(...a)), 5));
  s.dbSend = later(d => s.dbWrite(d)); s.dbRevLater = later(() => s.dbRev()); s.dbSinceLater = later(r => s.dbSince(r));
  for (const k of ['pcStart', 'pcStatus', 'pcStop', 'lockStatus', 'remindersSet', 'driveStatus']) delete s[k]; })();"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.add_init_script((ROOT / "tests/stub.js").read_text())
    g.goto((ROOT / "assets/index.html").as_uri()); g.wait_for_timeout(400)
    for name, out in READERS.items():
        for text, want in SUMS:
            if name == "typedAmount" and want == 0:
                want = None
            got = g.evaluate(f"(t) => ({out})({name}(t))", text)
            assert got == want, (name, text, got, want)
    # quantities and prices take any fraction, rates eight places, neither an exponent
    for js, want in [("typedNumber('0,000125')", 0.000125), ("typedRate('3,12345678')", 3.12345678)]:
        assert g.evaluate(js) == want, js
    assert g.evaluate("[typedNumber('1e3'), typedRate('1e3'), typedRate('3,123456789')].map(v => v || 0)") == [0, 0, 0]
    assert g.evaluate("[readNumber('12', 0), readNumber('1e2', 0), readNumber('2,5', 0)].map(v => Number.isNaN(v) ? null : v)") == [12, None, None]

    # the keypad: a product past what a field takes
    g.evaluate("window.__got = null; calcSheet('x', '', 2, v => window.__got = v); 1")
    for k in ["9"] * 6 + ["×"] + ["9"] * 6:
        g.locator("#sheet .calc button", has_text=k).first.click()
    g.locator("#sheet .calc button").last.click()
    assert g.evaluate("window.__got") is None and "Слишком большая сумма" in g.inner_text("#toast")
    g.evaluate("closeSheet()")

    # a bank that answers something else: told, and the rates stay
    for key, body in [("nbrb_usd", '{"Cur_OfficialRate": 3000, "Cur_Scale": 1, "Date": "2026-12-10"}'),
                      ("nbrb_usd", "null"), ("nbrb_usd", "<html>"), ("bsb", '{"rates": {"a": 1}}'), ("bsb", '{"rates": [null, 5]}'),
                      ("bsb", "null")]:
        g.evaluate("db.rates.USD = 3; db.rc = {v: 3, tried: Date.now()}; RATE.error = {}; 1")
        g.evaluate("([k, b]) => window.onRates(k, true, b)", [key, body])
        bank = "bsb" if key == "bsb" else key
        assert g.evaluate(f"[!!RATE.error['{bank}'], db.rates.USD, !!(db.rc.nbrb || db.rc.bsb)]") == [True, 3, False], (key, body)
    assert not errors, errors

    page = ROOT / "assets/numbers_test_page.html"
    page.write_text((ROOT / "assets/index.html").read_text().replace('src="js/app.js"', 'src="js/pc.js"'))
    try:
        pc = b.new_page(viewport={"width": 1440, "height": 900})
        pc.on("pageerror", lambda e: errors.append(str(e)))
        pc.add_init_script((ROOT / "tests/stub.js").read_text() + PC)
        pc.goto(page.as_uri()); pc.wait_for_timeout(700)
        for name, out in PC_READERS.items():
            for text, want in SUMS:
                if name == "sumTyped":
                    # a calculator's habits: a trailing dot, a minus sign as the start of a subtraction
                    if text in ("12,", "-5", "0x10"):   # "x" there multiplies
                        continue
                got = pc.evaluate(f"(t) => ({out})({name}(t))", text)
                assert got == want, ("computer", name, text, got, want)
        assert pc.evaluate("[sumTyped('12,5*2').cents, sumTyped('99999999*99999999'), sumTyped('1,234+1').cents]") == [2500, None, 223]
    finally:
        page.unlink()
    assert not errors, errors
    b.close()
print("typed numbers: ok")
