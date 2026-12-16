/*
 * Keeps all texts in web/i18n: fails when a Russian text in the code is not inside T() or N(),
 * when a text given to T() or N() has no translation in web/i18n/strings.ts, or when a translation
 * is not used anywhere in the code.
 * Run: node tests/i18n_check.mjs (part of npm run check).
 */
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
import { DICT } from "../web/i18n/strings.ts";

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith(".ts")) files.push(p);
  }
})("web");

const cyrillic = /[а-яёА-ЯЁіўІЎ]/;
const problems = [],
  used = new Set();
for (const f of files) {
  if (f.startsWith(path.join("web", "i18n"))) continue;
  const src = fs.readFileSync(f, "utf8"),
    sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true);
  const where = n => f + ":" + (sf.getLineAndCharacterOfPosition(n.getStart()).line + 1);
  (function visit(n) {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && cyrillic.test(n.text)) {
      let p = n.parent;
      while (ts.isConditionalExpression(p) || ts.isParenthesizedExpression(p)) p = p.parent;
      const marked = ts.isCallExpression(p) && ["T", "N"].includes(p.expression.getText());
      const exempt = src
        .slice(0, n.getStart())
        .split("\n")
        .slice(-6)
        .join("\n")
        .includes("not UI text");
      if (marked) {
        used.add(n.text);
        if (!DICT[n.text]) problems.push(where(n) + "  no translation: " + JSON.stringify(n.text));
      } else if (!exempt && !f.endsWith("notes.ts"))
        problems.push(where(n) + "  text outside T()/N(): " + JSON.stringify(n.text));
    }
    if (ts.isTemplateExpression(n) && cyrillic.test(n.getText()))
      problems.push(where(n) + "  template with text: use T() with {placeholders}");
    ts.forEachChild(n, visit);
  })(sf);
}
const code = files
  .filter(f => !f.startsWith(path.join("web", "i18n")))
  .map(f => fs.readFileSync(f, "utf8"))
  .join("\n");
for (const k of Object.keys(DICT))
  if (!used.has(k) && !code.includes(JSON.stringify(k)) && !code.includes(k))
    problems.push("web/i18n/strings.ts  not used: " + JSON.stringify(k));
console.log(`i18n: ${Object.keys(DICT).length} texts, all of them in web/i18n`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
