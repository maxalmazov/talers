"""Data written by 1.0.64 opens with the same balances, as the records on the phone and as a JSON copy.

tests/fixtures/data-1.0.64.json was made by the app of 1.0.64 (commit 3b3305a6b90a) from invented records: what
its stand-in for window.Store kept ("state"), the JSON copy ("copy"), and what it showed ("show", "screen")."""

import json
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()
OLD = json.loads((ROOT / "tests/fixtures/data-1.0.64.json").read_text())
SHOW = ("() => ({balances: balances(), tx: db.tx.map(x => [x.id, x.amt, x.byn, x.toAmt ?? null]).sort(), "
        "accounts: db.accounts.map(a => a.id)})")


# 1.0.64 rounded dollars to whole ones on the screen; since step 7 the cents kept in the data are shown
CENTS = {"77 $": "76,68 $", "75 $": "74,80 $", "вложено 337 $ · +75 $ (+22,2 %)": "вложено 336,70 $ · +74,80 $ (+22,2 %)"}


def sums(screen):
    """Every amount of money on the screen, in order."""
    return [l for l in screen.splitlines() if re.search(r"\d.*(Br|\$|€)|^[−+]?[\d  ]+,\d\d$", l)]


with sync_playwright() as p:
    b = p.chromium.launch()

    def page(state=""):
        g = b.new_page()
        errors = []
        g.on("pageerror", lambda e: errors.append(str(e)))
        g.add_init_script(f"window.name ||= {json.dumps(state)};\n" + STUB)
        g.goto(URL); g.wait_for_timeout(500)
        return g, errors

    def check(g, errors, how):
        got = g.evaluate(SHOW)
        assert got == json.loads(json.dumps(OLD["show"])), (how, got, OLD["show"])
        g.evaluate("S.tab='accounts';S.acc='';draw()")
        now = sums(g.inner_text("#view"))
        was = [CENTS.get(l, l) for l in sums(OLD["screen"])]
        assert now == was and len(now) > 8, (how, now, was)
        assert errors == [], (how, errors)

    g, errors = page(OLD["state"])
    check(g, errors, "the records on the phone")
    g.reload(); g.wait_for_timeout(500)
    check(g, errors, "opened again")

    g, errors = page()
    g.evaluate("t => { Store.pending = () => t; onImport(false) }", OLD["copy"]); g.click("#pop .main")
    g.wait_for_timeout(300)
    check(g, errors, "a JSON copy")
    b.close()

print("data of 1.0.64 opens with the same balances: ok")
