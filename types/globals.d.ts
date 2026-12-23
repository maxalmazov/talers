declare const Chart: any;
/* Event targets in this app are always elements; the DOM typings only know EventTarget. */
interface EventTarget {
  closest(selector: string): HTMLElement | null;
  isConnected: boolean;
}
interface Element {
  blur(): void;
  focus(options?: FocusOptions): void;
  click(): void;
}
