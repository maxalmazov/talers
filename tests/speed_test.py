"""A large base: "Payments" picks the records it may need once, instead of counting the days from every
record to every expected payment — and finds the same pairs as the slow way. Run: python3 tests/speed_test.py"""
import time
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

ROOT = Path(__file__).resolve().parent.parent
# 100 000 records over four years and ten monthly payments, every date of them still open
FILL = """(() => {
  db.accounts = [{id:'a', name:'Card', group:'Card', cur:'BYN'}, {id:'b', name:'Cash', group:'Cash', cur:'BYN'}];
  db.cats = [{id:'c', name:'Home', type:1, parent:''}];
  const n = 100000, day = i => new Date(Date.UTC(2023,0,1) + Math.floor(i * 1440 / n) * 864e5).toISOString().slice(0,10);
  db.tx = []; for (let i = 0; i < n; i++) { const amt = 100 + (i*7919) % 50000;
    db.tx.push({id:'t'+i, date:day(i), t:i, type:1, acc: i%3 ? 'a' : 'b', cat:'c', amt, byn:amt, note:''}); }
  index(); db.recurring = [];
  for (let k = 0; k < 10; k++) addRule({name:'Bill '+k, type:1, amount:1000+k*500, acc:'a', cat:'c', remind:[1],
    repeat:{unit:'month', every:1, start:'2025-01-'+String(2+k*2).padStart(2,'0')}});
  return db.tx.length; })()"""
# the same pairs, looking through every record for every payment
SLOW = """(() => { const used = linkedRecords(), a = shiftDays(today, -120), b = shiftDays(today, 7);
  return occurrences(a, b).map(o => [o.key, lookAlikes(o, used).map(x => x.id).join()]); })()"""
FAST = """(() => { const used = linkedRecords(), a = shiftDays(today, -120), b = shiftDays(today, 7),
  pool = db.tx.filter(x => x.date >= shiftDays(a, -7) && x.date <= shiftDays(b, 7));
  return occurrences(a, b).map(o => [o.key, lookAlikes(o, used, pool).map(x => x.id).join()]); })()"""

with sync_playwright() as p:
    b = p.chromium.launch()
    g = b.new_page(viewport={"width": 360, "height": 780})
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)))
    g.clock.set_fixed_time("2026-12-10T12:00:00")
    g.add_init_script((ROOT / "tests/stub.js").read_text())
    g.goto((ROOT / "assets/index.html").as_uri()); g.wait_for_timeout(400)
    assert g.evaluate(FILL) == 100000
    slow = g.evaluate(SLOW)
    assert slow == g.evaluate(FAST) and any(x[1] for x in slow), slow[:3]
    times = []
    for _ in range(3):
        t = time.perf_counter()
        found = g.evaluate("matchSuggestions().length")
        times.append(time.perf_counter() - t)
    assert found, found
    # picked once: tens of milliseconds; every record against every payment: several times more
    assert min(times) < 0.25, [round(t * 1000) for t in times]
    assert not errors, errors
    b.close()
print("large base: ok")
