"use strict";
/* Screen layouts: which blocks are shown and in what order */
const LAYOUTS = {
  home: [
    T("Главный экран"),
    [
      ["balance", T("Баланс и итоги месяца")],
      ["rates", T("Курсы валют")],
      ["chat", T("Помощник")],
      ["quick", T("Быстрые расходы")],
      ["budget", T("Бюджет месяца")],
      ["week", T("Расходы за 7 дней")],
      ["favs", T("Избранные графики")],
      ["topcats", T("Главные категории месяца")],
      ["recent", T("Последние записи")],
      ["accounts", T("Мои счета"), false],
    ],
  ],
  entry: [
    T("Новая запись"),
    [
      ["amount", T("Сумма"), true, true],
      ["category", T("Категория"), true, true],
      ["account", T("Счёт"), true, true],
      ["date", T("Дата")],
      ["note", T("Комментарий")],
      ["desc", T("Описание, теги и фото")],
    ],
  ],
  days: [
    T("Записи по дням"),
    [
      ["account", T("Выбор счёта")],
      ["totals", T("Итоги периода")],
      ["list", T("Список записей"), true, true],
    ],
  ],
  sum: [
    T("Итоги"),
    [
      ["totals", T("Доход и расход")],
      ["compare", T("Сравнение с прошлым периодом")],
      ["budget", T("Бюджет")],
      ["byacc", T("Расходы по счетам")],
    ],
  ],
  stats: [
    T("Графики"),
    [
      ["favs", T("Избранное")],
      ["my", T("Мои графики")],
      ["cat", T("Куда уходят деньги?")],
      ["time", T("Как меняется со временем?")],
      ["days", T("В какие дни я трачу?")],
      ["acc", T("Что на счетах?")],
      ["note", T("На что конкретно?")],
    ],
  ],
  accounts: [
    T("Счета"),
    [
      ["capital", T("Капитал")],
      ["groups", T("Группы счетов"), true, true],
      ["hidden", T("Скрытые счета")],
    ],
  ],
};
function layout(s) {
  const def = LAYOUTS[s][1],
    by = Object.fromEntries(def.map(d => [d[0], d])),
    saved = ((db.layout || {})[s] || []).filter(x => by[x[0]]);
  const have = new Set(saved.map(x => x[0]));
  const list = [...saved];
  for (const d of def)
    if (!have.has(d[0])) {
      if (d[0] == "rates") list.splice(list.findIndex(x => x[0] == "balance") + 1, 0, [d[0], true]);
      else list.push([d[0], d[2] !== false]);
    }
  return list.map(([id, on]) => ({
    id,
    name: by[id][1],
    locked: !!by[id][3],
    on: on || !!by[id][3],
  }));
}
function setLayout(s, l) {
  (db.layout ??= {})[s] = l.map(b => [b.id, b.on]);
  save();
}
function blocks(v, s, render) {
  for (const b of layout(s))
    if (b.on && render[b.id]) {
      const n = render[b.id]();
      if (n) v.append(...[].concat(n).filter(Boolean));
    }
}
function settings(v) {
  if (S.edited == "navbar") return navSettings(v);
  if (S.edited == "general") return generalSettings(v);
  if (S.edited == "calendar") return calendarSettings(v);
  if (S.edited == "backup") return backupSettings(v);
  if (S.edited == "lock") return lockSection(v);
  if (S.edited == "drive") return driveSection(v);
  if (S.edited == "pc") return pcSection(v);
  if (S.edited == "cats") return manageCategories(v);
  if (S.edited == "favs") return favSettings(v);
  if (S.edited == "swipe") return swipeSettings(v);
  if (S.edited == "accs") return accountSettings(v);
  if (S.edited == "capital") return capitalSettings(v);
  if (S.edited == "rates") return rateSettings(v);
  if (S.edited == "curs") return currencySettings(v);
  if (S.edited == "design") return designSettings(v);
  if (S.edited == "about") return aboutScreen(v);
  if (S.edited == "reset") return resetScreen(v);
  if (S.edited == "assistant") return assistantSettings(v);
  if (!S.edited) return settingsHome(v);
  const l = layout(S.edited),
    move = (i, d) => {
      [l[i], l[i + d]] = [l[i + d], l[i]];
      setLayout(S.edited, l);
      draw();
    };
  v.append(
    ...[
      card(
        ...l.map((b, i) =>
          el(
            "div",
            { class: "row item" },
            el("button", {
              class: "switch" + (b.on ? " on" : ""),
              disabled: b.locked,
              style: b.locked ? "opacity:.35" : "",
              onclick: () => {
                b.on = !b.on;
                setLayout(S.edited, l);
                draw();
              },
            }),
            el("div", { class: "grow" }, b.name),
            S.edited == "home"
              ? el(
                  "button",
                  {
                    class: "gear",
                    ariaLabel: T("Настройки виджета") + ": " + b.name,
                    onclick: () => widgetSheet(b.id),
                  },
                  "⚙"
                )
              : null,
            el("button", { class: "move", disabled: i == 0, onclick: () => move(i, -1) }, "↑"),
            el(
              "button",
              { class: "move", disabled: i == l.length - 1, onclick: () => move(i, 1) },
              "↓"
            )
          )
        )
      ),
      S.edited == "home"
        ? el(
            "small",
            { style: "display:block;margin:10px 0" },
            T("Долгое нажатие на виджет на главной тоже открывает его настройки.")
          )
        : null,
      el(
        "button",
        {
          class: "sec",
          onclick: () => {
            delete db.layout?.[S.edited];
            if (S.edited == "home") delete db.widgets;
            save();
            draw();
          },
        },
        T("Вернуть как было")
      ),
    ].filter(Boolean)
  );
}
const APPVER = "45.0";
/* what the app can do: [group, [lines]], each text as [ru, en, be] */
const FEATURES = [
  [
    ["Записи", "Records", "Запісы"],
    [
      [
        "Расходы, доходы, переводы между счетами и корректировка баланса",
        "Expenses, income, transfers between accounts and balance adjustments",
        "Выдаткі, даходы, пераводы паміж рахункамі і карэкціроўка балансу",
      ],
      [
        "Категории с подкатегориями, свой порядок, значки и переименование",
        "Categories with subcategories, your own order, icons and renaming",
        "Катэгорыі з падкатэгорыямі, свой парадак, значкі і перайменаванне",
      ],
      [
        "Комментарий с подсказками, описание, теги и фото чека",
        "A comment with suggestions, a description, tags and a receipt photo",
        "Каментар з падказкамі, апісанне, тэгі і фота чэка",
      ],
      [
        "Калькулятор прямо в поле суммы",
        "A calculator right in the amount field",
        "Калькулятар проста ў полі сумы",
      ],
      [
        "Закладки, поиск, свайпы по записям с действиями на выбор",
        "Bookmarks, search and swipe actions on records",
        "Закладкі, пошук, свайпы па запісах з дзеяннямі на выбар",
      ],
      [
        "Календарь, итоги, месяцы и записи по дням",
        "Calendar, totals, months and records by day",
        "Каляндар, вынікі, месяцы і запісы па днях",
      ],
    ],
  ],
  [
    ["Счета и деньги", "Accounts and money", "Рахункі і грошы"],
    [
      [
        "Группы счетов, скрытые счета, счета вне итогов",
        "Account groups, hidden accounts and accounts left out of totals",
        "Групы рахункаў, схаваныя рахункі, рахункі па-за вынікамі",
      ],
      [
        "Капитал: по всем счетам, по выбранным или по месяцам",
        "Net worth: all accounts, chosen ones or by month",
        "Капітал: па ўсіх рахунках, па выбраных або па месяцах",
      ],
      [
        "Любые валюты со своим значком и курсом, курсы НБРБ, БСБ и МТБ",
        "Any currency with its own symbol and rate; NBRB, BSB and MTB rates",
        "Любыя валюты са сваім значкам і курсам, курсы НБРБ, БСБ і МТБ",
      ],
      [
        "Бюджет на месяц, по категориям и общий, с гибким планом покупок",
        "A monthly budget, by category and total, with a flexible purchase plan",
        "Бюджэт на месяц, па катэгорыях і агульны, з гнуткім планам пакупак",
      ],
    ],
  ],
  [
    ["Графики", "Charts", "Графікі"],
    [
      [
        "Несколько десятков готовых графиков: по категориям, счетам, дням, времени, комментариям",
        "Dozens of ready charts: by category, account, day, time and comment",
        "Некалькі дзясяткаў гатовых графікаў: па катэгорыях, рахунках, днях, часе, каментарыях",
      ],
      [
        "Конструктор своих графиков по любым параметрам",
        "A builder for your own charts with any parameters",
        "Канструктар сваіх графікаў па любых параметрах",
      ],
      [
        "Избранные графики на главном экране",
        "Favourite charts on the home screen",
        "Абраныя графікі на галоўным экране",
      ],
    ],
  ],
  [
    ["Главный экран и оформление", "Home screen and look", "Галоўны экран і афармленне"],
    [
      [
        "Виджеты главного экрана: порядок, состав, свои настройки у каждого",
        "Home widgets: order, content and settings for each",
        "Віджэты галоўнага экрана: парадак, склад, свае налады ў кожнага",
      ],
      [
        "Нижнее меню по вашему выбору, скрытие сумм одной кнопкой",
        "A bottom menu of your choice; hide amounts with one button",
        "Ніжняе меню на ваш выбар, схаванне сум адной кнопкай",
      ],
      [
        "Тринадцать стилей оформления, светлая, тёмная и чёрная темы, свои цвета",
        "Thirteen styles, light, dark and black themes, your own colours",
        "Трынаццаць стыляў афармлення, светлая, цёмная і чорная тэмы, свае колеры",
      ],
      [
        "Русский, English и беларуская мова, формат времени 12 или 24 часа",
        "Russian, English and Belarusian; 12 or 24 hour clock",
        "Руская, English і беларуская мова, фармат часу 12 або 24 гадзіны",
      ],
    ],
  ],
  [
    ["Данные и защита", "Data and security", "Даныя і абарона"],
    [
      [
        "Загрузка данных из Money Manager и бэкап обратно в его формате",
        "Import from Money Manager and a backup in its format",
        "Загрузка даных з Money Manager і бэкап назад у яго фармаце",
      ],
      [
        "Резервная копия в файл и копии по расписанию на Google Диск, только в свою папку",
        "A backup file and scheduled copies to Google Drive, in its own folder only",
        "Рэзервовая копія ў файл і копіі па раскладзе на Google Дыск, толькі ў сваю папку",
      ],
      [
        "Вход по PIN-коду или биометрии, сброс PIN через блокировку телефона",
        "Sign-in with a PIN or biometrics; PIN reset through the phone's lock",
        "Уваход па PIN-кодзе або біяметрыі, скід PIN праз блакіроўку тэлефона",
      ],
      [
        "Данные хранятся только на телефоне, в базе SQLite",
        "Data stays on the phone, in an SQLite database",
        "Даныя захоўваюцца толькі на тэлефоне, у базе SQLite",
      ],
      [
        "Сброс: только записи, только настройки или всё сразу",
        "Reset: records only, settings only or everything",
        "Скід: толькі запісы, толькі налады або ўсё адразу",
      ],
    ],
  ],
  [
    ["Компьютер и помощник", "Computer and assistant", "Камп'ютар і памочнік"],
    [
      [
        "Подключение с компьютера по Wi-Fi: таблицы, графики, фильтры и свои настройки, работает в фоне",
        "Connect from a computer over Wi-Fi: tables, charts, filters and own settings; works in the background",
        "Падключэнне з камп'ютара па Wi-Fi: табліцы, графікі, фільтры і свае налады, працуе ў фоне",
      ],
      [
        "Чат с Claude по вашему ключу API, ключ хранится зашифрованным",
        "Chat with Claude using your API key, stored encrypted",
        "Чат з Claude па вашым ключы API, ключ захоўваецца зашыфраваным",
      ],
    ],
  ],
];
const EXTRA = [
  [
    0,
    [
      [
        "Похожие комментарии списком, пока печатаете, и кнопка очистки у каждого поля",
        "Similar comments as a list while you type, and a clear button on every field",
        "Падобныя каментарыі спісам падчас набору і кнопка ачысткі ў кожным полі",
      ],
      [
        "Окно дня в календаре: гибкое или фиксированное, свайп между днями и месяцами",
        "A day window in the calendar: flexible or fixed, swipe between days and months",
        "Акно дня ў каляндары: гнуткае ці фіксаванае, свайп паміж днямі і месяцамі",
      ],
      [
        "Итоги и счета над календарём можно скрыть, счета выбирать сразу несколько",
        "Totals above the calendar can be hidden, and several accounts can be picked at once",
        "Вынікі і рахункі над каляндаром можна схаваць, рахункі выбіраць адразу некалькі",
      ],
    ],
  ],
  [
    1,
    [
      [
        "Фильтр записей по нескольким счетам сразу",
        "Filter records by several accounts at once",
        "Фільтр запісаў па некалькіх рахунках адразу",
      ],
      [
        "Все суммы пересчитываются в белорусские рубли по вашим курсам",
        "All amounts are converted to Belarusian rubles at your rates",
        "Усе сумы пералічваюцца ў беларускія рублі па вашых курсах",
      ],
    ],
  ],
  [
    2,
    [
      [
        "Описание под каждым графиком и подсказки по дням",
        "A description under every chart and tooltips by day",
        "Апісанне пад кожным графікам і падказкі па днях",
      ],
    ],
  ],
  [
    3,
    [
      [
        "Первый день месяца любой от 1 до 31, выбор месяца на главной",
        "Any first day of the month from 1 to 31, month picker on the home screen",
        "Першы дзень месяца любы ад 1 да 31, выбар месяца на галоўнай",
      ],
      [
        "Все экраны настраиваются: блоки можно скрывать и менять местами",
        "Every screen is customisable: blocks can be hidden and reordered",
        "Усе экраны наладжваюцца: блокі можна хаваць і мяняць месцамі",
      ],
    ],
  ],
  [
    5,
    [
      [
        "Подключение живёт в фоне, пока вы сами его не отключите",
        "The connection lives in the background until you switch it off",
        "Падлучэнне жыве ў фоне, пакуль вы самі яго не адключыце",
      ],
      [
        "Отдельные стиль и настройки только для компьютера",
        "A separate style and settings for the computer only",
        "Асобны стыль і налады толькі для камп'ютара",
      ],
    ],
  ],
];
for (const [i, l] of EXTRA) FEATURES[i][1].push(...l);
for (const [g, l] of FEATURES) {
  DICT[g[0]] = [g[1], g[2]];
  for (const [a, b, c] of l) DICT[a] = [b, c];
}
Object.assign(DICT, { Возможности: ["Features", "Магчымасці"] });
/* a small picture for every group of features */
const ART = [
  '<rect x="40" y="18" width="170" height="20" rx="10" fill="#fff" opacity=".9"/><circle cx="52" cy="28" r="6" fill="#e65f5a"/><rect x="40" y="46" width="170" height="20" rx="10" fill="#fff" opacity=".7"/><circle cx="52" cy="56" r="6" fill="#2eb47d"/><rect x="40" y="74" width="170" height="20" rx="10" fill="#fff" opacity=".5"/><circle cx="52" cy="84" r="6" fill="#f2a93b"/><circle cx="256" cy="56" r="26" fill="#fff"/><path d="M256 44v24M244 56h24" stroke="var(--accent)" stroke-width="5" stroke-linecap="round"/>',
  '<circle cx="90" cy="62" r="34" fill="#f2a93b"/><circle cx="130" cy="52" r="34" fill="#f7c764"/><circle cx="170" cy="62" r="34" fill="#fff" opacity=".9"/><text x="170" y="71" font-size="26" font-weight="800" text-anchor="middle" fill="var(--accent)">Br</text><rect x="220" y="34" width="70" height="46" rx="10" fill="#fff" opacity=".85"/><rect x="220" y="46" width="70" height="8" fill="var(--accent)" opacity=".6"/>',
  '<rect x="40" y="60" width="26" height="36" rx="6" fill="#fff" opacity=".6"/><rect x="74" y="40" width="26" height="56" rx="6" fill="#fff" opacity=".8"/><rect x="108" y="22" width="26" height="74" rx="6" fill="#fff"/><path d="M150 76L190 50 222 62 262 26" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="262" cy="26" r="7" fill="#f7c764"/><circle cx="270" cy="84" r="16" fill="none" stroke="#fff" stroke-width="9" opacity=".8"/>',
  '<rect x="112" y="8" width="64" height="96" rx="12" fill="#fff" opacity=".92"/><rect x="120" y="20" width="48" height="16" rx="5" fill="var(--accent)" opacity=".7"/><rect x="120" y="42" width="22" height="22" rx="5" fill="#2eb47d" opacity=".7"/><rect x="146" y="42" width="22" height="22" rx="5" fill="#e65f5a" opacity=".7"/><rect x="120" y="70" width="48" height="10" rx="5" fill="#9aa0b4" opacity=".5"/><circle cx="50" cy="40" r="14" fill="#f7c764"/><circle cx="78" cy="70" r="14" fill="#e65f5a"/><circle cx="236" cy="38" r="14" fill="#2eb47d"/><circle cx="262" cy="72" r="14" fill="#fff" opacity=".8"/>',
  '<path d="M160 12l48 16v32c0 24-20 38-48 46-28-8-48-22-48-46V28z" fill="#fff" opacity=".92"/><path d="M142 58l14 14 26-30" stroke="#2eb47d" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="64" cy="56" r="20" fill="#fff" opacity=".6"/><rect x="56" y="54" width="16" height="14" rx="3" fill="var(--accent)"/><path d="M60 54v-4a4 4 0 018 0v4" stroke="var(--accent)" stroke-width="3" fill="none"/><path d="M252 70a16 16 0 010-32 22 22 0 0142 6 13 13 0 01-2 26z" fill="#fff" opacity=".6"/>',
  '<rect x="60" y="14" width="130" height="80" rx="10" fill="#fff" opacity=".92"/><rect x="70" y="24" width="110" height="10" rx="5" fill="var(--accent)" opacity=".6"/><rect x="70" y="42" width="50" height="38" rx="6" fill="#9aa0b4" opacity=".35"/><rect x="126" y="42" width="54" height="38" rx="6" fill="#2eb47d" opacity=".45"/><rect x="110" y="94" width="30" height="8" fill="#fff" opacity=".8"/><rect x="236" y="30" width="34" height="64" rx="8" fill="#fff"/><path d="M205 62a24 24 0 0114 -22M205 76a38 38 0 0128 -38" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>',
];
const featArt = i => {
  const d = el("div", { class: "feat-art" });
  d.innerHTML = '<svg viewBox="0 0 320 112" aria-hidden="true">' + ART[i] + "</svg>";
  return d;
};
function aboutScreen(v) {
  const line = t => el("p", { style: "margin:0 0 10px" }, t);
  v.append(
    card(
      el(
        "div",
        { class: "about-head" },
        el("div", { class: "about-logo" }, "T"),
        el(
          "div",
          {},
          el("h2", { style: "margin:0" }, "Talers"),
          el("small", {}, T("Версия") + " " + APPVER)
        )
      ),
      line(T("Учёт личных финансов")),
      line("© 1917–" + Math.max(2026, new Date().getFullYear()) + " Talers")
    )
  );
  v.append(
    card(
      el("h2", {}, T("Лицензия «Что хочу, то ворочу»")),
      line(T("1. Берите, меняйте, копируйте и ворочайте как хотите.")),
      line(T("2. Разрешения спрашивать не нужно.")),
      line(T("3. Гарантий нет: что наворотили, то ваше.")),
      el("small", {}, T("Графики построены на библиотеке Chart.js, у неё своя лицензия MIT."))
    )
  );
  v.append(el("div", { class: "about-sep" }, el("span", {}, T("Возможности"))));
  FEATURES.forEach(([g, l], i) =>
    v.append(
      el(
        "div",
        { class: "card feat" },
        featArt(i),
        el("h3", {}, T(g[0])),
        el("ul", {}, ...l.map(x => el("li", {}, T(x[0]))))
      )
    )
  );
}
function generalSettings(v) {
  const opt2 = (label, value, options, on) => [el("small", {}, label), select(value, options, on)];
  v.append(
    card(
      ...opt2(
        T("Язык"),
        LANG,
        [
          ["ru", "Русский"],
          ["en", "English"],
          ["be", "Беларуская"],
        ],
        l => {
          db.lang = l;
          save();
          location.reload();
        }
      ),
      ...opt2(
        T("Формат времени"),
        db.clock || "24",
        [
          ["24", T("24 часа")],
          ["12", T("12 часов (AM/PM)")],
        ],
        x => {
          db.clock = x;
          save();
          draw();
        }
      ),
      ...opt2(
        T("Первым на главной"),
        db.homeFirst || "total",
        [
          ["total", T("Общий баланс")],
          ["month", T("Баланс месяца")],
        ],
        x => {
          db.homeFirst = x;
          save();
          draw();
        }
      ),
      ...opt2(
        T("Первый день месяца"),
        String(startDay()),
        [...Array(31)].map((x, i) => [String(i + 1), String(i + 1)]),
        x => {
          db.startDay = +x;
          S.anchor = today;
          save();
          draw();
        }
      ),
      el("small", {}, T("Если в месяце меньше дней, он начнётся в последний день."))
    )
  );
}
function calendarSettings(v) {
  v.append(
    card(
      el("small", {}, T("Записи за день")),
      select(
        db.calDay || "below",
        [
          ["below", T("Под календарём")],
          ["popup", T("Во всплывающем окне")],
        ],
        x => {
          db.calDay = x;
          save();
          draw();
        }
      ),
      ...(db.calDay == "popup"
        ? [
            el("small", {}, T("Размер окна")),
            select(
              db.dayWin == "auto" || !db.dayWin ? "auto" : "fixed",
              [
                ["auto", T("Гибкий")],
                ["fixed", T("Фиксированный")],
              ],
              x => {
                db.dayWin = x;
                save();
                draw();
              }
            ),
            el(
              "small",
              {},
              T(
                "Гибкий: высота по числу записей. Фиксированный: окно всегда одной высоты, записи прокручиваются."
              )
            ),
          ]
        : []),
      switchRow(
        T("Доход, расход, итого"),
        T("Если выключить, кнопка счетов окажется рядом с выбором счетов"),
        db.calTotals !== false,
        on => {
          db.calTotals = on;
          save();
        }
      )
    )
  );
}
function backupSettings(v) {
  v.append(
    card(
      el("button", { class: "main", onclick: exportMm }, T("Бэкап для Money Manager (.mmbak)")),
      el(
        "small",
        { style: "display:block;margin:0 4px 12px" },
        T(
          "Чтобы синхронизировать: сначала загрузите свежую копию из Money Manager («Объединить»), затем сохраните бэкап здесь и восстановите его там."
        )
      ),
      el(
        "button",
        {
          class: "sec",
          onclick: () => exportFile("talers-" + today + ".json", JSON.stringify(db)),
        },
        T("Сохранить резервную копию")
      ),
      el(
        "button",
        {
          class: "sec",
          onclick: () => (native ? native.pickFile() : notify(T("Только на телефоне"))),
        },
        T("Загрузить копию (.json или .mmbak)")
      ),
      el("small", {}, T("Операций: ") + db.tx.length)
    )
  );
}
function settingsHome(v) {
  v.append(
    section(T("Основные")),
    card(
      row("⚙️", T("Основные"), T("Язык, время, первый день месяца"), open_("general")),
      row("🎨", T("Оформление"), T("Стиль, тема, цвета, форма элементов"), open_("design"))
    )
  );
  v.append(
    section(T("Экраны и управление")),
    card(
      el("small", {}, T("Выберите экран, чтобы скрыть блоки или поменять их местами.")),
      ...Object.entries(LAYOUTS).map(([k, [n]], i) =>
        row(["🏠", "➕", "📅", "🧾", "📊", "👛"][i], n, "", open_(k))
      ),
      row("📆", T("Календарь"), T("Записи за день, окно, итоги, счета"), open_("calendar")),
      row("🧭", T("Нижнее меню"), T("Что показывать и в каком порядке"), open_("navbar")),
      row("⭐", T("Графики на главной"), T("Выбрать графики и порядок"), open_("favs")),
      row(
        "👆",
        T("Свайпы по записям"),
        T("Свайп вправо") + " / " + T("Свайп влево"),
        open_("swipe")
      )
    )
  );
  v.append(
    section(T("Счета и категории")),
    card(
      row(
        "💳",
        T("Счета и их настройки"),
        T("Переименовать, скрыть, исключить из подсчёта"),
        open_("accs")
      ),
      row(
        "💎",
        T("Капитал на экране «Счета»"),
        T("Все счета, выбранные или на конец месяца"),
        open_("capital")
      ),
      row("🗂️", T("Категории"), T("Переименовать, удалить, добавить"), open_("cats"))
    )
  );
  v.append(
    section(T("Курсы и валюты")),
    card(
      row("🪙", T("Валюты"), T("Значок, название, знаки после запятой"), open_("curs")),
      row("💱", T("Курсы для пересчёта"), T("Сколько Br за 1 единицу валюты"), open_("rates"))
    )
  );
  const guard = lockState(),
    dr = drive();
  v.append(
    section(T("Защита и данные")),
    card(
      guard
        ? row(
            "🔒",
            T("Защита входа"),
            guard.pin ? T("PIN-код включён") : T("PIN-код или биометрия"),
            open_("lock")
          )
        : null,
      row("💾", T("Резервные копии"), T("Бэкап для Money Manager, файл копии"), open_("backup")),
      dr
        ? row("☁️", T("Google Диск"), dr.account || T("Копии по расписанию"), open_("drive"))
        : null,
      window.PC || !(native && native.pcStart)
        ? null
        : row("💻", T("Компьютер"), T("Открыть записи в браузере по Wi-Fi"), open_("pc")),
      window.PC
        ? null
        : row("♻️", T("Сброс"), T("Удалить записи, настройки или всё"), open_("reset"))
    )
  );
  if (!window.PC)
    v.append(
      section(T("Помощник")),
      card(
        row(
          "💬",
          T("Помощник Claude"),
          hasKey() ? T("Ключ сохранён") : T("Добавить ключ"),
          open_("assistant")
        )
      )
    );
  v.append(
    section(T("Справка")),
    card(row("ℹ️", T("О приложении"), T("Версия, лицензия, копирайт"), open_("about")))
  );
}
Object.assign(DICT, {
  "Формат времени": ["Time format", "Фармат часу"],
  "24 часа": ["24-hour", "24 гадзіны"],
  "12 часов (AM/PM)": ["12-hour (AM/PM)", "12 гадзін (AM/PM)"],
  Календарь: ["Calendar", "Каляндар"],
  "Записи за день": ["Day's records", "Запісы за дзень"],
  "Под календарём": ["Under the calendar", "Пад каляндаром"],
  "Во всплывающем окне": ["In a pop-up window", "У ўсплывальным акне"],
  Основные: ["General", "Асноўныя"],
  "Язык, время, месяц, календарь": [
    "Language, time, month, calendar",
    "Мова, час, месяц, каляндар",
  ],
  "Стиль, тема, цвета, форма элементов": [
    "Style, theme, colours, shapes",
    "Стыль, тэма, колеры, форма элементаў",
  ],
  "Защита и данные": ["Security and data", "Абарона і даныя"],
  "Защита входа": ["Sign-in protection", "Абарона ўваходу"],
  "PIN-код включён": ["PIN is on", "PIN-код уключаны"],
  "PIN-код или биометрия": ["PIN or biometrics", "PIN-код або біяметрыя"],
  "Резервные копии": ["Backups", "Рэзервовыя копіі"],
  "Бэкап для Money Manager, файл копии": [
    "Money Manager backup, copy file",
    "Бэкап для Money Manager, файл копіі",
  ],
  "Копии по расписанию": ["Scheduled copies", "Копіі па раскладзе"],
  "Открыть записи в браузере по Wi-Fi": [
    "Open your records in a browser over Wi-Fi",
    "Адкрыць запісы ў браўзеры па Wi-Fi",
  ],
});
Object.assign(DICT, {
  "Размер окна": ["Window size", "Памер акна"],
  "Гибкий, по числу записей": ["Flexible, by number of records", "Гнуткі, па ліку запісаў"],
  "Фиксированный, записей: ": ["Fixed, records: ", "Фіксаваны, запісаў: "],
  "Фиксированное окно всегда одной высоты, лишние записи прокручиваются.": [
    "A fixed window is always the same height; extra records scroll.",
    "Фіксаванае акно заўсёды адной вышыні, лішнія запісы пракручваюцца.",
  ],
});
Object.assign(DICT, {
  Гибкий: ["Flexible", "Гнуткае"],
  Фиксированный: ["Fixed", "Фіксаванае"],
  "зап.": ["rec.", "зап."],
  "Гибкий: высота по числу записей. Фиксированный: высота на выбранное число записей, остальные прокручиваются.":
    [
      "Flexible: height follows the number of records. Fixed: height for the chosen number of records, the rest scroll.",
      "Гнуткае: вышыня па ліку запісаў. Фіксаванае: вышыня на выбраны лік запісаў, астатнія пракручваюцца.",
    ],
});
Object.assign(DICT, {
  Календарь: ["Calendar", "Каляндар"],
  "Записи за день, окно, итоги, счета": [
    "Day records, window, totals, accounts",
    "Запісы за дзень, акно, вынікі, рахункі",
  ],
  "Язык, время, первый день месяца": [
    "Language, time, first day of month",
    "Мова, час, першы дзень месяца",
  ],
  "Доход, расход, итого": ["Income, expense, total", "Даход, выдатак, вынік"],
  "Если выключить, кнопка счетов окажется рядом с выбором счетов": [
    "When off, the balances button sits next to the account picker",
    "Калі выключыць, кнопка рахункаў будзе побач з выбарам рахункаў",
  ],
  "Гибкий: высота по числу записей. Фиксированный: окно всегда одной высоты, записи прокручиваются.":
    [
      "Flexible: height follows the number of records. Fixed: the window is always the same height, records scroll.",
      "Гнуткае: вышыня па ліку запісаў. Фіксаванае: акно заўсёды адной вышыні, запісы пракручваюцца.",
    ],
});
