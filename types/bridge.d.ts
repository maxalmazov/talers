/**
 * The Java side as the page sees it: Bridge.java's @JavascriptInterface methods on the phone,
 * assets/pc/bridge.js over HTTP on a computer (a subset there; PcApi.java lists it). Methods the
 * phone does not have on every version are optional. Generated from Bridge.java; keep in step.
 */
interface Store {
  lang(): string;
  /** The settings of looks as stored JSON texts, readable while locked. */
  look?(): string;
  dbLoad(): string;
  /** {"ok", "rev"} as JSON; ok is false when the change was made on data that is not current. "" on failure. */
  dbWrite(delta: string): string;
  /** the database's revision */
  dbRev(): string;
  /** what changed after a revision, as JSON: see FinanceDb.since */
  dbSince(rev: string): string;
  dbReset(): void;
  compact(): void;
  forget(everything: boolean): void;
  oldData(): string;
  oldSave(s: string): boolean;
  oldDataDone(): void;
  /** puts data that cannot be read aside; an empty database then takes writes */
  dbSetAside(): boolean;
  saveDamaged(): boolean;
  setSql(s: string): void;
  pending(): string;
  hasBase(): boolean;
  baseRows(): string;
  keepBase(): void;
  /** the records as they were before a file replaced them */
  keepSafety(json: string): boolean;
  hasSafety(): boolean;
  readSafety(): string;
  exportBackup(name: string, ops: string): void;
  pcStart(title: string, text: string, stop: string, entered: string, secure: boolean): void;
  pcStatus(): string;
  pcStop(): void;
  pickFile(): void;
  photoCount?(): string;
  missingPhotos?(names: string): string;
  exportPhotos?(name: string): void;
  pickPhotos?(): void;
  exportFile(name: string, text: string): void;
  fetchRates(key: string): void;
  openUrl(url: string): void;
  setApiKey(key: string): boolean;
  apiKeyHint(): string;
  clearApiKey(): void;
  askClaude(id: number, body: string): void;
  addPhoto(source: string): void;
  photo(name: string): string;
  prunePhotos(names: string): void;
  draft?(): string;
  keepDraft?(text: string): void;
  driveStatus(): string;
  driveConnect(): void;
  driveDisconnect(): void;
  driveEvery(days: number): void;
  driveStage(json: string, ops: string, withMmbak: boolean): string;
  driveNow(): void;
  driveList(): void;
  driveRestore(id: string): void;
  /* the computer's page only: the same calls without waiting for the network */
  dbSend?(delta: string): Promise<string>;
  dbRevLater?(): Promise<string>;
  dbSinceLater?(rev: string): Promise<string>;
  photoLater?(name: string): Promise<string>;
  login?(code: string): Promise<boolean>;
  logout?(): Promise<void>;
  lockNow?(): void;
  lockStatus(): string;
  lockSet(pin: string): void;
  lockCheck(pin: string): string;
  lockUnlock(pin: string): string;
  lockRemove(pin: string): void;
  lockBio(on: boolean, title: string, cancel: string): void;
  lockPrompt(title: string, usePin: string): void;
  lockRecover(title: string, text: string): void;
  setBars(dark: boolean): void;
  setBack(color: string, dark: boolean): void;
  setZoom(percent: number): void;
  remindersSet?(json: string): string;
  remindersAllowed?(ask: boolean): boolean;
}
