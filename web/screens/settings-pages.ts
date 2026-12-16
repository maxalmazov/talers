import { late, provide } from "../late";
import { DICT, LANG, T } from "../i18n";
import { native } from "../core/util";
import { S, db, today } from "../core/model";
import { startDay } from "../core/period";
import { card, el, notify, open_, row, section, select, switchRow } from "../ui/dom";
import { save } from "../data/storage";
import { exportFile, exportMm } from "../data/moneymanager";
import { drive } from "../data/cloud";
import { LAYOUTS } from "./settings";

provide({
  get backupSettings() {
    return backupSettings;
  },
  get calendarSettings() {
    return calendarSettings;
  },
  get generalSettings() {
    return generalSettings;
  },
  get settingsHome() {
    return settingsHome;
  },
});

export function generalSettings(v) {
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
          late.draw();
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
          late.draw();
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
          late.draw();
        }
      ),
      el("small", {}, T("Если в месяце меньше дней, он начнётся в последний день."))
    )
  );
}
export function calendarSettings(v) {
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
          late.draw();
        }
      ),
      ...(db.calDay === "popup"
        ? [
            el("small", {}, T("Размер окна")),
            select(
              db.dayWin === "auto" || !db.dayWin ? "auto" : "fixed",
              [
                ["auto", T("Гибкий")],
                ["fixed", T("Фиксированный")],
              ],
              x => {
                db.dayWin = x;
                save();
                late.draw();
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
export function backupSettings(v) {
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
export function settingsHome(v) {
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
  const guard = late.lockState(),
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
          late.hasKey() ? T("Ключ сохранён") : T("Добавить ключ"),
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
