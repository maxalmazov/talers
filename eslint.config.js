import js from "@eslint/js";
import globals from "globals";
import fs from "node:fs";
import path from "node:path";
import * as espree from "espree";

/* The app is a set of classic scripts sharing one global scope (file:// pages cannot load ES modules
   in a WebView), so top-level declarations of every script are the globals of all the others. */
const scripts = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith(".js") && e.name !== "chart.js") scripts.push(p);
  }
})("assets");

const shared = {};
const names = pattern => {
  if (!pattern) return [];
  if (pattern.type === "Identifier") return [pattern.name];
  if (pattern.type === "ArrayPattern") return pattern.elements.flatMap(names);
  if (pattern.type === "ObjectPattern") return pattern.properties.flatMap(p => names(p.value || p.argument));
  if (pattern.type === "AssignmentPattern") return names(pattern.left);
  if (pattern.type === "RestElement") return names(pattern.argument);
  return [];
};
for (const f of scripts) {
  const ast = espree.parse(fs.readFileSync(f, "utf8"), { ecmaVersion: 2022, sourceType: "script" });
  for (const node of ast.body) {
    if (node.type === "VariableDeclaration") node.declarations.forEach(d => names(d.id).forEach(n => (shared[n] = "writable")));
    else if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") shared[node.id.name] = "writable";
    else if (node.type === "ExpressionStatement" && node.expression.type === "AssignmentExpression") {
      const l = node.expression.left; // window.name = ...
      if (l.type === "MemberExpression" && l.object.name === "window" && l.property.name) shared[l.property.name] = "writable";
    }
  }
}

export default [
  { ignores: ["assets/chart.js", "node_modules/**", "out/**", "build/**"] },
  js.configs.recommended,
  {
    files: ["assets/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser, Chart: "readonly", ...shared },
    },
    rules: {
      "no-var": "error",
      "prefer-const": "warn",
      "no-unused-vars": ["warn", { vars: "local", args: "none", caughtErrors: "none" }],
      "no-redeclare": "off", // later scripts may override earlier function declarations on purpose
    },
  },
];
