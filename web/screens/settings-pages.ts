import { late, provide } from "../late";
import { LANG, LANG_NAMES, T } from "../i18n";
import { native } from "../core/util";
import { S, db, today } from "../core/model";
import { startDay } from "../core/period";
import { REMIND_AT } from "../core/recurring";
import { card, el, notify, open_, row, section, select, switchRow, toast } from "../ui/dom";
import { save } from "../data/storage";
import { exportCopy, exportMm, restoreSafety } from "../data/moneymanager";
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
      ...opt2(T("Язык"), LANG, Object.entries(LANG_NAMES), l => {
        db.lang = l;
        save();
        location.reload();
      }),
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
      el("small", {}, T("Если в месяце меньше дней, он начнётся в последний день.")),
      el("small", {}, T("Время напоминаний о платежах")),
      el("input", {
        type: "time",
        ariaLabel: T("Время напоминаний о платежах"),
        value: db.remindAt || REMIND_AT,
        onchange: e => {
          db.remindAt = e.target.value || undefined;
          save();
          late.syncReminders();
        },
      }),
      el("small", {}, T("Android может показать напоминание позже, чтобы беречь заряд."))
    )
  );
  v.append(late.ratesCard());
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
/* photos are not in the copies of the records: a file of their own, on the phone only */
function photoButtons(): HTMLElement[] {
  if (!native?.exportPhotos) return [];
  const n = +native.photoCount();
  return [
    ...(n
      ? [
          el(
            "button",
            { class: "sec", onclick: () => native.exportPhotos("talers-photos-" + today + ".zip") },
            T("Сохранить фото файлом ({n})", { n })
          ),
        ]
      : []),
    el("button", { class: "sec", onclick: () => native.pickPhotos() }, T("Вернуть фото из файла")),
    el(
      "small",
      { style: "display:block;margin:0 4px 12px" },
      T(
        "На новом телефоне сначала загрузите копию записей, затем фото: фото, на которые не ссылается ни одна запись, удаляются."
      )
    ),
  ];
}
window.onPhotosBack = added => {
  toast(
    added < 0
      ? T("Не получилось прочитать фото из этого файла")
      : T("Фото возвращено: {n}", { n: added })
  );
  late.draw();
};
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
        "small",
        { style: "display:block;margin:0 4px 12px" },
        T("В файле Money Manager (.mmbak) нет кредитов, целей, лимитов и долгов.")
      ),
      el(
        "button",
        {
          class: "sec",
          onclick: exportCopy,
        },
        T("Сохранить резервную копию")
      ),
      el(
        "small",
        { style: "display:block;margin:0 4px 12px" },
        T("Полная копия (.json): всё, кроме самих фото чеков.")
      ),
      ...photoButtons(),
      native?.hasSafety?.()
        ? el(
            "button",
            { class: "sec", onclick: restoreSafety },
            T("Вернуть данные, какими они были до загрузки файла")
          )
        : null,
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
