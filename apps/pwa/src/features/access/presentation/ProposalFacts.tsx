import type { AccessProposalRecord } from "@ancientvoid/contracts";
import { factsOf } from "../domain/proposal-outcome.ts";
import { tAccess } from "../i18n.ts";

/**
 * EPIC-P124 T124.5 (AC-P124-7): what a proposal says — target and paths in full, above anything
 * the person types. Every field is text: a reason with markup stays markup on screen.
 */
export function ProposalFacts({ record }: { record: AccessProposalRecord }) {
  const facts = factsOf(record);
  return (
    <dl class="access-proposal-facts" data-testid="access-proposal-facts">
      <dt>{tAccess("access.proposal_name")}</dt>
      <dd><code class="access-path">{facts.name}</code></dd>
      <dt>{tAccess("access.proposal_target")}</dt>
      <dd><code class="access-path access-wrap" data-testid="access-proposal-target">{facts.target}</code></dd>
      <dt>{tAccess("access.proposal_paths")}</dt>
      <dd>
        <ul class="access-paths">
          {facts.paths.map((path) => (
            <li key={path}><code class="access-path">{path}</code></li>
          ))}
        </ul>
      </dd>
      <dt>{tAccess("access.proposal_header")}</dt>
      <dd><code class="access-path access-wrap">{facts.header}</code></dd>
      <dt>{tAccess("access.proposal_reason")}</dt>
      <dd class="access-wrap">{facts.reason}</dd>
    </dl>
  );
}
