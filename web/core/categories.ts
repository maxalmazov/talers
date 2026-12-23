import { provide } from "../late";
import { CAT_TR, LANG } from "../i18n";
import { C, db, root } from "./model";

provide({
  get catName() {
    return catName;
  },
});
export function catName(c) {
  if (!c) return "";
  return (c.tr && c.tr[LANG]) || autoName(c);
}
export function autoName(c, lang: string = LANG) {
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
export const emoji = (id): string => {
  if (C[id] && C[id].icon) return C[id].icon;
  for (const k of [id, root(id)]) {
    const n = (C[k] ? C[k].name : "").toLowerCase(),
      m = EMOJI.find(e => (e[0] as RegExp).test(n));
    if (m) return m[1] as string;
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
