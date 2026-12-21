/**
 * BUG-0436: Ein Satz, der sagt, was mit einem Modell-Dienst los ist — statt „Modell 503“ oder
 * „fetch failed“. Drei Zustände, die verschiedene Hilfe verlangen: nicht erreichbar (Netz, Dienst
 * aus), belegt (HTTP 5xx — später erneut), abweisend (HTTP 4xx — Schlüssel oder Modell prüfen).
 * Die Zwillinge in anderen Features (media) sind Abschriften: `shared/` ist bis auf Weiteres
 * gesperrt (AGENTS.md Regel 7).
 */

export type ModellDienstZustand = { art: "unerreichbar" } | { art: "antwortet"; status: number };

/** Der Dienst hat geantwortet, aber nicht mit Erfolg. */
export class DienstAntwortFehler extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = "DienstAntwortFehler";
    this.status = status;
  }
}

/** Netzfehler und Fristablauf heißen „nicht erreichbar“; alles andere sagt nichts über den Dienst aus. */
export function dienstZustand(err: unknown): ModellDienstZustand | null {
  if (err instanceof DienstAntwortFehler) return { art: "antwortet", status: err.status };
  const cause = err instanceof Error ? ((err as { cause?: unknown }).cause as { code?: unknown } | undefined) : undefined;
  const code = typeof cause?.code === "string" ? cause.code : "";
  if (/^E(CONNREFUSED|CONNRESET|NOTFOUND|AI_AGAIN|HOSTUNREACH|NETUNREACH)$/.test(code)) return { art: "unerreichbar" };
  if (err instanceof TypeError && /fetch failed|unable to connect|network error/i.test(err.message)) return { art: "unerreichbar" };
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) return { art: "unerreichbar" };
  return null;
}

/** Das Ziel des Dienstes im Satz — `URL.host`; unlesbar bleibt „?“. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "?";
  }
}

export function dienstSatz(dienst: string, name: string | null, host: string, zustand: ModellDienstZustand, folge: string): string {
  const wer = `${dienst}${name ? ` „${name}“` : ""} auf ${host}`;
  if (zustand.art === "unerreichbar") return `${wer} ist nicht erreichbar — keine Verbindung oder keine Antwort; ${folge}.`;
  const { status } = zustand;
  const wie = status >= 500 ? `meldet HTTP ${status} — belegt oder überlastet` : status === 401 || status === 403 ? `lehnt den Schlüssel ab (HTTP ${status})` : `antwortet mit HTTP ${status}`;
  return `${wer} ${wie}; ${folge}.`;
}
