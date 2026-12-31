/**
 * The translator. All texts live in this folder: strings.ts for the interface, categories.ts for the
 * names of imported categories. Code writes a text once, in Russian, inside T(); nothing else in the
 * app holds a translation.
 */
import { DICT } from "./strings";
export { DICT } from "./strings";
export { CAT_TR } from "./categories";

export type Lang = "ru" | "en" | "be";

/* language is read before anything else: many labels are built once at start */
export const LANG: Lang = (() => {
  try {
    const s = window.Store
      ? window.Store.lang()
      : (/"lang":"(\w+)"/.exec(localStorage.getItem("talers")) || [])[1];
    return s === "en" || s === "be" ? s : "ru";
  } catch {
    return "ru";
  }
})();
/* screen readers pronounce the page by it */
if (typeof document !== "undefined") document.documentElement.lang = LANG;

/** Each language under its own name, for the language picker. */
export const LANG_NAMES: Record<Lang, string> = { ru: "Русский", en: "English", be: "Беларуская" };
/** The language named in English, for instructions to the assistant. */
export const LANG_IN_ENGLISH = { ru: "Russian", en: "English", be: "Belarusian" }[LANG];
/** Locale for dates and numbers formatted by the browser. */
export const LOCALE = { ru: "ru", en: "en-GB", be: "be" }[LANG];

/** The text in the given language; a text without a translation stays Russian. */
export function inLang(s: string, lang: Lang): string {
  return lang === "ru" || !DICT[s] ? s : DICT[s][lang === "en" ? 0 : 1];
}

/**
 * The text in the app's language. Parts that change go in braces and are filled from `values`:
 * T("Расходы за {n} дней", { n: 7 }).
 */
export function T(s: string, values?: Record<string, string | number>): string {
  const t = inLang(s, LANG);
  return values ? t.replace(/\{(\w+)\}/g, (m, k) => (k in values ? String(values[k]) : m)) : t;
}

/**
 * Marks a text that is kept untranslated in data (a list of options, a table of names) and shown
 * later through T(). Returns the text as is; the check in tests/i18n_check.mjs finds it.
 */
export const N = (s: string): string => s;

/** The text in every language: [Russian, English, Belarusian]. */
export function allForms(s: string): string[] {
  return [s, ...(DICT[s] || [])];
}
