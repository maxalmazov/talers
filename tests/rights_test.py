"""What the page and the computer may do: no SQL of their own, no network for the phone's page, and Claude
on the phone's key only within the assistant's own limits."""

import json
import re
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

import mm_sql
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "assets/index.html").as_uri()
STUB = (ROOT / "tests/stub.js").read_text()

# ---- SQL: only what MmSql.java itself writes ----
good = [["add", "TAG", {"uid": "t", "name": "x'); drop table TAG; --"}], ["set", "ASSETS", {"NIC_NAME": "a"}, "1"],
        ["untag", 1, "x"], ["budgetBack", 1, "b"], ["amount", "b", 202601, 5, 1]]
done = mm_sql.statements(good)
assert len(done) == 6 and done[0][0] == "insert into TAG (uid,name) values (?,?)", done
assert all("drop" not in sql for sql, _ in done), done
for bad in (["delete from INOUTCOME", []], ["attach database '/x' as y", []], ["add", "sqlite_master", {"a": 1}],
            ["add", "TAG", {"a) values (1); --": 1}], ["set", "TAG", {"name=name,uid": 1}, "1"], ["sql", "vacuum"],
            ["add", "TAG", {"name": {"x": 1}}]):
    try:
        mm_sql.statements([bad])
    except subprocess.CalledProcessError:
        continue
    raise AssertionError(f"accepted: {bad}")
java = "".join(f.read_text() for f in (ROOT / "src/by/finance/app").glob("*.java"))
assert "setSql" not in java, "the page hands no queries to Java"

# ---- Claude from the computer ----
limit = re.search(r"MODELS = Arrays\.asList\(([^)]*)\)", java).group(1)
page_models = re.findall(r'\["(claude-[a-z0-9-]+)", ', (ROOT / "web/data/assistant.ts").read_text())
assert re.findall(r'"([^"]+)"', limit) == page_models, (limit, page_models)
assert "ClaudeLimit.refusal" in (ROOT / "src/by/finance/app/PcApi.java").read_text()

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page()
    errors, blocked = [], []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.on("console", lambda m: blocked.append(m.text) if "Content Security Policy" in m.text else None)
    g.add_init_script(STUB + ";Store.askClaude=(id,body)=>window.__body=body;")
    g.goto(URL); g.wait_for_timeout(500)
    g.evaluate("ask('hello')")
    body = g.evaluate("__body")

    with tempfile.TemporaryDirectory() as out:
        cp = "/usr/share/java/com.android.json.jar"
        runner = Path(out, "Limit.java")
        runner.write_text('package by.finance.app; public class Limit { public static void main(String[] a) throws Exception {'
                          ' System.out.println(ClaudeLimit.refusal(new String(System.in.readAllBytes(), "UTF-8"))); } }')
        subprocess.run(["javac", "-nowarn", "-encoding", "utf-8", "-cp", cp, "-d", out,
                        str(ROOT / "src/by/finance/app/ClaudeLimit.java"), str(runner)], check=True)

        def refusal(text):
            return int(subprocess.run(["java", "-Dfile.encoding=UTF-8", "-cp", f"{out}:{cp}", "by.finance.app.Limit"],
                                      input=text, capture_output=True, text=True, check=True).stdout)

        assert refusal(body) == 0, "the assistant's own request goes through"
        real = json.loads(body)
        for change in ({"model": "claude-fable-5"}, {"max_tokens": 100000}, {"thinking": {"type": "enabled"}},
                       {"tools": [{"type": "web_search_20250305", "name": "web_search"}]}):
            assert refusal(json.dumps({**real, **change})) == 400, change
        assert refusal(json.dumps({**real, "system": "x" * 1000001})) == 413
        assert refusal("not json") == 400

    g.evaluate("onClaude(CHAT.request, 413, '')")
    assert g.evaluate("CHAT.log.at(-1).text") == "Разговор стал слишком длинным. Начните новый."

    # ---- the phone's page: its own files only ----
    g.evaluate("db.accounts=[{id:'a',name:'A',group:'Cash',cur:'BYN'}];index();save()")
    tabs = g.evaluate("document.querySelectorAll('#tabs button').length")
    assert tabs > 2
    for tab in range(tabs):
        g.evaluate("n => document.querySelectorAll('#tabs button')[n].click()", tab); g.wait_for_timeout(200)
    assert blocked == [] and errors == [], (blocked, errors)
    g.evaluate("""(() => {
      window.__seen = [];
      document.addEventListener('securitypolicyviolation', e => __seen.push(e.effectiveDirective));
      const s = document.createElement('script'); s.textContent = 'window.__ran = 1'; document.body.append(s);
      const i = document.createElement('img'); i.src = 'https://example.invalid/x.png'; document.body.append(i);
      const d = document.createElement('div'); d.innerHTML = '<img src="x" onerror="window.__ran = 2">';
      document.body.append(d);
      fetch('https://example.invalid/').catch(() => 0);
    })(); 1""")
    g.wait_for_timeout(500)
    seen = g.evaluate("[window.__ran || 0, [...__seen].sort()]")
    assert seen[0] == 0 and {"connect-src", "img-src", "script-src-attr", "script-src-elem"} <= set(seen[1]), seen
    b.close()

print("no SQL from outside, Claude limited, the phone's page keeps to its own files: ok")
