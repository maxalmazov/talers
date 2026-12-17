import { late } from "../late";
import { T } from "../i18n";

/* a deep copy of plain data */
export const structuredCopy = x => JSON.parse(JSON.stringify(x));
export const INC = 0,
  EXP = 1,
  TRF = 2,
  ADJ = 3;
export const $ = id => document.getElementById(id);
/** The Java side (types/bridge.d.ts); undefined in a plain browser. */
export const native: Store | undefined = window.Store;
/** The message of anything thrown. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const cents = v => Math.round(parseFloat(v || 0) * 100);
export const uid = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const pad = n => String(n).padStart(2, "0");
export const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const parseD = s => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const ru = s => s.split("-").reverse().join(".");
export const MONTHS = [
  T("Январь"),
  T("Февраль"),
  T("Март"),
  T("Апрель"),
  T("Май"),
  T("Июнь"),
  T("Июль"),
  T("Август"),
  T("Сентябрь"),
  T("Октябрь"),
  T("Ноябрь"),
  T("Декабрь"),
];
export const MS = MONTHS.map(m => m.slice(0, 3)),
  WD = [T("Пн"), T("Вт"), T("Ср"), T("Чт"), T("Пт"), T("Сб"), T("Вс")];
export const COLORS = [
  "#14665a",
  "#d9663f",
  "#3b78b5",
  "#e0a526",
  "#8a5bb0",
  "#4a9e5c",
  "#c94f7c",
  "#2aa6a1",
  "#8c6d46",
  "#6b7a8f",
  "#b5423b",
  "#97a83a",
  "#5a5fc0",
  "#e8875a",
  "#7aa7d9",
  "#a0a0a0",
];
/* 12 or 24 hour clock, as chosen in settings */
export const hourLabel = h =>
  late.db.clock === "12" ? (h % 12 || 12) + (h < 12 ? " AM" : " PM") : h + ":00";
export const clockText = d =>
  late.db.clock === "12"
    ? (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes()) + (d.getHours() < 12 ? " AM" : " PM")
    : pad(d.getHours()) + ":" + pad(d.getMinutes());
