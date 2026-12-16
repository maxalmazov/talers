"""Shared by the browser tests: builds the bundles and lets test code reach the app's module exports.

The app is bundled into one script, so its functions and state are not globals any more. The bundle
exposes them as window.__talers; every page.evaluate() here runs inside `with (__talers)`, so test
expressions keep using plain names (db, S, draw()), and assigning a module variable calls its setter.
"""
import json, subprocess
from pathlib import Path
from playwright.sync_api import Page

ROOT = Path(__file__).resolve().parent.parent
subprocess.run(["node", "build-web.mjs"], cwd=ROOT, check=True)

_evaluate = Page.evaluate


def _with_app(self, expression, arg=None):
    code = json.dumps(expression)
    if arg is None:
        return _evaluate(self, "(() => { with (window.__talers || {}) { const r = eval(%s);"
                               " return typeof r === 'function' ? r() : r; } })()" % code)
    return _evaluate(self, "(arg) => { with (window.__talers || {}) { return eval(%s)(arg); } }" % code, arg)


Page.evaluate = _with_app
