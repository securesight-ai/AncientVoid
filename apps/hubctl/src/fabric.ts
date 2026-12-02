import type { FabricProjectSummary, FabricProjectView } from "@ancientvoid/contracts";
import { api } from "./api.ts";
import { t } from "./i18n/index.ts";

/**
 * EPIC-P96 T96.11: `hubctl fabric` — DAG, Status, Budget, Evidence, Blocker,
 * Capture/Sync, Soft-Stop/Resume/Cancel (Menschen-Token).
 */

function usage(): never {
  console.log(t("usage_fabric"));
  process.exit(1);
}

/** Rein, für Tests: Kurzliste. */
export function formatFabricList(projects: FabricProjectSummary[]): string[] {
  if (projects.length === 0) return [t("fabric_none")];
  return projects.map(
    (p) =>
      `${p.projectId}  ${p.phase.padEnd(16)} ${p.topology.padEnd(7)} blockers=${p.blockerCount}${p.paused ? "  paused" : ""}  ${p.rootIntent.slice(0, 60)}`,
  );
}

/** Rein, für Tests: Detailprojektion (Q23). */
export function formatFabricStatus(view: FabricProjectView): string[] {
  const lines = [
    `${view.projectId}  phase=${view.phase}  topology=${view.topology}  rev=${view.planRevision}${view.paused ? "  paused" : ""}`,
    `intent: ${view.rootIntent}`,
    `budget: agents=${view.budget.root.maxActiveAgents} runtime=${view.budget.root.maxRuntimeMinutes}m reserve=${view.budget.root.completionReserveMinutes}m` +
      (view.budget.remainingSpendable
        ? `  left=${view.budget.remainingSpendable.maxRuntimeMinutes}m/${view.budget.remainingReserveMinutes ?? 0}m`
        : ""),
    `evidence: total=${view.evidence.counts.total} pass=${view.evidence.counts.pass} fail=${view.evidence.counts.fail} stale=${view.evidence.counts.stale} unknown=${view.evidence.counts.unknown}`,
    `capture: ${view.captureSync.captureStatus}  sync: ${view.captureSync.syncStatus}  entire=${view.captureSync.entireAdapter}`,
    `completion: ${view.completion.status}` +
      (view.completion.humanInterventions ? `  human=${view.completion.humanInterventions}` : "") +
      (view.completion.estimatedCostMinutes != null ? `  cost=${view.completion.estimatedCostMinutes}m` : ""),
  ];
  if (view.blockers.length === 0) lines.push("blockers: (none)");
  else {
    lines.push("blockers:");
    for (const b of view.blockers) lines.push(`  [${b.code}] ${b.message}${b.ref ? ` (${b.ref})` : ""}`);
  }
  lines.push("dag:");
  for (const n of view.dag) {
    const deps = n.dependsOn.length ? ` ← ${n.dependsOn.join(",")}` : "";
    lines.push(`  ${n.kind} ${n.id}  ${n.status}${deps}`);
  }
  if (view.readyTaskIds.length) lines.push(`ready-tasks: ${view.readyTaskIds.join(" ")}`);
  if (view.readyFactoryIds.length) lines.push(`ready-factories: ${view.readyFactoryIds.join(" ")}`);
  return lines;
}

export async function runFabric(args: string[]): Promise<void> {
  const [sub, id] = args;
  if (!sub || args.length > 2) usage();

  if (sub === "list") {
    if (id) usage();
    const body = await api<{ projects: FabricProjectSummary[] }>("/api/fabric/projects");
    for (const line of formatFabricList(body.projects)) console.log(line);
    return;
  }

  if (!id) usage();

  if (sub === "status" || sub === "show") {
    const view = await api<FabricProjectView>(`/api/fabric/projects/${encodeURIComponent(id)}`);
    for (const line of formatFabricStatus(view)) console.log(line);
    return;
  }

  if (sub === "stop" || sub === "resume" || sub === "cancel") {
    const view = await api<FabricProjectView>(`/api/fabric/projects/${encodeURIComponent(id)}/${sub}`, {
      method: "POST",
      body: "{}",
    });
    for (const line of formatFabricStatus(view)) console.log(line);
    return;
  }

  usage();
}
