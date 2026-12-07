/** ADR-0059: benannte Fehler des Browser-Arbeitsplatzes; die Route übersetzt `code` in HTTP. */
export type BrowserErrorCode = "unavailable" | "quota" | "blocked" | "closed" | "not_found" | "busy" | "failed";
export class BrowserError extends Error {
  readonly code: BrowserErrorCode;
  constructor(code: BrowserErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
