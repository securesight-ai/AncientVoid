import type { AutomationInfo } from "@ancientvoid/contracts";

type Run = NonNullable<AutomationInfo["recent"]>[number];
export type RunTone = "ok" | "bad" | "skip" | "open";

/** Übersprungen, ohne dass jemand etwas tun muss: Zeitumstellung, noch laufender Vorgänger, eigene Änderung. */
const HARMLESS_SKIPS: readonly string[] = ["dst_invalid", "overlap", "disabled", "changed", "dark_duplicate", "dark_limit"];

export function runTone(run: Pick<Run, "state" | "outcome" | "reason">): RunTone {
  if (run.state === "unknown" || run.outcome === "failed" || run.outcome === "timeout") return "bad";
  if (run.state === "skipped") return run.reason && HARMLESS_SKIPS.includes(run.reason) ? "skip" : "bad";
  if (run.outcome === "succeeded") return "ok";
  return run.state === "settled" ? "skip" : "open";
}

/** Ein unklarer Start hält den Plan auf, auch wenn er pausiert ist; andere Fehler zählen nur, solange er läuft. */
export function needsAttention(info: AutomationInfo): boolean {
  const last = info.lastOccurrence;
  if (!last) return false;
  return last.state === "unknown" || (info.definition.enabled && runTone(last) === "bad");
}

export interface AutomationGroups { attention: AutomationInfo[]; scheduled: AutomationInfo[]; paused: AutomationInfo[] }

/** Entwurf A: Fehler oben, dann nach dem nächsten Termin, Pausiertes getrennt. */
export function groupAutomations(list: readonly AutomationInfo[]): AutomationGroups {
  const next = (info: AutomationInfo) => info.nextOccurrences[0]?.utc ?? "9999";
  const byNext = (a: AutomationInfo, b: AutomationInfo) => next(a).localeCompare(next(b)) || a.definition.label.localeCompare(b.definition.label);
  const rest = list.filter((info) => !needsAttention(info));
  return {
    attention: list.filter(needsAttention).sort((a, b) =>
      Number(b.lastOccurrence!.state === "unknown") - Number(a.lastOccurrence!.state === "unknown") ||
      b.lastOccurrence!.utc.localeCompare(a.lastOccurrence!.utc)),
    scheduled: rest.filter((info) => info.definition.enabled).sort(byNext),
    paused: rest.filter((info) => !info.definition.enabled).sort((a, b) => a.definition.label.localeCompare(b.definition.label)),
  };
}

/** Die Kennung des letzten Eintrags darf wiederholt werden, wenn der Lauf nicht geglückt ist. */
export const canRepeat = (run: Pick<Run, "state" | "outcome">): boolean =>
  run.state === "skipped" || (run.state === "settled" && run.outcome !== "succeeded");
