import { provide } from "../late";
import { LANG } from "../i18n";
import { C, db, root } from "./model";

provide({
  get catName() {
    return catName;
  },
});

/* ===== Category names in the chosen language. Stored names stay as they are, so the Money Manager backup is unchanged ===== */
export const CAT_TR = {
  salary: ["Зарплата", "Salary", "Заробак"],
  alimony: ["Алименты", "Alimony", "Аліменты"],
  "unofficial revenue": ["Подработка", "Side income", "Падпрацоўка"],
  food: ["Еда", "Food", "Ежа"],
  "food/food": ["Продукты", "Groceries", "Прадукты"],
  "food on work": ["Обеды на работе", "Work lunches", "Абеды на працы"],
  "eating out": ["Перекусы вне дома", "Eating out", "Перакусы па-за домам"],
  entertainment: ["Досуг", "Fun", "Забавы"],
  walk: ["Прогулки", "Walks", "Прагулкі"],
  restaurant: ["Рестораны", "Restaurants", "Рэстараны"],
  cinema: ["Кино", "Cinema", "Кіно"],
  "different things": ["Разное", "Misc", "Рознае"],
  "home restaurant": ["Доставка домой", "Delivery", "Дастаўка дадому"],
  activity: ["Активный отдых", "Activities", "Актыўны адпачынак"],
  transport: ["Транспорт", "Transport", "Транспарт"],
  "travel card": ["Проездной", "Travel pass", "Праязны"],
  ticket: ["Билеты", "Tickets", "Квіткі"],
  taxi: ["Такси", "Taxi", "Таксі"],
  marshrutki: ["Маршрутки", "Minibuses", "Маршруткі"],
  sharing: ["Шеринг", "Sharing", "Шэрынг"],
  travel: ["Путешествия", "Travel", "Падарожжы"],
  road: ["Дорога", "On the road", "Дарога"],
  hotel: ["Отели", "Hotels", "Гатэлі"],
  trip: ["Поездки", "Trips", "Паездкі"],
  visa: ["Визы", "Visas", "Візы"],
  household: ["Дом", "Home", "Дом"],
  repair: ["Ремонт", "Repairs", "Рамонт"],
  "household expenses": ["Бытовые расходы", "Household", "Побытавыя выдаткі"],
  "interior items": ["Интерьер", "Decor", "Інтэр'ер"],
  toiletries: ["Бытовая химия", "Toiletries", "Побытавая хімія"],
  junk: ["Мелочи", "Odds and ends", "Драбяза"],
  tools: ["Инструменты", "Tools", "Інструменты"],
  "household/items": ["Вещи для дома", "Homeware", "Рэчы для дому"],
  "household petrol": ["Топливо для дома", "Home fuel", "Паліва для дому"],
  "house taxes": ["Налог на жильё", "Property tax", "Падатак на жыллё"],
  clothing: ["Одежда и обувь", "Style", "Адзенне і абутак"],
  "clothing/clothing": ["Одежда", "Clothes", "Адзенне"],
  shoes: ["Обувь", "Shoes", "Абутак"],
  "health & fitness": ["Здоровье и спорт", "Wellness", "Здароўе і спорт"],
  cosmetics: ["Уход и косметика", "Beauty", "Догляд і касметыка"],
  hairdresser: ["Парикмахер", "Hair", "Цырульнік"],
  sauna: ["Сауна", "Sauna", "Саўна"],
  medicine: ["Аптека и врачи", "Health", "Аптэка і лекары"],
  "sport items": ["Спорттовары", "Sports gear", "Спарттавары"],
  sport: ["Спорт", "Sport", "Спорт"],
  education: ["Обучение", "Learning", "Навучанне"],
  english: ["Английский", "English", "Англійская"],
  children: ["Дети", "Kids", "Дзеці"],
  books: ["Книги", "Books", "Кнігі"],
  cources: ["Курсы", "Courses", "Курсы"],
  gift: ["Подарки", "Gifts", "Падарункі"],
  other: ["Прочее", "Other", "Іншае"],
  pets: ["Питомцы", "Pets", "Гадаванцы"],
  alcohol: ["Алкоголь", "Drinks", "Алкаголь"],
  beer: ["Пиво", "Beer", "Піва"],
  wine: ["Вино", "Wine", "Віно"],
  "whiskey & cognac & tequila": ["Крепкие напитки", "Spirits", "Моцныя напоі"],
  tobacco: ["Табак", "Tobacco", "Тытунь"],
  rent: ["Жильё и связь", "Bills", "Жыллё і сувязь"],
  "mobile phone": ["Мобильная связь", "Mobile", "Мабільная сувязь"],
  internet: ["Интернет", "Internet", "Інтэрнэт"],
  "electric power": ["Электричество", "Electricity", "Электрычнасць"],
  "flat rent": ["Квартплата", "Rent", "Кватэрная плата"],
  "school (kindergarten)": ["Школа и садик", "School", "Школа і садок"],
  gas: ["Газ", "Gas", "Газ"],
  car: ["Авто", "Car", "Аўто"],
  service: ["Сервис и ТО", "Service", "Сэрвіс і ТА"],
  "car/items": ["Автотовары", "Car supplies", "Аўтатавары"],
  petrol: ["Топливо", "Fuel", "Паліва"],
  paperwork: ["Документы", "Paperwork", "Дакументы"],
  insurance: ["Страховка", "Insurance", "Страхоўка"],
  parking: ["Парковка", "Parking", "Паркоўка"],
  fine: ["Штрафы", "Fines", "Штрафы"],
  "car taxes": ["Налоги на авто", "Car taxes", "Падаткі на аўто"],
  stolen: ["Украдено", "Stolen", "Скрадзена"],
  "personal money": ["Личные деньги", "Pocket money", "Асабістыя грошы"],
  "big purchase": ["Крупные покупки", "Big buys", "Буйныя пакупкі"],
  reconstruction: ["Стройка", "Renovation", "Будоўля"],
  "bank commission": ["Комиссии банка", "Bank fees", "Камісіі банка"],
};
export function catName(c) {
  if (!c) return "";
  return (c.tr && c.tr[LANG]) || autoName(c);
}
export function autoName(c, lang = LANG) {
  const k = c.name.trim().toLowerCase(),
    p = c.parent && C && C[c.parent];
  const t = (p && CAT_TR[p.name.trim().toLowerCase() + "/" + k]) || CAT_TR[k];
  return t ? t[lang === "en" ? 1 : lang === "be" ? 2 : 0] : c.name;
}
export const EMOJI = [
  [/sex/, "❤️"],
  [/salary|зарпл/, "💼"],
  [/alimony/, "🤝"],
  [/revenue|доход/, "💰"],
  [/restaurant|eating|кафе/, "🍽️"],
  [/food|продукт/, "🛒"],
  [/tobacco/, "🚬"],
  [/beer/, "🍺"],
  [/wine/, "🍷"],
  [/alcohol|whisk/, "🥃"],
  [/petrol|gas/, "⛽"],
  [/parking/, "🅿️"],
  [/taxi/, "🚕"],
  [/marsh|transport|ticket|travel card|транспорт/, "🚌"],
  [/car|sharing|service|fine|insurance/, "🚗"],
  [/visa/, "🛂"],
  [/hotel/, "🏨"],
  [/road/, "🛣️"],
  [/travel|trip/, "✈️"],
  [/reconstruction|repair|tools/, "🛠️"],
  [/toilet/, "🧴"],
  [/rent|жиль/, "🔑"],
  [/house|interior/, "🏠"],
  [/internet/, "🌐"],
  [/phone|communic|связь/, "📱"],
  [/electric/, "💡"],
  [/school|english|cource|educat|book|develop/, "📚"],
  [/child/, "🧸"],
  [/medic|health|hospital|здоров/, "💊"],
  [/sport|skat|fitness/, "🏃"],
  [/sauna/, "🧖"],
  [/cinema/, "🎬"],
  [/walk|park|activity/, "🌳"],
  [/entertain|развлеч/, "🎉"],
  [/cloth|shoes|одежд/, "👕"],
  [/hair|beauty|cosmet|makeup/, "💇"],
  [/pet|cat|hamster/, "🐾"],
  [/gift|подар/, "🎁"],
  [/bank/, "🏦"],
  [/stolen/, "🕵️"],
  [/purchase/, "🛍️"],
  [/money/, "💵"],
  [/junk|items|thing/, "📦"],
];
export const emoji = id => {
  if (C[id] && C[id].icon) return C[id].icon;
  for (const k of [id, root(id)]) {
    const n = (C[k] ? C[k].name : "").toLowerCase(),
      m = EMOJI.find(e => (e[0] as RegExp).test(n));
    if (m) return m[1];
  }
  return "🏷️";
};
/* ===== Category tree, account tiles, favourite charts, swipes ===== */
export const byName = (a, b) => a.name.localeCompare(b.name);
/* the user's order wins once they have arranged a group; otherwise the screen's usual one */
export const manualOrdered = (list: any[], fallback: (a: any, b: any) => number = () => 0) =>
  list
    .slice()
    .sort(
      list.some(c => c.ord != null)
        ? (a, b) => (a.ord ?? 1e9) - (b.ord ?? 1e9) || fallback(a, b)
        : fallback
    );
/* the order of categories in every list: the user's own, by name, by use or by amount */
export let rankKey = "",
  rank = {};
export const ranks = mode => {
  const key = mode + "|" + db.tx.length + "|" + (db.tx.length ? db.tx[db.tx.length - 1].id : "");
  if (key !== rankKey) {
    rankKey = key;
    rank = {};
    for (const x of db.tx) {
      if (!x.cat) continue;
      const w = mode === "amount" ? Math.abs(x.byn) : 1,
        r = root(x.cat);
      rank[x.cat] = (rank[x.cat] || 0) + w;
      if (r !== x.cat) rank[r] = (rank[r] || 0) + w;
    }
  }
  return rank;
};
export const ordered = (list: any[], fallback: (a: any, b: any) => number = () => 0) => {
  const m = db.catSort || "manual";
  if (m === "name") return list.slice().sort(byName);
  if (m === "usage" || m === "amount") {
    const r = ranks(m);
    return list.slice().sort((a, b) => (r[b.id] || 0) - (r[a.id] || 0) || byName(a, b));
  }
  return manualOrdered(list, fallback);
};
export const catsOf = type => db.cats.filter(c => c.type === type && !c.gone);
