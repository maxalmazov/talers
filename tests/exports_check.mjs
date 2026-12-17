/*
 * Every export name is used once across web/: tests and the browser console reach the modules by
 * name (window.__talers), so two modules exporting the same name would hide one of them.
 * Run: node tests/exports_check.mjs (part of npm run check).
 */
import fs from "node:fs";
import path from "node:path";

const seen = new Map(),
  clash = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith(".ts"))
      for (const m of fs
        .readFileSync(p, "utf8")
        .matchAll(/^export (?:async )?(?:const|let|function|class) (\w+)/gm)) {
        if (seen.has(m[1])) clash.push(`${m[1]}: ${seen.get(m[1])} and ${p}`);
        else seen.set(m[1], p);
      }
  }
})("web");
if (clash.length) {
  console.error("exported twice:\n" + clash.join("\n"));
  process.exit(1);
}
console.log(`exports: ${seen.size} names, each once`);
