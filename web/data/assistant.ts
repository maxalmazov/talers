import { late } from "../late";
import { LANG_IN_ENGLISH, T } from "../i18n";
import { EXP, INC, TRF, errorText, native } from "../core/util";
import {
  A,
  C,
  S,
  aname,
  balances,
  cname,
  db,
  full,
  root,
  today,
  ownBalance,
  credit,
} from "../core/model";
import { pbounds, pkey } from "../core/period";
import { catName } from "../core/categories";
import { fold } from "../ui/notes";

/* Chat with Claude. The request is made by Java, which adds the API key; this code never
   sees the key. Claude gets a short overview and asks for figures through a read-only tool,
   so sums are computed here and not guessed by the model. */
export const MODELS = [
  ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
  ["claude-haiku-5-5", "Claude Haiku 5.5"],
  ["claude-opus-5-5", "Claude Opus 5.5"],
];
export const TOOLS = [
  {
    name: "query_records",
    description:
      "Search the user's records. Returns the exact number of matches, the income, expense and transfer totals in BYN, and either groups or the newest matching records. Always use it for any figure that is not in the overview.",
    input_schema: {
      type: "object",
      properties: {
        from: { type: "string", description: "first date, YYYY-MM-DD" },
        to: { type: "string", description: "last date, YYYY-MM-DD" },
        type: { type: "string", enum: ["expense", "income", "transfer"] },
        category: {
          type: "string",
          description: "category name from the overview; a parent includes its subcategories",
        },
        account: { type: "string", description: "account name from the overview" },
        text: { type: "string", description: "part of the comment" },
        group_by: {
          type: "string",
          enum: ["none", "category", "subcategory", "account", "month", "day", "comment"],
        },
        limit: { type: "integer", description: "records or groups to return, at most 100" },
      },
    },
  },
];
export const amount_ = k => Math.round(k) / 100;
export function queryRecords(q) {
  const types = { expense: EXP, income: INC, transfer: TRF };
  let cats = null,
    accs = null;
  if (q.category) {
    cats = new Set(
      db.cats
        .filter(c => [c.name, catName(c)].some(n => fold(n) === fold(q.category)))
        .map(c => c.id)
    );
    if (!cats.size) return { error: "no such category" };
  }
  if (q.account) {
    accs = new Set(db.accounts.filter(a => fold(a.name) === fold(q.account)).map(a => a.id));
    if (!accs.size) return { error: "no such account" };
  }
  const list = db.tx.filter(
    x =>
      (!q.from || x.date >= q.from) &&
      (!q.to || x.date <= q.to) &&
      (!q.type || x.type === types[q.type]) &&
      (!cats || cats.has(x.cat) || cats.has(C[x.cat]?.parent)) &&
      (!accs || accs.has(x.acc) || accs.has(x.to)) &&
      (!q.text || fold(x.note || "").includes(fold(q.text)))
  );
  const sumOf = (l, t) => amount_(l.reduce((s, x) => (x.type === t ? s + x.byn : s), 0));
  const totals = l => ({
    count: l.length,
    expense: sumOf(l, EXP),
    income: sumOf(l, INC),
    transfer: sumOf(l, TRF),
  });
  const out: any = totals(list),
    limit = Math.min(100, Math.max(1, q.limit || 30));
  const keys = {
    category: x => (x.cat ? cname(root(x.cat)) : "-"),
    subcategory: x => (x.cat ? full(x.cat) : "-"),
    account: x => aname(x.acc),
    month: x => x.date.slice(0, 7),
    day: x => x.date,
    comment: x => x.note || "-",
  };
  if (keys[q.group_by]) {
    const m = new Map();
    for (const x of list) {
      const k = keys[q.group_by](x);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    const groups = [...m].map(([name, l]) => ({ name, ...totals(l) }));
    groups.sort(
      q.group_by === "month" || q.group_by === "day"
        ? (a, b) => b.name.localeCompare(a.name)
        : (a, b) => b.expense + b.income + b.transfer - a.expense - a.income - a.transfer
    );
    out.groups = groups.slice(0, limit);
    out.groups_total = groups.length;
  } else
    out.records = list
      .slice(-limit)
      .reverse()
      .map(x => ({
        date: x.date,
        type: ["income", "expense", "transfer", "correction"][x.type],
        amount: x.amt / 100,
        currency: A[x.acc]?.cur,
        account: aname(x.acc),
        to: x.to ? aname(x.to) : undefined,
        category: x.cat ? full(x.cat) : undefined,
        comment: x.note || undefined,
      }));
  return out;
}
export function overview() {
  const b = balances(),
    month = pkey(today),
    r = pbounds(month);
  const lim = late.budgetFor(month);
  return [
    "You are the assistant inside Talers, a personal finance app. Answer in " +
      LANG_IN_ENGLISH +
      ", briefly (the screen is a phone), in plain text without markdown.",
    "Use query_records for figures; never estimate or add up amounts from memory. You can only read the data, not change it. Amounts are in BYN unless a currency is given.",
    "Today: " + today + ". Current budget month: " + r[0] + " to " + r[1] + ".",
    "Accounts (balance): " +
      db.accounts
        .filter(a => !a.gone)
        .map(
          a =>
            a.name +
            " " +
            amount_(ownBalance(a, b[a.id])) +
            " " +
            a.cur +
            (credit(a, b[a.id])
              ? " (debt; can still use " + amount_(credit(a, b[a.id]).left) + ")"
              : "") +
            (a.excluded ? " (not in totals)" : "")
        )
        .join("; "),
    "Categories: " +
      db.cats
        .filter(c => !c.parent && !c.gone)
        .map(c => {
          const kids = db.cats.filter(k => k.parent === c.id && !k.gone);
          return (
            catName(c) +
            (c.type === INC ? " [income]" : "") +
            (kids.length ? " (" + kids.map(catName).join(", ") + ")" : "")
          );
        })
        .join("; "),
    "Budget limits this month: " +
      (Object.entries(lim)
        .map(
          ([id, v]) =>
            (id === "total" ? "total" : C[id] ? cname(id) : null) &&
            (id === "total" ? "total" : cname(id)) + " " + amount_(v)
        )
        .filter(Boolean)
        .join("; ") || "none"),
  ].join("\n");
}
export const CHAT: any = { log: [], messages: [], busy: false, request: 0 };
export const model = () => (MODELS.some(m => m[0] === db.model) ? db.model : MODELS[0][0]);
export function sendToClaude() {
  native.askClaude(
    ++CHAT.request,
    JSON.stringify({
      model: model(),
      max_tokens: 8000,
      system: overview(),
      tools: TOOLS,
      messages: CHAT.messages,
    })
  );
}
export function ask(text) {
  text = text.trim();
  if (!text || CHAT.busy) return;
  CHAT.log.push({ who: "user", text });
  CHAT.start = CHAT.messages.length;
  CHAT.messages.push({ role: "user", content: text });
  CHAT.busy = true;
  CHAT.rounds = 0;
  sendToClaude();
}
export function chatFail(text) {
  /* drop the unanswered turn so the conversation stays valid */
  CHAT.messages.length = CHAT.start;
  CHAT.busy = false;
  CHAT.log.push({ who: "error", text });
}
export function clearChat() {
  CHAT.log = [];
  CHAT.messages = [];
  CHAT.busy = false;
  CHAT.request++;
}
window.onClaude = (id, status, body) => {
  if (id !== CHAT.request || !CHAT.busy) return;
  let r: any = {};
  try {
    r = JSON.parse(body);
  } catch {
    // ignore: best effort
  }
  if (status !== 200) {
    const why =
      status === 401
        ? T("Ключ не принят. Проверьте его в настройках.")
        : status === 413
          ? T("Разговор стал слишком длинным. Начните новый.")
          : status === 429
            ? T("Слишком много запросов, подождите немного.")
            : status === 529
              ? T("Сервис перегружен, попробуйте позже.")
              : status
                ? r.error?.message || "HTTP " + status
                : T("Нет связи с сервером") + (body ? ": " + body : "");
    chatFail(why);
  } else {
    const content = r.content || [],
      text = content
        .filter(c => c.type === "text")
        .map(c => c.text)
        .join("\n")
        .trim(),
      calls = content.filter(c => c.type === "tool_use");
    if (r.stop_reason === "refusal") chatFail(text || T("Claude не стал отвечать на этот вопрос."));
    else if (r.stop_reason === "tool_use" && calls.length && CHAT.rounds++ < 8) {
      /* the reply goes back exactly as it came, then one result per call */
      CHAT.messages.push({ role: "assistant", content });
      CHAT.messages.push({
        role: "user",
        content: calls.map(c => {
          let out;
          try {
            out =
              c.name === "query_records" ? queryRecords(c.input || {}) : { error: "unknown tool" };
          } catch (e) {
            out = { error: errorText(e) };
          }
          return {
            type: "tool_result",
            tool_use_id: c.id,
            content: JSON.stringify(out),
            ...(out.error ? { is_error: true } : {}),
          };
        }),
      });
      sendToClaude();
    } else if (!text || calls.length) chatFail(T("Не получилось получить ответ, спросите короче."));
    else {
      CHAT.messages.push({ role: "assistant", content });
      CHAT.log.push({
        who: "assistant",
        text: text + (r.stop_reason === "max_tokens" ? " …" : ""),
      });
      CHAT.busy = false;
    }
  }
  if (S.tab === "chat") late.draw();
};
