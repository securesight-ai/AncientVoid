/**
 * EPIC-P110 T110.19: die Beobachtung der Nächte als Automation. Der Hub stellt die Aktion bereit und legt
 * die Automation einmal an — pausiert, denn Aktivieren bleibt beim Menschen (ADR-0064). Wer sie löscht,
 * bekommt sie nicht wieder.
 */
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ActionDefinition } from "@ancientvoid/contracts";
import type { AutomationService } from "../features/automations/index.ts";

export const NETZ_BEOBACHTUNG = "netz-beobachtung";
const REPO = fileURLToPath(new URL("../../../../", import.meta.url));

export function netzBeobachtungAktion(dataDir: string, hostId: string): ActionDefinition {
  return ActionDefinition.parse({
    id: NETZ_BEOBACHTUNG,
    label: "Netz: Nachtlauf prüfen",
    kind: "tool",
    source: "AncientVoid",
    argv: [process.execPath, resolve(REPO, "scripts/netz-beobachtung.mjs"), resolve(dataDir, "hub.db"), hostId, resolve(dataDir, "netz-beobachtung.jsonl")],
    readOnly: true,
    timeoutMs: 60_000,
  });
}

export function legeNetzBeobachtungAn(input: {
  automations: Pick<AutomationService, "create" | "list">;
  dataDir: string;
  hostId: string;
  projectRoots: readonly string[];
  logger: { info(message: string): void };
}): void {
  const marke = resolve(input.dataDir, "netz-beobachtung.angelegt");
  if (existsSync(marke)) return;
  try {
    // Die Aktion nennt ihre Pfade selbst; das Projekt ist nur der Ort, an dem sie startet.
    const repo = resolve(REPO);
    const wurzeln = input.projectRoots.map((root) => resolve(root));
    const project = wurzeln.length === 0 || wurzeln.some((w) => repo === w || repo.startsWith(`${w}/`)) ? repo : wurzeln[0]!;
    if (!input.automations.list().some((a) => a.definition.id === NETZ_BEOBACHTUNG)) {
      input.automations.create({
        id: NETZ_BEOBACHTUNG,
        label: "Netz: Nachtlauf beobachten",
        generation: 1,
        enabled: false,
        hostId: input.hostId,
        // Nach dem Traumlauf (ab Werk 4 Uhr); ein schlafender Rechner holt bis zu zwölf Stunden nach.
        schedule: { kind: "cron", cron: "0 7 * * *", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        target: { kind: "script", project, actionId: NETZ_BEOBACHTUNG },
        grant: { maxParallel: 1, missedGraceMs: 12 * 3_600_000 },
        precheckDeadlineMs: 60_000,
        createdAtUtc: new Date().toISOString(),
      });
    }
    writeFileSync(marke, "", { mode: 0o600 });
  } catch (error) {
    input.logger.info(`netz: Beobachtung nicht angelegt: ${error instanceof Error ? error.message : String(error)}`);
  }
}
