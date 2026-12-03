/**
 * Lautes Null / Fail-loud (ADR-0146 D9, AGENTS.md Regel 6).
 * Abgeschaltete Ports binden hierher — nie stilles No-op.
 */
export function unavailable(what: string): never {
  throw new Error(`${what} ist nicht eingerichtet`);
}
