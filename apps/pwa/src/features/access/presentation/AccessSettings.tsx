import { useEffect, useRef, useState } from "preact/hooks";
import type { AccessFinding, AccessProblem, AccessState } from "@ancientvoid/contracts";
import { resolveNotificationTitle, t } from "../../../shared/i18n/index.ts";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useAccessFrame } from "../application/frame-context.ts";
import { useAccessEntry } from "../application/use-access-entry.ts";
import { useAccessData } from "../application/use-access-data.ts";
import { outcomeOf, type ProposalOutcome } from "../domain/proposal-outcome.ts";
import { useCopyPath } from "../application/use-copy-path.ts";
import { SettingsSection } from "./settings-ui.tsx";
import { tAccess, type AccessI18nKey } from "../i18n.ts";

const ACCESS_HASH = "#/einstellungen/zugaenge";
/** Findings without a warning beyond this stay folded away. */
const SHOWN = 6;

const PROBLEM: Record<AccessProblem["code"], AccessI18nKey> = {
  unreadable: "access.problem_unreadable",
  not_a_file: "access.problem_not_a_file",
  too_large: "access.problem_too_large",
  open_mode: "access.problem_open_mode",
  bad_line: "access.problem_bad_line",
  too_short: "access.problem_too_short",
};
const KIND: Record<AccessFinding["kind"], AccessI18nKey> = {
  env_file: "access.kind_env_file",
  ssh_host: "access.kind_ssh_host",
  ssh_key: "access.kind_ssh_key",
  auth_file: "access.kind_auth_file",
};

/** The state of a decided proposal in the list of the settings. */
function stateLabel(outcome: ProposalOutcome): string {
  if (outcome.kind === "rejected") return tAccess("access.state_rejected");
  if (outcome.kind === "stored" && outcome.probe?.ok === true) return tAccess("access.state_stored_ok");
  if (outcome.kind === "stored" && outcome.probe !== null) return tAccess("access.state_stored_failed");
  return tAccess("access.state_stored_probing");
}

/** What the active stage protects against, in one sentence. */
function limit(state: AccessState | null): string {
  if (!state?.broker) return tAccess("access.limit_stage1");
  return state.agentsCanRead ? tAccess("access.limit_broker_open") : tAccess("access.limit_broker");
}

/**
 * EPIC-P97 T97.6: where accesses are entered, which names exist, what the watch
 * found and what is still open. Names, paths and modes only — never a value.
 */
export function AccessSettings() {
  const accessFrame = useAccessFrame();
  const { file, inventory, notices, busy, scan } = useAccessData();
  const { entry, proposals } = useAccessEntry();
  const { copied, copy } = useCopyPath();
  const anchor = useRef<HTMLDivElement>(null);

  // A notification links here: bring the section into view once it has content.
  const ready = file.data !== null || file.error !== "";
  useEffect(() => {
    const show = () => {
      if (location.hash.startsWith(ACCESS_HASH)) anchor.current?.scrollIntoView({ block: "start" });
    };
    show();
    window.addEventListener("hashchange", show);
    return () => window.removeEventListener("hashchange", show);
  }, [ready, inventory.data !== null]);

  const state = file.data;
  const broker = state?.broker;
  const open = state ? notices.filter((n) => !state.names.includes(String(n.params?.name ?? ""))) : [];
  const findings = [...(inventory.data?.findings ?? [])].sort((a, b) => b.warnings.length - a.warnings.length || a.path.localeCompare(b.path));
  const first = findings.filter((f, index) => f.warnings.length > 0 || index < SHOWN);
  const rest = findings.slice(first.length);
  const stale = file.cachedAt ?? inventory.cachedAt;
  const openProposals = (proposals ?? []).filter((proposal) => proposal.state === "open");
  const decidedProposals = (proposals ?? []).filter((proposal) => proposal.state !== "open").slice(0, 5);

  const finding = (f: AccessFinding) => (
    <li key={`${f.kind}:${f.path}`} class="access-finding">
      <span class="access-kind">{tAccess(KIND[f.kind])}</span>
      <code class="access-path">{f.path}</code>
      {f.names.length > 0 && <span class="dim access-names">{f.names.join(", ")}</span>}
      {f.warnings.map((warning) => (
        <span key={warning} class="access-warning">
          {warning === "open_mode" ? tAccess("access.warn_open_mode", { mode: f.mode }) : tAccess("access.warn_no_passphrase")}
        </span>
      ))}
    </li>
  );

  return (
    <div ref={anchor}>
      <SettingsSection title={tAccess("access.title")} testid="access-settings">
        <p class="settings-intro access-limit">{limit(state)}</p>
        {broker && !broker.reachable && <p class="push-status warn">{tAccess("access.broker_unreachable")}</p>}
        {broker?.dockerGroup && <p class="push-status warn">{tAccess("access.broker_docker")}</p>}
        {stale && (
          <p class="push-status warn" data-testid="access-asof">
            {t("app.data_from")} <time dateTime={stale}>{fmtDateTime(stale)}</time>
          </p>
        )}
        {file.error && <div class="reply-error">{file.error}</div>}
        {state && (
          <>
            <div class="access-block">
              <span class="setting-title">{tAccess("access.file")}</span>
              <code class="access-path" data-testid="access-file-path">{state.path}</code>
              <span class="dim setting-hint">{broker ? tAccess("access.broker_file_hint") : tAccess("access.file_hint")}</span>
              <Button onClick={() => copy(state.path)}>{copied ? t("session.copied") : tAccess("access.copy_path")}</Button>
            </div>
            {state.problems.length > 0 && (
              <ul class="access-problems">
                {state.problems.map((p) => (
                  <li key={`${p.code}:${p.line ?? p.name ?? ""}`} class="push-status warn">
                    {tAccess(PROBLEM[p.code], { line: p.line ?? "?", name: p.name ?? "?", mode: p.mode ?? "?" })}
                  </li>
                ))}
              </ul>
            )}
            {broker && (
              <div class="access-block" data-testid="access-broker">
                <span class="setting-title">{tAccess("access.broker_rules")}</span>
                <span class="dim setting-hint">{tAccess("access.broker_rules_hint")}</span>
                <code class="access-path">{broker.rulesPath}</code>
                {broker.rules.length === 0 ? (
                  <span class="dim">{tAccess("access.broker_rules_none")}</span>
                ) : (
                  <ul class="access-findings">
                    {broker.rules.map((r) => (
                      <li key={`${r.kind}:${r.name}`} class="access-finding">
                        <span class="access-kind">{`${r.kind} · ${r.name}`}</span>
                        <code class="access-path">{r.target}</code>
                        {!r.ready && <span class="access-warning">{tAccess("access.broker_not_ready")}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {broker.problems.map((problem) => (
                  <span key={problem} class="push-status warn">{problem}</span>
                ))}
              </div>
            )}
            {broker && broker.fileNames.length > 0 && (
              <div class="access-block" data-testid="access-unmoved">
                <span class="setting-title">{tAccess("access.broker_unmoved")}</span>
                <span class="push-status warn">{broker.fileNames.join(", ")}</span>
                <code class="access-path">{broker.filePath}</code>
              </div>
            )}
            <div class="access-block" data-testid="access-entry">
              <span class="setting-title">{tAccess("access.proposal_title")}</span>
              {entry.kind === "ready" && (
                <>
                  <span class="dim setting-hint">{tAccess("access.new_hint")}</span>
                  <Button variant="primary" onClick={() => accessFrame.proposalDialog.open({ blank: true })}>
                    {tAccess("access.proposal_open_form")}
                  </Button>
                </>
              )}
              {entry.kind === "unmatched" && <span class="push-status warn access-wrap">{tAccess("access.entry_unmatched", { hubs: entry.hubs.join(", ") })}</span>}
              {entry.kind === "missing" && (
                <>
                  <span class="push-status warn access-wrap">{tAccess("access.entry_missing")}</span>
                  <code class="access-path">{tAccess("access.entry_missing_command")}</code>
                  <span class="dim setting-hint">{tAccess("access.entry_editor_way")}</span>
                </>
              )}
              {entry.kind === "silent" && (
                <>
                  <span class="push-status warn access-wrap">{tAccess("access.entry_silent", { origin: entry.origin })}</span>
                  <code class="access-path">{tAccess("access.entry_silent_command")}</code>
                  <span class="dim setting-hint">{tAccess("access.entry_editor_way")}</span>
                </>
              )}
              {entry.kind === "unknown" && <span class="dim">{tAccess("access.entry_unknown")}</span>}
              {openProposals.length > 0 && (
                <>
                  <span class="setting-title">{tAccess("access.open_proposals")}</span>
                  <ul class="access-findings" data-testid="access-proposals-open">
                    {openProposals.map((proposal) => (
                      <li key={proposal.id} class="access-finding">
                        <span class="access-kind">{`${proposal.name} → ${proposal.target}`}</span>
                        <div class="access-proposal-actions">
                          <span class="dim setting-hint">{tAccess("access.open_proposal_line", { repeats: proposal.repeats })}</span>
                          <Button size="sm" onClick={() => accessFrame.proposalDialog.open({ proposalId: proposal.id })}>
                            {tAccess("access.show")}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {decidedProposals.length > 0 && (
                <>
                  <span class="setting-title">{tAccess("access.decided_proposals")}</span>
                  <ul class="access-findings" data-testid="access-proposals-decided">
                    {decidedProposals.map((proposal) => {
                      const outcome = outcomeOf(proposal);
                      // Only a failed probe is a warning; rejected and stored are plain outcomes.
                      const failed = outcome.kind === "stored" && outcome.probe !== null && outcome.probe.ok !== true;
                      return (
                        <li key={proposal.id} class="access-finding">
                          <span class="access-kind">{`${proposal.name} → ${proposal.target}`}</span>
                          <div class="access-proposal-actions">
                            <span class={failed ? "access-warning" : "dim setting-hint"}>{stateLabel(outcome)}</span>
                            <Button size="sm" onClick={() => accessFrame.proposalDialog.open({ proposalId: proposal.id })}>
                              {tAccess("access.show")}
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
            <div class="access-block">
              <span class="setting-title">{tAccess("access.names")}</span>
              {state.names.length === 0 ? (
                <span class="dim">{tAccess("access.names_none")}</span>
              ) : (
                <ul class="access-entries">
                  {state.names.map((name) => (
                    <li key={name}>
                      <code>{name}</code>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
        {open.length > 0 && (
          <div class="access-block" data-testid="access-open">
            <span class="setting-title">{tAccess("access.open_notices")}</span>
            <ul class="access-problems">
              {open.map((n) => (
                <li key={n.id}>
                  <a href={n.sessionId ? accessFrame.shell.sessionHash(n.sessionId) : ACCESS_HASH}>{resolveNotificationTitle(n)}</a>
                  {n.detail && <span class="dim access-names">{n.detail}</span>}
                  {typeof n.params?.name === "string" && (
                    <Button size="sm" onClick={() => accessFrame.proposalDialog.open({ notice: String(n.params?.name) })}>
                      {tAccess("access.setup_title")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div class="access-block" data-testid="access-inventory">
          <span class="setting-title">{tAccess("access.found")}</span>
          {inventory.error && <div class="reply-error">{inventory.error}</div>}
          {inventory.data && (
            <>
              <span class="dim setting-hint">
                {inventory.data.lastRunAt ? tAccess("access.last_run", { when: fmtDateTime(inventory.data.lastRunAt) }) : tAccess("access.never_run")}
              </span>
              {inventory.data.lastRunAt && !inventory.data.complete && <span class="push-status warn">{tAccess("access.incomplete")}</span>}
              <ul class="access-findings">{first.map(finding)}</ul>
              {rest.length > 0 && (
                <details class="setting-details">
                  <summary>{tAccess("access.more", { n: rest.length })}</summary>
                  <ul class="access-findings">{rest.map(finding)}</ul>
                </details>
              )}
              <Button disabled={busy} onClick={() => void scan()}>
                {busy ? t("common.running") : tAccess("access.scan_now")}
              </Button>
            </>
          )}
        </div>
      </SettingsSection>
    </div>
  );
}
