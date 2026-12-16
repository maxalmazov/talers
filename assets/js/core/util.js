"use strict";
/* a deep copy of plain data */
const structuredCopy = x => JSON.parse(JSON.stringify(x));
const INC = 0,
  EXP = 1,
  TRF = 2,
  ADJ = 3;
const $ = id => document.getElementById(id);
const native = window.Store;
const cents = v => Math.round(parseFloat(v || 0) * 100);
const uid = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, "0");
const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parseD = s => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const ru = s => s.split("-").reverse().join(".");
const MONTHS = [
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
const MS = MONTHS.map(m => m.slice(0, 3)),
  WD = [T("Пн"), T("Вт"), T("Ср"), T("Чт"), T("Пт"), T("Сб"), T("Вс")];
const COLORS = [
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
const hourLabel = h => (db.clock === "12" ? (h % 12 || 12) + (h < 12 ? " AM" : " PM") : h + ":00");
const clockText = d =>
  db.clock === "12"
    ? (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes()) + (d.getHours() < 12 ? " AM" : " PM")
    : pad(d.getHours()) + ":" + pad(d.getMinutes());
