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

/** The version in package.json, written into the scripts by build-web.mjs. */
declare const __VERSION__: string;
