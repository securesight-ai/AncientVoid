/**
 * Lautes Null / Fail-loud (ADR-0146 D9, AGENTS.md Regel 6).
 * Abgeschaltete Ports binden hierher — nie stilles No-op.
 */
export function unavailable(what: string): never {
  throw new Error(`${what} ist nicht eingerichtet`);
}

const DISABLED = Symbol("ancientvoid.disabled");

/** Der Fehler eines abgeschalteten Dienstes: die App antwortet ihm mit 501 und dem Namen des Dienstes. */
export class ServiceDisabledError extends Error {
  readonly service: string;
  constructor(service: string) {
    super(`${service} ist nicht eingerichtet`);
    this.name = "ServiceDisabledError";
    this.service = service;
  }
}

/**
 * T112.116: das laute Null-Objekt für einen abgeschalteten Dienst. Jeder Aufruf und jeder Zugriff
 * auf ein Feld wirft `ServiceDisabledError`; stilles Auslassen einer Route-Gruppe gibt es nicht mehr.
 * Ob ein Dienst abgeschaltet ist, fragt `isDisabled` — nie die Wahrheit des Wertes.
 */
export function disabled<T extends object>(service: string): T {
  const fail = (): never => {
    throw new ServiceDisabledError(service);
  };
  return new Proxy(function () {} as unknown as T, {
    get(_t, prop) {
      if (prop === DISABLED) return service;
      // `await` und Promise-Auflösung prüfen `then`; Symbole (Inspektion, Iteration) bleiben still.
      if (prop === "then" || typeof prop === "symbol") return undefined;
      return fail();
    },
    apply: fail,
    construct: fail,
    set: fail,
    has: () => false,
  });
}

export function isDisabled(value: unknown): boolean {
  if (typeof value !== "function" && (typeof value !== "object" || value === null)) return false;
  return (value as Record<symbol, unknown>)[DISABLED] !== undefined;
}
