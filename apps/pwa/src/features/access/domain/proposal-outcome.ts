import type { AccessProposalRecord } from "@ancientvoid/contracts";

/** Where a proposal stands, as the dialog and the settings name it. */
export type ProposalOutcome =
  | { kind: "none" }
  | { kind: "open"; repeats: number }
  | { kind: "stored"; probe: { ok: boolean; detail: string } | null }
  | { kind: "rejected" };

export function outcomeOf(record: AccessProposalRecord | null | undefined): ProposalOutcome {
  if (!record) return { kind: "none" };
  if (record.state === "open") return { kind: "open", repeats: record.repeats };
  if (record.state === "rejected") return { kind: "rejected" };
  return { kind: "stored", probe: record.probe && { ok: record.probe.ok === true, detail: record.probe.detail } };
}

/** Whether the form of the entry origin may be opened for this proposal: never for one that is stored. */
export function formAllowed(outcome: ProposalOutcome, entry: { kind: string }): boolean {
  return entry.kind === "ready" && outcome.kind !== "stored";
}

/**
 * A proposal is text from a source that is not trusted: what is shown is exactly these fields as
 * text. Nothing here interprets the reason, the name or the target (PRD §8.5).
 */
export function factsOf(record: AccessProposalRecord): { name: string; target: string; paths: string[]; header: string; reason: string } {
  return { name: record.name, target: record.target, paths: [...record.paths], header: `${record.header}: ${record.template}`, reason: record.reason };
}
