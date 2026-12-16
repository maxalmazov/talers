import { provide } from "../late";
import { DICT, T } from "../i18n";
import { card, el } from "../ui/dom";

provide({
  get aboutScreen() {
    return aboutScreen;
  },
});

export const APPVER = "46.0";
/* what the app can do: [group, [lines]], each text as [ru, en, be] */
/** Group title in ru/en/be and its lines (each in ru/en/be). */
export const FEATURES: [string[], string[][]][] = [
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
export const EXTRA: [number, string[][]][] = [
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
export const ART = [
  '<rect x="40" y="18" width="170" height="20" rx="10" fill="#fff" opacity=".9"/><circle cx="52" cy="28" r="6" fill="#e65f5a"/><rect x="40" y="46" width="170" height="20" rx="10" fill="#fff" opacity=".7"/><circle cx="52" cy="56" r="6" fill="#2eb47d"/><rect x="40" y="74" width="170" height="20" rx="10" fill="#fff" opacity=".5"/><circle cx="52" cy="84" r="6" fill="#f2a93b"/><circle cx="256" cy="56" r="26" fill="#fff"/><path d="M256 44v24M244 56h24" stroke="var(--accent)" stroke-width="5" stroke-linecap="round"/>',
  '<circle cx="90" cy="62" r="34" fill="#f2a93b"/><circle cx="130" cy="52" r="34" fill="#f7c764"/><circle cx="170" cy="62" r="34" fill="#fff" opacity=".9"/><text x="170" y="71" font-size="26" font-weight="800" text-anchor="middle" fill="var(--accent)">Br</text><rect x="220" y="34" width="70" height="46" rx="10" fill="#fff" opacity=".85"/><rect x="220" y="46" width="70" height="8" fill="var(--accent)" opacity=".6"/>',
  '<rect x="40" y="60" width="26" height="36" rx="6" fill="#fff" opacity=".6"/><rect x="74" y="40" width="26" height="56" rx="6" fill="#fff" opacity=".8"/><rect x="108" y="22" width="26" height="74" rx="6" fill="#fff"/><path d="M150 76L190 50 222 62 262 26" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="262" cy="26" r="7" fill="#f7c764"/><circle cx="270" cy="84" r="16" fill="none" stroke="#fff" stroke-width="9" opacity=".8"/>',
  '<rect x="112" y="8" width="64" height="96" rx="12" fill="#fff" opacity=".92"/><rect x="120" y="20" width="48" height="16" rx="5" fill="var(--accent)" opacity=".7"/><rect x="120" y="42" width="22" height="22" rx="5" fill="#2eb47d" opacity=".7"/><rect x="146" y="42" width="22" height="22" rx="5" fill="#e65f5a" opacity=".7"/><rect x="120" y="70" width="48" height="10" rx="5" fill="#9aa0b4" opacity=".5"/><circle cx="50" cy="40" r="14" fill="#f7c764"/><circle cx="78" cy="70" r="14" fill="#e65f5a"/><circle cx="236" cy="38" r="14" fill="#2eb47d"/><circle cx="262" cy="72" r="14" fill="#fff" opacity=".8"/>',
  '<path d="M160 12l48 16v32c0 24-20 38-48 46-28-8-48-22-48-46V28z" fill="#fff" opacity=".92"/><path d="M142 58l14 14 26-30" stroke="#2eb47d" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="64" cy="56" r="20" fill="#fff" opacity=".6"/><rect x="56" y="54" width="16" height="14" rx="3" fill="var(--accent)"/><path d="M60 54v-4a4 4 0 018 0v4" stroke="var(--accent)" stroke-width="3" fill="none"/><path d="M252 70a16 16 0 010-32 22 22 0 0142 6 13 13 0 01-2 26z" fill="#fff" opacity=".6"/>',
  '<rect x="60" y="14" width="130" height="80" rx="10" fill="#fff" opacity=".92"/><rect x="70" y="24" width="110" height="10" rx="5" fill="var(--accent)" opacity=".6"/><rect x="70" y="42" width="50" height="38" rx="6" fill="#9aa0b4" opacity=".35"/><rect x="126" y="42" width="54" height="38" rx="6" fill="#2eb47d" opacity=".45"/><rect x="110" y="94" width="30" height="8" fill="#fff" opacity=".8"/><rect x="236" y="30" width="34" height="64" rx="8" fill="#fff"/><path d="M205 62a24 24 0 0114 -22M205 76a38 38 0 0128 -38" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>',
];
export const featArt = i => {
  const d = el("div", { class: "feat-art" });
  d.innerHTML = '<svg viewBox="0 0 320 112" aria-hidden="true">' + ART[i] + "</svg>";
  return d;
};
export function aboutScreen(v) {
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
