import { N, T } from "../i18n";
import { NAV } from "../ui/nav";

/* The side menu: every section, in groups. */
export const SIDE: [string, string[]][] = [
  ["", ["board", "home"]],
  [N("Операции"), ["records", "cal", "payments", "search"]],
  [N("Анализ"), ["stats", "budget"]],
  [N("Деньги"), ["accounts", "goals", "loans"]],
  [N("Прочее"), ["cats", "marks", "settings"]],
];
const OWN: Record<string, [string, string]> = {
  board: [N("Обзор"), "grid"],
  cats: [N("Категории"), "tag"],
  settings: [N("Настройки"), "gear"],
};
export const sectionIcon = (k: string): string => (OWN[k] ? OWN[k][1] : NAV[k][1]);
export const sectionName = (k: string): string => (OWN[k] ? T(OWN[k][0]) : NAV[k][0]);
export const sections = (): [string, string][] =>
  SIDE.flatMap(([, l]) => l).map(k => [k, sectionIcon(k)]);
