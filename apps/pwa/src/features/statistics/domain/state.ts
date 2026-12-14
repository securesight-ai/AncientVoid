export type Period = "all" | "7d" | "30d";
/** EPIC-P66 Premortem 2: nur diese Sektionen sind standardmäßig offen. */
export const DEFAULT_OPEN: readonly string[] = ["schnitt", "sessions"];
export interface StatistikState {
  collapsed: Record<string, boolean>;
  filter: { period: Period; project: string; host: string; harness: string };
}
const DEFAULT_STATE: StatistikState = { collapsed: {}, filter: { period: "all", project: "", host: "", harness: "" } };

/** Fail-safe: defektes/unbekanntes JSON fällt auf Defaults zurück, nie auf einen Crash (K10). */
export function parseStatistikState(raw: string | null): StatistikState {
  if (raw === null) return { collapsed: {}, filter: DEFAULT_STATE.filter };
  try {
    const parsed = JSON.parse(raw) as { collapsed?: unknown; filter?: { period?: unknown; project?: unknown; host?: unknown; harness?: unknown } };
    const collapsed: Record<string, boolean> = {};
    if (parsed.collapsed !== null && typeof parsed.collapsed === "object") {
      for (const [id, value] of Object.entries(parsed.collapsed as Record<string, unknown>)) {
        if (typeof value === "boolean") collapsed[id] = value;
      }
    }
    const f = parsed.filter ?? {};
    const period = f.period === "7d" || f.period === "30d" ? f.period : "all";
    const str = (v: unknown): string => (typeof v === "string" ? v : "");
    return { collapsed, filter: { period, project: str(f.project), host: str(f.host), harness: str(f.harness) } };
  } catch {
    return { collapsed: {}, filter: DEFAULT_STATE.filter };
  }
}

export function sinceOf(period: Period): string | undefined {
  if (period === "all") return undefined;
  const days = period === "7d" ? 7 : 30;
  return new Date(Date.now() - days * 86_400_000).toISOString();
}
