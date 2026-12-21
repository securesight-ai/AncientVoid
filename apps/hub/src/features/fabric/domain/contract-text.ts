import type { FactoryContract, ProjectSpec, TaskSpec } from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.14 S5b (ADR-0129 Nachtrag 21.12.2026): der Startvertrag eines Fabric-Tasks im Format einer Epic-Datei,
 * damit `ralph-hub` ihn wie jede andere liest (Aufgaben, Abnahmekriterien, keine offenen Freigaben).
 * Die menschliche Freigabe ist der authentifizierte `POST /api/fabric/projects`; der Digest bindet den Text daran.
 */

/** `FAB-<20 Hex des Projekts>-<Task>` — gültig als Ziel (TARGET_PATTERN) und als Branch-Teil. */
export function fabricTarget(projectId: string, taskId: string): string {
  return `FAB-${projectId.slice("project-".length)}-${taskId}`;
}

const TARGET = /^FAB-([0-9a-f]{20})-([a-z][a-z0-9-]{0,63})$/;

export function parseFabricTarget(target: string): { projectId: string; taskId: string } | null {
  const hit = TARGET.exec(target);
  return hit ? { projectId: `project-${hit[1]}`, taskId: hit[2]! } : null;
}

const oneLine = (text: string, max: number): string => text.replace(/\s+/g, " ").trim().slice(0, max);

export function renderFabricContract(input: { project: ProjectSpec; factory: FactoryContract; task: TaskSpec; target: string; digest: string }): string {
  const { project, factory, task, target, digest } = input;
  const criteria = [
    ...task.requirements.map((r) => `- **${r}** — Pflicht-Anforderung des Auftrags`),
    ...project.acceptanceCriteria.map((a) => `- **${a}** — Abnahmekriterium des Auftrags`),
    ...project.nfrs.map((n) => `- **${n}** — nichtfunktionale Anforderung`),
  ];
  return [
    `# ${target} — ${oneLine(task.objective, 100)}`,
    "",
    `**Status:** freigegeben — Fabric-Projekt ${project.id}, Auftrag per API angelegt (Digest ${digest.slice(0, 19)}).`,
    "",
    "## Auftrag",
    "",
    oneLine(project.rootIntent, 2_000),
    "",
    `Factory ${factory.id} (${factory.blueprint}): ${oneLine(factory.objective, 1_000)}`,
    "",
    "## Aufgaben",
    "",
    `- [ ] **${task.id}** ${oneLine(task.objective, 600)}`,
    "",
    "## Akzeptanzkriterien",
    "",
    ...criteria,
    "",
    `Nachweise der Factory: ${factory.verification.required.join(", ")}. Schreibbereiche: ${(task.ownership ?? factory.ownership).write.join(", ") || "(keine)"}.`,
    "",
  ].join("\n");
}
