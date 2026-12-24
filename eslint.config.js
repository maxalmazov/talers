import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["tests/**", "assets/chart.js", "assets/js/**", "node_modules/**", "out/**", "build/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["web/**/*.ts", "types/**/*.d.ts"],
    languageOptions: { globals: { ...globals.browser, Chart: "readonly" } },
    rules: {
      "no-undef": "off", // tsc checks names
      "prefer-const": "warn",
      "@typescript-eslint/no-explicit-any": "off", // the UI is built from loosely shaped objects; typed step by step
      "@typescript-eslint/no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }],
      "@typescript-eslint/no-unused-expressions": [
        "error",
        { allowShortCircuit: true, allowTernary: true },
      ],
    },
  },
  {
    files: ["assets/pc/bridge.js", "assets/pc/login.js", "assets/pc/https.js", "*.mjs", "eslint.config.js"],
    languageOptions: { sourceType: "script", globals: { ...globals.browser, ...globals.node } },
  },
  { files: ["*.mjs", "eslint.config.js"], languageOptions: { sourceType: "module" } }
);
