import { provide } from "../late";
import { N, T } from "../i18n";
import { card, el } from "../ui/dom";

provide({
  get aboutScreen() {
    return aboutScreen;
  },
});

/** From package.json, put in by build-web.mjs. */
export const APPVER = __VERSION__;
/* what the app can do: [group, [lines]], each text as [ru, en, be] */
/** Group title in ru/en/be and its lines (each in ru/en/be). */
/** Feature groups for the About screen: title and lines, in Russian; translations in i18n. */
export const FEATURES: [string, string[]][] = [
  [
    N("Записи"),
    [
      N("Расходы, доходы, переводы между счетами и корректировка баланса"),
      N("Категории с подкатегориями, свой порядок, значки и переименование"),
      N("Комментарий с подсказками, описание, теги и фото чека"),
      N("Калькулятор прямо в поле суммы"),
      N("Закладки, поиск, свайпы по записям с действиями на выбор"),
      N("Календарь, итоги, месяцы и записи по дням"),
      N("Похожие комментарии списком, пока печатаете, и кнопка очистки у каждого поля"),
      N("Окно дня в календаре: гибкое или фиксированное, свайп между днями и месяцами"),
      N("Итоги и счета над календарём можно скрыть, счета выбирать сразу несколько"),
    ],
  ],
  [
    N("Счета и деньги"),
    [
      N("Группы счетов, скрытые счета, счета вне итогов"),
      N("Капитал: по всем счетам, по выбранным или по месяцам"),
      N("Любые валюты со своим значком и курсом, курсы НБРБ, БСБ и МТБ"),
      N("Бюджет на месяц, по категориям и общий, с гибким планом покупок"),
      N(
        "Цели накоплений: сумма, срок, сколько откладывать в месяц, прогноз; деньги на счёте делятся между целями без двойного счёта"
      ),
      N(
        "Кредиты: график платежей, аннуитет и дифференцированный, плавающая ставка, сверка с фактическими платежами"
      ),
      N(
        "Кредиты: закрытие с итогами плана и факта, штрафы, досрочное погашение в счёт следующих платежей"
      ),
      N("Рассрочки по месяцам, льготный период, доход вкладов и прибыль вложений"),
      N("Долги людям: кто, сколько и до какого числа"),
      N(
        "Досрочное погашение: регулярные и разовые доплаты, сравнение сценариев и сэкономленных процентов"
      ),
      N(
        "Регулярные платежи: зарплата, аренда, подписки; календарь платежей, оплата в одно касание, напоминания"
      ),
      N("Прогноз балансов по счетам на 7, 30, 90 дней или до даты с предупреждением о минусе"),
      N("Фильтр записей по нескольким счетам сразу"),
      N("Все суммы пересчитываются в белорусские рубли по вашим курсам"),
    ],
  ],
  [
    N("Графики"),
    [
      N("Несколько десятков готовых графиков: по категориям, счетам, дням, времени, комментариям"),
      N("Конструктор своих графиков по любым параметрам"),
      N("Избранные графики на главном экране"),
      N("Описание под каждым графиком и подсказки по дням"),
    ],
  ],
  [
    N("Главный экран и оформление"),
    [
      N("Виджеты главного экрана: порядок, состав, свои настройки у каждого"),
      N("Нижнее меню по вашему выбору, скрытие сумм одной кнопкой"),
      N("Тринадцать стилей оформления, светлая, тёмная и чёрная темы, свои цвета"),
      N("Русский, English и беларуская мова, формат времени 12 или 24 часа"),
      N("Первый день месяца любой от 1 до 31, выбор месяца на главной"),
      N("Все экраны настраиваются: блоки можно скрывать и менять местами"),
    ],
  ],
  [
    N("Данные и защита"),
    [
      N("Загрузка данных из Money Manager и бэкап обратно в его формате"),
      N("Резервная копия в файл и копии по расписанию на Google Диск, только в свою папку"),
      N("Вход по PIN-коду или биометрии, сброс PIN через блокировку телефона"),
      N("Данные хранятся только на телефоне, в базе SQLite"),
      N("Сброс: только записи, только настройки или всё сразу"),
    ],
  ],
  [
    N("Компьютер и помощник"),
    [
      N(
        "Подключение с компьютера по Wi-Fi: таблицы, графики, фильтры и свои настройки, работает в фоне"
      ),
      N("Чат с Claude по вашему ключу API, ключ хранится зашифрованным"),
      N("Подключение живёт в фоне, пока вы сами его не отключите"),
      N("Отдельные стиль и настройки только для компьютера"),
      N("Защищённое соединение с компьютером по HTTPS"),
      N(
        "Телефон и компьютер одновременно: изменения видны на обоих, а спорные версии сохраняются для выбора"
      ),
      N("Ввод записей с клавиатуры, правка в таблице, массовые действия и поиск по Ctrl+K"),
    ],
  ],
];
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
        el("h3", {}, T(g)),
        el("ul", {}, ...l.map(x => el("li", {}, T(x))))
      )
    )
  );
}
