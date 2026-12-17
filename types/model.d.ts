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
  [setting: string]: any;
}

interface Window {
  /** the Java bridge; absent in a plain browser */
  Store?: Store;
  PC?: any;
  pcResume?: () => void;
  onPc?: (url: string, code: string) => void;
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
