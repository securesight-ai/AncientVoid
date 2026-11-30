import { api } from "./api.ts";
import { t } from "./i18n/index.ts";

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
  console.log(JSON.stringify(res, null, 2));
}
