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
interface Db {
  tx: Tx[];
  accounts: Account[];
  cats: Category[];
  [setting: string]: any;
}

interface Window {
  Store: any;
  PC?: any;
  pcResume?: () => void;
  onPc?: (url: string, code: string) => void;
  [key: string]: any;
}
