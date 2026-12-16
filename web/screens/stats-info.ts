import { provide } from "../late";
import { T } from "../i18n";
import { el } from "../ui/dom";

provide({
  get CHART_INFO() {
    return CHART_INFO;
  },
  get aboutChart() {
    return aboutChart;
  },
});

export const CHART_INFO: Record<string, string[]> = {
  donut: [
    "Круг расходов, разделённый по категориям: чем больше сектор, тем большая доля денег туда ушла. Если один-два сектора занимают больше половины, экономить стоит начинать с них.",
    "A ring split by category: the bigger the slice, the larger share of money went there. If one or two slices take over half, start saving there.",
    "Кола расходаў па катэгорыях: чым большы сектар, тым большая доля грошай пайшла туды. Калі адзін-два сектары займаюць больш за палову, пачынайце эканоміць з іх.",
  ],
  bars: [
    "Категории, выстроенные от самой дорогой к самой дешёвой. Видно, что на первом месте и насколько оно отрывается от остальных.",
    "Categories from the most expensive to the cheapest. It shows what comes first and how far ahead it is.",
    "Катэгорыі ад самай дарагой да самай таннай. Відаць, што на першым месцы і наколькі яно адрываецца.",
  ],
  subcats: [
    "Рейтинг по подкатегориям, без объединения в большие группы. Помогает найти конкретную статью, например пиво внутри алкоголя.",
    "A ranking by subcategory, not merged into big groups. Helps to find the exact item, such as beer within alcohol.",
    "Рэйтынг па падкатэгорыях. Дапамагае знайсці канкрэтны артыкул, напрыклад піва ўнутры алкаголю.",
  ],
  tree: [
    "Каждая категория — плитка, площадь которой равна сумме. Одним взглядом видно, что занимает бюджет.",
    "Each category is a tile whose area equals the amount. You see at a glance what fills the budget.",
    "Кожная катэгорыя — плітка, плошча якой роўная суме. Адразу відаць, што займае бюджэт.",
  ],
  catchange: [
    "Насколько расходы по каждой категории изменились против прошлого такого же периода. Рост показывает, где траты ускорились, снижение — где удалось сэкономить.",
    "How each category changed against the previous period of the same length. Growth shows where spending sped up, a drop shows where you saved.",
    "Наколькі змяніліся расходы па катэгорыях супраць мінулага перыяду. Рост — дзе траты паскорыліся, зніжэнне — дзе ўдалося зэканоміць.",
  ],
  budget: [
    "Сравнивает лимит и фактические траты по категориям. Если факт выше лимита, это перерасход: урежьте траты или пересмотрите лимит.",
    "Compares the limit with actual spending per category. Above the limit means overspending: cut back or revise the limit.",
    "Параўноўвае ліміт і фактычныя траты. Калі факт вышэйшы, гэта перарасход: скараціце траты або перагледзьце ліміт.",
  ],
  catavg: [
    "Средняя сумма одной покупки в категории. Высокий чек — редкие крупные траты, низкий — частые мелкие.",
    "The average size of one purchase in a category. High means rare large spending, low means frequent small ones.",
    "Сярэдняя сума адной пакупкі. Высокі чэк — рэдкія буйныя траты, нізкі — частыя дробныя.",
  ],
  catcount: [
    "Сколько раз вы платили в каждой категории. Много мелких покупок часто незаметно складываются в большую сумму.",
    "How many times you paid in each category. Many small purchases quietly add up to a large sum.",
    "Колькі разоў вы плацілі ў кожнай катэгорыі. Шмат дробных пакупак непрыкметна складаюцца ў вялікую суму.",
  ],
  pareto: [
    "Категории идут слева направо от самой крупной, а линия показывает, какую долю расходов они набирают вместе. Всё, что левее отметки 80%, решает результат: экономить стоит там.",
    "Categories run from the largest, and the line shows what share of spending they reach together. Those left of the 80% mark decide the result: save there.",
    "Катэгорыі ідуць ад самай буйной, а лінія паказвае, якую долю расходаў яны набіраюць разам. Усё лявей за 80% вырашае вынік.",
  ],
  polar: [
    "Категории по кругу: длина лепестка показывает сумму. Удобно, чтобы увидеть перекос в одну сторону.",
    "Categories around a circle: petal length is the amount. Handy for seeing a lean to one side.",
    "Катэгорыі па крузе: даўжыня пялёстка паказвае суму. Зручна, каб убачыць перакос.",
  ],
  flow: [
    "Доходы и расходы рядом по каждому периоду. Если столбец расходов выше, в этом периоде вы тратили запасы или брали в долг.",
    "Income and expenses side by side for each period. A taller expense bar means you used savings or borrowed then.",
    "Даходы і расходы побач па кожным перыядзе. Калі расход вышэйшы, вы трацілі запасы або пазычалі.",
  ],
  trend: [
    "Как меняется сумма во времени. Линия вверх — траты растут, вниз — сокращаются; одиночный пик обычно означает крупную покупку.",
    "How the amount changes over time. Up means spending grows, down means it shrinks; a lone spike is usually a big purchase.",
    "Як мяняецца сума з часам. Лінія ўверх — траты растуць, уніз — скарачаюцца; адзіночны пік — буйная пакупка.",
  ],
  net: [
    "Доход минус расход по периодам. Выше нуля — удалось отложить, ниже нуля — потрачено больше, чем получено.",
    "Income minus expenses by period. Above zero you saved, below zero you spent more than you received.",
    "Даход мінус расход. Вышэй за нуль — удалося адкласці, ніжэй — патрачана больш, чым атрымана.",
  ],
  stack: [
    "Каждый столбец — все расходы периода, цвета — категории. Видно, из-за чего период получился дорогим.",
    "Each bar is all spending in a period, colours are categories. You see why a period was expensive.",
    "Кожны слупок — усе расходы перыяду, колеры — катэгорыі. Відаць, чаму перыяд выйшаў дарагім.",
  ],
  share: [
    "Доли категорий в процентах от расходов каждого периода. Показывает, как меняются привычки независимо от общей суммы.",
    "Category shares as a percentage of each period. Shows how habits change regardless of the total.",
    "Долі катэгорый у працэнтах. Паказвае, як мяняюцца звычкі незалежна ад агульнай сумы.",
  ],
  cum: [
    "Расходы, складываемые день за днём, против прошлого периода. Если текущая линия выше прошлой, вы тратите быстрее.",
    "Spending added up day by day, against the previous period. A current line above the old one means you spend faster.",
    "Расходы, што назапашваюцца, супраць мінулага перыяду. Калі цяперашняя лінія вышэйшая, вы траціце хутчэй.",
  ],
  years: [
    "Одни и те же месяцы разных лет. Помогает увидеть сезонность: отпуск, подарки, подготовку к школе.",
    "The same months in different years. Helps to see seasons: holidays, gifts, back to school.",
    "Адны і тыя ж месяцы розных гадоў. Дапамагае ўбачыць сезоннасць.",
  ],
  rate: [
    "Какой процент дохода остаётся после расходов. 20% и выше — хороший запас; отрицательное значение — расходы больше дохода.",
    "What percentage of income is left after expenses. 20% or more is a good margin; negative means expenses exceed income.",
    "Які працэнт даходу застаецца пасля расходаў. 20% і больш — добры запас; адмоўнае — расходы большыя за даход.",
  ],
  avg: [
    "Расходы, усреднённые по соседним периодам: случайные скачки сглажены. Показывает настоящее направление.",
    "Spending averaged over neighbouring periods, so random spikes are smoothed. Shows the real direction.",
    "Расходы, усярэдненыя па суседніх перыядах. Паказвае сапраўдны кірунак.",
  ],
  count: [
    "Сколько операций было в каждом периоде. Рост при той же сумме означает больше мелких покупок.",
    "How many operations each period had. More of them for the same total means more small purchases.",
    "Колькі аперацый было ў кожным перыядзе. Больш пры той жа суме — больш дробных пакупак.",
  ],
  table: [
    "Доход, расход и разница за каждый отрезок периода списком, без рисунка. Для точной сверки.",
    "Income, expenses and the difference for each part of the period as a list. For exact checking.",
    "Даход, расход і розніца за кожны адрэзак спісам. Для дакладнай зверкі.",
  ],
  days: [
    "Сумма за каждый день периода. Высокие столбцы — дни крупных трат.",
    "The total for every day of the period. Tall bars are days of big spending.",
    "Сума за кожны дзень перыяду. Высокія слупкі — дні буйных трат.",
  ],
  heat: [
    "Год по дням: чем насыщеннее клетка, тем больше потрачено. Видны дорогие недели и дни без трат.",
    "A year by days: the stronger the colour of a cell, the more was spent. Shows expensive weeks and no-spend days.",
    "Год па днях: чым ярчэйшая клетка, тым больш патрачана.",
  ],
  topdays: [
    "Самые дорогие дни периода. Стоит проверить, были ли эти траты запланированы.",
    "The most expensive days of the period. Check whether that spending was planned.",
    "Самыя дарагія дні перыяду. Праверце, ці былі гэтыя траты запланаваны.",
  ],
  weekday: [
    "Суммы по дням недели. Пик в выходные обычно означает кафе, развлечения и импульсные покупки.",
    "Totals by weekday. A weekend peak usually means cafés, fun and impulse buys.",
    "Сумы па днях тыдня. Пік у выхадныя — звычайна кавярні і імпульсныя пакупкі.",
  ],
  wdavg: [
    "Средняя трата в конкретный день недели. Честнее суммы: учитывает, сколько таких дней было.",
    "Average spending on each weekday. Fairer than totals because it accounts for how many such days there were.",
    "Сярэдняя трата ў пэўны дзень тыдня. Улічвае, колькі такіх дзён было.",
  ],
  wdcat: [
    "Что именно вы покупаете в разные дни недели. Цвета — категории.",
    "What you buy on different weekdays. Colours are categories.",
    "Што вы купляеце ў розныя дні тыдня. Колеры — катэгорыі.",
  ],
  radar: [
    "Форма недели: чем дальше точка от центра, тем дороже этот день.",
    "The shape of your week: the further a point from the centre, the costlier that day.",
    "Форма тыдня: чым далей пункт ад цэнтра, тым даражэйшы дзень.",
  ],
  monthday: [
    "Траты по числам месяца. Всплески после зарплаты и даты регулярных платежей.",
    "Spending by day of month. Shows jumps after payday and dates of regular payments.",
    "Траты па датах месяца. Усплёскі пасля зарплаты і даты рэгулярных плацяжоў.",
  ],
  hours: [
    "В какое время суток добавлены записи. Отражает время ввода, а не всегда время покупки.",
    "The time of day records were added. It reflects entry time, not always purchase time.",
    "У які час сутак дададзены запісы. Гэта час уводу, а не заўсёды час пакупкі.",
  ],
  balance: [
    "Все ваши деньги минус долги на каждую дату. Линия вверх — вы богатеете; ниже нуля — долги больше денег. Счета, исключённые из подсчёта, не входят.",
    "All your money minus debts on each date. Up means you are getting richer; below zero means debts exceed money. Excluded accounts are left out.",
    "Усе грошы мінус даўгі на кожную дату. Лінія ўверх — вы багацееце; ніжэй за нуль — даўгі большыя за грошы. Выключаныя рахункі не ўваходзяць.",
  ],
  accbal: [
    "Остаток каждого счёта отдельно. Видно, где копятся деньги и какие долги уменьшаются.",
    "The balance of each account. Shows where money piles up and which debts shrink.",
    "Астатак кожнага рахунку. Відаць, дзе збіраюцца грошы і якія даўгі змяншаюцца.",
  ],
  accounts: [
    "С каких счетов и карт вы платите чаще всего.",
    "Which accounts and cards you pay from most.",
    "З якіх рахункаў і картак вы плаціце найбольш.",
  ],
  acccat: [
    "На что идут деньги с каждого счёта.",
    "What the money from each account goes on.",
    "На што ідуць грошы з кожнага рахунку.",
  ],
  accflow: [
    "Поступления и расходы по каждому счёту. Счёт, где расход больше прихода, пополняется переводами.",
    "Money in and out per account. An account spending more than it receives is topped up by transfers.",
    "Прыход і расход па кожным рахунку. Калі расход большы, рахунак папаўняецца пераводамі.",
  ],
  acctime: [
    "Расходы по периодам с разбивкой по счетам. Показывает, как менялся способ оплаты.",
    "Spending by period split by account. Shows how your way of paying changed.",
    "Расходы па перыядах з падзелам па рахунках.",
  ],
  acctrans: [
    "Переводы между своими счетами. Это не расходы: деньги просто переехали. Платежи по кредиту и рассрочке тоже здесь.",
    "Transfers between your own accounts. Not expenses: money just moved. Loan and instalment payments are here too.",
    "Пераводы паміж сваімі рахункамі. Гэта не расходы. Плацяжы па крэдыце і растэрміноўцы таксама тут.",
  ],
  notes: [
    "Комментарии, на которые ушло больше всего денег: магазины, услуги, конкретные вещи.",
    "Comments that took the most money: shops, services, specific things.",
    "Каментарыі, на якія пайшло найбольш грошай: крамы, паслугі, рэчы.",
  ],
  notecount: [
    "Самые повторяющиеся покупки по комментариям. Это привычки, которые проще всего изменить.",
    "The most repeated purchases by comment. These habits are the easiest to change.",
    "Пакупкі, што паўтараюцца часцей за ўсё. Гэтыя звычкі прасцей за ўсё змяніць.",
  ],
  notetime: [
    "Как менялись траты по главным комментариям во времени.",
    "How spending on the main comments changed over time.",
    "Як мяняліся траты па галоўных каментарыях.",
  ],
  notecat: [
    "Что скрывается внутри категорий: какие комментарии составляют сумму.",
    "What is inside categories: which comments make up the total.",
    "Што ўнутры катэгорый: якія каментарыі складаюць суму.",
  ],
  top: [
    "Тридцать самых крупных операций периода. Обычно именно они объясняют дорогой месяц.",
    "The thirty largest operations of the period. They usually explain an expensive month.",
    "Трыццаць самых буйных аперацый. Звычайна яны тлумачаць дарагі месяц.",
  ],
};
export const aboutChart = text =>
  el(
    "div",
    { class: "card about" },
    el("h2", {}, "💡 " + T("Что показывает этот график")),
    el("div", {}, text)
  );
/* loan: transfers to the debt account are principal, one expense category is interest */
