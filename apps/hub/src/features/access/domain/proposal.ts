import {
  ACCESS_PROPOSAL_DEFAULTS,
  ACCESS_PROPOSAL_EVENT,
  ACCESS_PROPOSAL_RESULT_EVENT,
  AccessProposal,
  AccessProposalCard,
  AccessProposalResult,
  type AccessNeed,
  type AccessProposalInput,
  type AccessProposalRecord,
} from "@ancientvoid/contracts";

/**
 * EPIC-P124 T124.4 / ADR-0166: how a proposal and its two events are formed. Pure shape — what is
 * created, counted and stored is the application's work. Everything here is text that is rendered,
 * never followed (PRD §8.5).
 */

/** The rule's name from the host of the target: `api.github.com` → `github`, `api.deepseek.com` → `deepseek`. */
export function nameOfTarget(target: string): string {
  const host = new URL(target).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host.includes(":") || /^[0-9.]+$/.test(host)) return `api-${host.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`;
  // Without a leading `api` or `www` and without the top level; what remains is joined with `-`.
  const labels = host.split(".").filter((label) => label !== "" && label !== "www" && label !== "api");
  const kept = (labels.length >= 2 ? labels.slice(0, -1) : labels).join("-").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return kept === "" ? "api" : kept;
}

export function proposalFromNeed(need: AccessNeed, at: { id: string; createdAt: string }): AccessProposal {
  const name = nameOfTarget(need.target!);
  const paths = [need.path!.slice(0, 120)];
  return AccessProposal.parse({
    id: at.id,
    name,
    secret: ACCESS_PROPOSAL_DEFAULTS.secret(name),
    target: need.target,
    paths,
    header: ACCESS_PROPOSAL_DEFAULTS.header,
    template: ACCESS_PROPOSAL_DEFAULTS.template,
    check: ACCESS_PROPOSAL_DEFAULTS.check(paths),
    reason: `API-Aufruf einer Session scheitert an der Anmeldung (${need.name})`,
    origin: "hub",
    createdAt: at.createdAt,
  });
}

/** What an agent sent, with the standard where it named nothing. The proposal is validated as a whole. */
export function proposalFromInput(input: AccessProposalInput, at: { id: string; createdAt: string }): AccessProposal {
  return AccessProposal.parse({
    ...input,
    secret: input.secret ?? ACCESS_PROPOSAL_DEFAULTS.secret(input.name),
    header: input.header ?? ACCESS_PROPOSAL_DEFAULTS.header,
    template: input.template ?? ACCESS_PROPOSAL_DEFAULTS.template,
    check: input.check ?? ACCESS_PROPOSAL_DEFAULTS.check(input.paths),
    origin: "agent",
    createdAt: at.createdAt,
    id: at.id,
  });
}

export function cardOf(record: AccessProposalRecord): AccessProposalCard {
  return AccessProposalCard.parse({
    kind: ACCESS_PROPOSAL_EVENT,
    proposalId: record.id,
    name: record.name,
    target: record.target,
    paths: record.paths,
    header: record.header,
    template: record.template,
    reason: record.reason,
  });
}

/** What ends the card: stored — with the probe's answer — or rejected. */
export function resultOf(record: AccessProposalRecord): AccessProposalResult {
  if (record.state === "open") throw new Error("ein offener Vorschlag hat kein Ergebnis");
  return AccessProposalResult.parse({
    kind: ACCESS_PROPOSAL_RESULT_EVENT,
    proposalId: record.id,
    name: record.name,
    state: record.state,
    probe: record.state === "stored" ? record.probe : null,
  });
}

export function cardSummary(access: { name: string; target: string }): string {
  return `Zugang fehlt: ${access.name} → ${access.target}`.slice(0, 200);
}

/** For a session that reports a proposal which is open already: no second card (AC-P124-9). */
export function repeatSummary(record: AccessProposalRecord): string {
  return `Zugang ${record.name} → ${record.target} ist schon im Chat vorgeschlagen (${record.repeats}-mal gemeldet)`.slice(0, 200);
}

export function resultSummary(record: AccessProposalRecord): string {
  if (record.state === "rejected") return `Vorschlag ${record.name} → ${record.target} abgelehnt.`.slice(0, 200);
  const probe = record.probe;
  if (probe?.ok === true) return `Zugang ${record.name} ist angelegt, die Probe bestand (${probe.detail}).`.slice(0, 200);
  return `Zugang ${record.name} ist angelegt, aber die Probe scheiterte: ${probe?.detail ?? "kein Pfad für die Probe"}.`.slice(0, 200);
}
