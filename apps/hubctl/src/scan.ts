import { api } from "./api.ts";
import { t } from "./i18n/index.ts";
import { SCAN_JOB_TERMINAL, type PentestJobState } from "@ancientvoid/contracts";

/**
 * EPIC-P80 (ADR-0118): `hubctl scan <target> [--profile quick|services|full]` —
 * derselbe Hub-Weg wie die PWA (D6): dieselbe Route, dieselbe Job-Semantik.
 * EPIC-P93: `--profile mission` (nur ARTEX) mit `--goal <text>`, und `--backend
 * <id>` wählt das Backend ausdrücklich; die Weiche selbst sitzt im Hub.
 * Antwort ist das, was der Hub liefert (Job oder Freigabe-Verweis); ein
 * Allowlisten-Abbruch erscheint als Fehler, nie still (Fail loud).
 */

interface ScanResponse {
  job?: Record<string, unknown>;
  approvalId?: string;
  summary?: string;
  ok?: boolean;
  detail?: string;
}

export async function scanCommand(args: string[]): Promise<void> {
  const rest = [...args];
  const take = (flag: string): string | null => {
    const i = rest.indexOf(flag);
    if (i < 0) return null;
    const wert = rest[i + 1] ?? "";
    rest.splice(i, 2);
    return wert;
  };
  const backend = take("--backend");
  const goal = take("--goal");
  const PROFILE = ["quick", "services", "full", "mission"];
  const profile = take("--profile") ?? "quick";
  if (!PROFILE.includes(profile)) {
    console.log(t("scan_usage"));
    process.exit(1);
  }
  const target = rest[0];
  if (!target) {
    console.log(t("scan_usage"));
    process.exit(1);
  }
  const res = await api<ScanResponse>("/api/pentest/scan", { method: "POST", body: JSON.stringify({ target, profile, ...(backend ? { backend } : {}), ...(goal ? { goal } : {}) }) });
  console.log(JSON.stringify(await erledigen(res), null, 2));
}

/**
 * BUG-0323: der Start antwortet sofort mit dem laufenden Job — hubctl liest den
 * Stand nach, bis der Job in einem Endzustand ist (oder die eigene Geduld endet).
 */
async function erledigen(res: ScanResponse): Promise<ScanResponse> {
  const terminal = (s: unknown): boolean => SCAN_JOB_TERMINAL.includes(s as PentestJobState);
  const id = typeof res.job?.id === "string" ? res.job.id : null;
  if (!id || terminal(res.job?.state)) return res;
  process.stderr.write(`${t("scan_polling", { id })}\n`);
  const grenze = Date.now() + 30 * 60_000;
  let letzter = res;
  while (Date.now() < grenze) {
    await new Promise((r) => setTimeout(r, 1_000));
    try {
      letzter = await api<ScanResponse>(`/api/pentest/jobs/${id}`);
    } catch (e) {
      // BUG-0323 Nachlass: ein Tick ohne Antwort (Hub-Ausfall, Neustartfenster) kostet den Lauf nicht.
      // Eine Antwort mit Fehlerstatus bleibt fail-loud — nur der Antwortausfall wird überlesen.
      if (typeof (e as { cause?: unknown }).cause === "number") throw e;
      process.stderr.write(`${t("scan_hub_offline", { id })}\n`);
      continue;
    }
    if (terminal(letzter.job?.state)) return letzter;
  }
  process.stderr.write(`${t("scan_still_running", { id })}\n`);
  return letzter;
}
