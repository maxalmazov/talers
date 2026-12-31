/** A record. Unknown fields travel in the `extra` column, hence the index signature. */
interface Tx {
  id: string;
  /** ISO day, YYYY-MM-DD */
  date: string;
  /** order within the day */
  t: number;
  /** INC, EXP, TRF (transfer) or ADJ (balance correction) */
  type: number;
  /** account id */
  acc: string;
  /** receiving account id, transfers only */
  to?: string;
  cat?: string;
  /** amount in the account currency, minor units */
  amt: number;
  /** amount received by the target account of a transfer */
  toAmt?: number;
  /** the same amount in Belarusian rubles, minor units */
  byn: number;
  note?: string;
  desc?: string;
  tags?: string[];
  photos?: string[];
  mark?: string;
  /** one loan payment made of two records (principal and interest): the same mark on both */
  pay?: string;
  [key: string]: any;
}

interface Account {
  id: string;
  name: string;
  /** account type, see TYPE_INFO */
  group: string;
  /** ISO currency code */
  cur: string;
  gone?: boolean;
  excluded?: boolean;
  hidden?: boolean;
  /** overdrafts and instalments: how much can be spent in all, minor units; missing: not said */
  limit?: number;
  /** what the balance of the records is: the debt with a minus (missing), or the money left to use */
  limitAs?: "left";
  /** what goes into net worth: the debt with a minus (missing), or the money left to use */
  limitCount?: "left";
  /** the balance shown: what is left of the limit, or "debt" */
  limitShow?: "debt";
  /** the usual account it is repaid from, for the forecast */
  payFrom?: string;
  /** instalment purchases, the grace period, deposit terms, holdings: see core/accountcalc.ts */
  parts?: any[];
  grace?: any;
  deposit?: any;
  hold?: any[];
  /** [day, what the holdings had gained by it], for net worth in the past */
  gains?: [string, number][];
  /** made by the app itself for debts between people (1.0.60 only) */
  people?: boolean;
  [key: string]: any;
}

interface Category {
  id: string;
  name: string;
  /** INC or EXP */
  type: number;
  /** id of the parent category (one level only) */
  parent?: string;
  icon?: string;
  ord?: number;
  gone?: boolean;
  [key: string]: any;
}

/** The global database object: three tables plus settings (any other key). */
interface Currency {
  name: string;
  /** symbol shown with amounts */
  sym: string;
  /** digits after the decimal point */
  dec: number;
  edited?: boolean;
  [key: string]: any;
}

interface Db {
  tx: Tx[];
  accounts: Account[];
  cats: Category[];
  /** currencies by ISO code */
  cur?: Record<string, Currency>;
  /** changes of this page that could not be merged; both versions are kept until the user chooses */
  conflicts?: Conflict[];
  [setting: string]: any;
}

/** A change made on the phone and on a computer at once, differently. */
interface Conflict {
  id: string;
  /** "tx" for a record, otherwise the key in Db: accounts, cats, loans, budgets... */
  kind: string;
  /** the record's id */
  tx?: string;
  /** where in the setting or list, see core/merge.ts */
  path?: string[];
  /** the version that is not in the database, null when it was deleted there */
  mine: any;
  theirs: any;
  base: any;
  at: string;
}

interface Window {
  /** the Java bridge; absent in a plain browser */
  Store?: Store;
  PC?: any;
  pcResume?: () => void;
  onPc?: (url: string, code: string) => void;
  onPcLogin?: () => void;
  onRemindersAnswer?: (granted: boolean) => void;
  goBack?: () => void;
  [key: string]: any;
}

/** Screen state: what is open and how it is filtered. Screens keep their own odd keys here too. */
interface AppState {
  tab: string;
  open: string;
  edited: string;
  more: string;
  from_tab: string;
  /** records tab: days, cal, months, totals or find */
  sub: string;
  /** the selected day, ISO */
  day: string;
  nq: string;
  /** period kind: week, month, year, all or custom */
  mode: string;
  /** a day inside the current period */
  anchor: string;
  from: string;
  to: string;
  /** account filter: one id, several ids or "" for all */
  acc: string | string[];
  kind: number;
  cat: string;
  q: string;
  chart: string;
  shown: number;
  /** the record being typed; amounts are text while typed */
  form: Record<string, any>;
  /** id of the record being edited */
  edit: string | null;
  /** open savings goal (goals tab) */
  goal?: string;
  /** open loan (loans tab) */
  loan?: string;
  /** loans tab: the whole schedule instead of the next payments */
  loanAll?: boolean;
  loanPaidAll?: boolean;
  [key: string]: any;
}
