/**
 * The Java side as the page sees it: Bridge.java's @JavascriptInterface methods on the phone,
 * assets/pc/bridge.js over HTTP on a computer (a subset there; PcApi.java lists it). Methods the
 * phone does not have on every version are optional. Generated from Bridge.java; keep in step.
 */
interface Store {
  lang(): string;
  dbLoad(): string;
  dbWrite(delta: string): boolean;
  dbReset(): void;
  compact(): void;
  forget(everything: boolean): void;
  oldData(): string;
  oldSave(s: string): boolean;
  oldDataDone(): void;
  setSql(s: string): void;
  pending(): string;
  hasBase(): boolean;
  baseRows(): string;
  keepBase(): void;
  exportBackup(name: string, ops: string): void;
  pcStart(title: string, text: string, stop: string): void;
  pcStatus(): string;
  pcStop(): void;
  pickFile(): void;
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
  driveStatus(): string;
  driveConnect(): void;
  driveDisconnect(): void;
  driveEvery(days: number): void;
  driveStage(json: string, ops: string, withMmbak: boolean): string;
  driveNow(): void;
  driveList(): void;
  driveRestore(id: string): void;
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
