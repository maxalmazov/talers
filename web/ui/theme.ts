import { late } from "../late";
import { DICT, T } from "../i18n";
import { COLORS, native } from "../core/util";
import { db } from "../core/model";
import { card, el } from "./dom";

export const PALETTE = [
  "#6c63d9",
  "#f08a6b",
  "#4aa8d8",
  "#f2bb4e",
  "#a47bd0",
  "#5cbf8a",
  "#e2749c",
  "#45b8ac",
  "#b99470",
  "#8b93b0",
  "#d36b6b",
  "#a6bd5c",
  "#7b86e0",
  "#f4a06f",
  "#8ec3ea",
  "#b9bccb",
];
PALETTE.forEach((c, i) => (COLORS[i] = c));
export function applyTheme() {
  document.body.classList.toggle("dark", !!db.dark);
  applyDesign();
  if (native && native.setBars) native.setBars(!!db.dark);
  if (native && native.setBack)
    native.setBack(getComputedStyle(document.body).getPropertyValue("--bg").trim(), !!db.dark);
  if (!window.Chart) return;
  const tip = Chart.defaults.plugins.tooltip;
  tip.usePointStyle = true;
  tip.boxWidth = tip.boxHeight = 9;
  tip.callbacks.labelPointStyle = () => ({ pointStyle: "circle", rotation: 0 });
  Chart.defaults.color = db.dark ? "#9296ab" : "#8b8fa3";
  Chart.defaults.borderColor = db.dark ? "#272a36" : "#eef0f6";
  Chart.defaults.elements.bar.borderRadius = 6;
  Chart.defaults.elements.arc.borderWidth = 3;
  Chart.defaults.elements.arc.borderRadius = 6;
  Chart.defaults.elements.arc.borderColor = db.dark ? "#1a1c25" : "#fff";
  Chart.overrides.doughnut.cutout = "70%";
}
/* appearance */
export const UI_DEF = {
  accent: "",
  hero: "color",
  radius: "l",
  cards: "shadow",
  icons: "soft",
  palette: "calm",
  nav: "float",
  text: 100,
  dense: "no",
};
export const ACCENTS = [
  "#5b5bd6",
  "#2f6fed",
  "#0891a8",
  "#0f8a6c",
  "#4a8f2f",
  "#b7791f",
  "#d9622b",
  "#d0463f",
  "#c93f7c",
  "#8b46c9",
  "#596175",
  "#111827",
];
export const PALETTES = {
  calm: PALETTE.slice(),
  vivid: [
    "#4f46e5",
    "#ef4444",
    "#0ea5e9",
    "#f59e0b",
    "#a855f7",
    "#22c55e",
    "#ec4899",
    "#14b8a6",
    "#a16207",
    "#64748b",
    "#dc2626",
    "#84cc16",
    "#2563eb",
    "#fb923c",
    "#06b6d4",
    "#94a3b8",
  ],
  pastel: [
    "#a5a1ee",
    "#f6b5a0",
    "#9fd2ee",
    "#f7d48d",
    "#ccafe2",
    "#a3dcbb",
    "#f0adc3",
    "#99dcd4",
    "#d9c3a8",
    "#bcc2d6",
    "#e8a9a9",
    "#cfdc9f",
    "#b1b8ef",
    "#f9c6a6",
    "#bfddf4",
    "#d5d7e4",
  ],
};
/* styles: each keeps its own theme and look; the first is the app's usual one */
export const U = (o = {}) => ({
  accent: "",
  hero: "color",
  radius: "l",
  cards: "shadow",
  icons: "soft",
  palette: "calm",
  nav: "float",
  text: 100,
  dense: "no",
  ...o,
});
export const STYLES = {
  classic: ["Стандартный", false, null],
  win95: [
    "Windows 95",
    false,
    U({
      radius: "s",
      cards: "border",
      icons: "square",
      nav: "dock",
      palette: "vivid",
      dense: "yes",
    }),
  ],
  bs3: [
    "Bootstrap 3",
    false,
    U({ radius: "s", cards: "border", icons: "square", nav: "dock", palette: "vivid" }),
  ],
  anime: ["Аниме", false, U({ radius: "l", cards: "shadow", icons: "circle", palette: "pastel" })],
  pirate: [
    "Пираты Карибского моря",
    false,
    U({ radius: "s", cards: "border", icons: "square", nav: "dock", palette: "vivid" }),
  ],
  szlachta: [
    "Белорусская шляхта",
    false,
    U({ radius: "s", cards: "border", icons: "square", nav: "dock", palette: "vivid" }),
  ],
  japan: ["Японский", false, U({ radius: "s", cards: "border", icons: "circle", palette: "calm" })],
  terminal: [
    "Терминал",
    true,
    U({
      radius: "s",
      cards: "border",
      icons: "square",
      nav: "dock",
      palette: "vivid",
      dense: "yes",
    }),
  ],
  cyber: [
    "Киберпанк",
    true,
    U({ radius: "m", cards: "border", icons: "square", palette: "vivid" }),
  ],
  vexel: [
    "Вексель",
    false,
    U({ radius: "s", cards: "border", icons: "square", nav: "dock", palette: "calm" }),
  ],
  alps: ["Альпы", false, U({ radius: "m", cards: "shadow", icons: "soft", palette: "vivid" })],
  london: [
    "Лондон",
    false,
    U({ radius: "s", cards: "border", icons: "square", nav: "dock", palette: "vivid" }),
  ],
  newyork: [
    "Нью-Йорк",
    false,
    U({ radius: "s", cards: "border", icons: "square", nav: "dock", palette: "vivid" }),
  ],
};
export const styleId = () => (STYLES[db.style] ? db.style : "classic");
/* the look of the style being left is kept; the one entered comes back as it was left */
export function setStyle(id) {
  const now = styleId();
  if (id === now) return;
  (db.styles ??= {})[now] = { ui: db.ui, dark: !!db.dark, black: !!db.black, hue: db.hue };
  const s =
    db.styles[id] ||
    (STYLES[id][2]
      ? { ui: { ...STYLES[id][2] }, dark: STYLES[id][1], black: false }
      : { ui: undefined, dark: false, black: false });
  for (const [k, v] of [
    ["ui", s.ui],
    ["dark", s.dark],
    ["black", s.black],
    ["hue", s.hue],
  ])
    if (v === undefined) delete db[k];
    else db[k] = v;
  db.style = id;
  late.save();
  applyTheme();
  late.draw();
}
export const ui = () => ({ ...UI_DEF, ...db.ui });
export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, t) =>
  "#" +
  rgb(a)
    .map((v, i) =>
      Math.round(v * t + rgb(b)[i] * (1 - t))
        .toString(16)
        .padStart(2, "0")
    )
    .join("");
export function hsl(h, s, l) {
  const f = n => {
    const k = (n + h / 30) % 12,
      c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}
export function applyDesign() {
  const u = ui(),
    b = document.body,
    dark = !!db.dark,
    black = dark && !!db.black;
  b.classList.toggle("black", black);
  b.dataset.style = styleId();
  for (const [k, v] of [
    ["r", u.radius],
    ["cards", u.cards],
    ["icons", u.icons],
    ["nav", u.nav],
    ["hero", u.hero],
    ["dense", u.dense],
  ])
    b.dataset[k] = v;
  const base = u.accent || (dark ? "#8b8bf0" : "#5b5bd6"),
    acc = dark && u.accent ? mix(base, "#ffffff", 0.72) : base;
  if (u.accent) {
    b.style.setProperty("--accent", acc);
    b.style.setProperty("--tint", mix(acc, dark ? "#1a1c25" : "#ffffff", dark ? 0.24 : 0.13));
    b.style.setProperty(
      "--hero",
      `linear-gradient(135deg,${mix(base, "#ffffff", 0.9)},${mix(base, "#000000", 0.78)})`
    );
  } else for (const p of ["--accent", "--tint", "--hero"]) b.style.removeProperty(p);
  const shades = [...Array(16)].map((_, i) =>
    mix(acc, i % 2 ? "#ffffff" : "#000000", 1 - ((i % 8) * 0.09 + (i % 2 ? 0.08 : 0)))
  );
  (u.palette === "accent" ? shades : PALETTES[u.palette] || PALETTES.calm).forEach(
    (c, i) => (COLORS[i] = c)
  );
  if (native && native.setZoom) native.setZoom(u.text);
}
export function designSettings(v) {
  const u = ui(),
    set = (k, x) => {
      db.ui = { ...db.ui, [k]: x };
      late.save();
      applyTheme();
      late.draw();
    };
  const seg = (title, value, list, on) => [
    el("small", {}, title),
    el(
      "div",
      { class: "seg", style: "margin-top:4px" },
      ...list.map(([x, n]) =>
        el("button", { class: value === x ? "on" : "", onclick: () => on(x) }, n)
      )
    ),
  ];
  const theme = db.dark ? (db.black ? "black" : "dark") : "light";
  const hue = el("input", { type: "range", min: 0, max: 359, value: db.hue ?? 240, class: "hue" });
  hue.onchange = () => {
    db.hue = +hue.value;
    set("accent", hsl(db.hue, 0.62, 0.5));
  };
  v.append(
    card(
      el("small", {}, T("Стиль")),
      el(
        "div",
        { class: "pills", style: "margin:6px 0 4px" },
        ...Object.entries(STYLES).map(([id, s]) =>
          el(
            "button",
            { class: "pill" + (styleId() === id ? " on" : ""), onclick: () => setStyle(id) },
            T(s[0])
          )
        )
      ),
      el("small", {}, T("У каждого стиля свои тема и настройки, они сохраняются при переключении."))
    ),
    card(
      ...seg(
        T("Тема"),
        theme,
        [
          ["light", T("Светлая")],
          ["dark", T("Тёмная")],
          ["black", T("Чёрная")],
        ],
        t => {
          db.dark = t !== "light";
          db.black = t === "black";
          late.save();
          applyTheme();
          late.draw();
        }
      ),
      el("small", {}, T("Акцентный цвет")),
      el(
        "div",
        { class: "swatches" },
        ...ACCENTS.map((c, i) => {
          const s = el("button", {
            class: (u.accent || ACCENTS[0]) === c ? "on" : "",
            ariaLabel: c,
            onclick: () => set("accent", i ? c : ""),
          });
          s.style.background = c;
          return s;
        })
      ),
      el("small", {}, T("Свой оттенок")),
      hue
    ),
    card(
      ...seg(
        T("Главная карточка"),
        u.hero,
        [
          ["color", T("Цветная")],
          ["plain", T("Обычная")],
        ],
        x => set("hero", x)
      ),
      ...seg(
        T("Скругление"),
        u.radius,
        [
          ["s", T("Малое")],
          ["m", T("Среднее")],
          ["l", T("Большое")],
        ],
        x => set("radius", x)
      ),
      ...seg(
        T("Карточки"),
        u.cards,
        [
          ["shadow", T("С тенью")],
          ["border", T("С рамкой")],
          ["flat", T("Плоские")],
        ],
        x => set("cards", x)
      ),
      ...seg(
        T("Значки категорий"),
        u.icons,
        [
          ["square", T("Квадрат")],
          ["soft", T("Мягкие")],
          ["circle", T("Круг")],
        ],
        x => set("icons", x)
      ),
      ...seg(
        T("Нижнее меню"),
        u.nav,
        [
          ["float", T("Плавающее")],
          ["dock", T("Прижатое")],
        ],
        x => set("nav", x)
      ),
      ...seg(
        T("Плотность"),
        u.dense,
        [
          ["no", T("Просторно")],
          ["yes", T("Компактно")],
        ],
        x => set("dense", x)
      ),
      ...seg(
        T("Размер текста"),
        u.text,
        [
          [90, T("Мелкий")],
          [100, T("Обычный")],
          [112, T("Крупный")],
        ],
        x => set("text", x)
      )
    ),
    card(
      ...seg(
        T("Цвета графиков"),
        u.palette,
        [
          ["calm", T("Спокойные")],
          ["vivid", T("Яркие")],
          ["pastel", T("Пастель")],
          ["accent", T("Оттенки акцента")],
        ],
        x => set("palette", x)
      ),
      el(
        "div",
        { class: "swatches small" },
        ...COLORS.slice(0, 8).map(c => {
          const s = el("i");
          s.style.background = c;
          return s;
        })
      )
    ),
    el(
      "button",
      {
        class: "sec",
        onclick: () => {
          const d = STYLES[styleId()];
          if (d[2]) {
            db.ui = { ...d[2] };
            db.dark = d[1];
          } else {
            delete db.ui;
            db.dark = false;
          }
          delete db.hue;
          db.black = false;
          late.save();
          applyTheme();
          late.draw();
        },
      },
      T("Сбросить оформление")
    )
  );
}
Object.assign(DICT, {
  Стиль: ["Style", "Стыль"],
  Стандартный: ["Default", "Стандартны"],
  Аниме: ["Anime", "Аніме"],
  "Пираты Карибского моря": ["Pirates of the Caribbean", "Піраты Карыбскага мора"],
  "Белорусская шляхта": ["Belarusian szlachta", "Беларуская шляхта"],
  Японский: ["Japanese", "Японскі"],
  Терминал: ["Terminal", "Тэрмінал"],
  Киберпанк: ["Cyberpunk", "Кіберпанк"],
  "У каждого стиля свои тема и настройки, они сохраняются при переключении.": [
    "Each style keeps its own theme and settings when you switch.",
    "Кожны стыль мае свае тэму і налады, яны захоўваюцца пры пераключэнні.",
  ],
});
Object.assign(DICT, {
  Вексель: ["Promissory note", "Вэксаль"],
  Альпы: ["Alps", "Альпы"],
  Лондон: ["London", "Лондан"],
  "Нью-Йорк": ["New York", "Нью-Ёрк"],
});

export function setApplyTheme(value: typeof applyTheme) {
  // @ts-expect-error -- the computer page replaces this function
  applyTheme = value;
}
