import { useEffect, useState } from "preact/hooks";
import type { AccessProposalTarget } from "../application/ports.ts";
import { t } from "../../../shared/i18n/index.ts";
import { Button, Modal } from "../../../shared/ui/index.ts";
import { useAccessFrame } from "../application/frame-context.ts";
import { useProposalFlow } from "../application/use-access-entry.ts";
import { entryWindowUrl } from "../domain/entry-window.ts";
import { formAllowed } from "../domain/proposal-outcome.ts";
import { tAccess } from "../i18n.ts";
import { NoticeGuide, localGuide } from "./NoticeGuide.tsx";
import { ProposalFacts } from "./ProposalFacts.tsx";

/**
 * EPIC-P124 T124.5: the one dialog for a proposal. A card in the chat or the settings open it; it
 * shows what is proposed, opens the form of the entry origin inside the dialog, and names the result
 * of the probe. It never has the value: that goes into the form alone.
 */
export function AccessProposalDialog() {
  const { proposalDialog } = useAccessFrame();
  const [target, setTarget] = useState<AccessProposalTarget | null>(null);
  useEffect(() => proposalDialog.subscribe(setTarget), [proposalDialog]);
  if (!target) return null;
  if ("notice" in target) {
    const guide = localGuide(target);
    if (guide) return <NoticeGuide guide={guide} close={proposalDialog.close} />;
  }
  return <ProposalDialog key={"proposalId" in target ? target.proposalId : "notice" in target ? target.notice : "blank"} target={target} />;
}

function ProposalDialog({ target }: { target: AccessProposalTarget }) {
  const { proposalDialog } = useAccessFrame();
  const proposalId = "proposalId" in target ? target.proposalId : null;
  const secretName = "notice" in target ? target.notice : undefined;
  const flow = useProposalFlow(proposalId);
  const { entry, record, outcome, phase } = flow;
  const title = tAccess("access.proposal_title");

  const url = entry.kind === "ready" && formAllowed(outcome, entry) && (!proposalId || record) && phase !== "reported"
    ? entryWindowUrl(entry.origin, record, secretName)
    : null;

  const status = (): string => {
    if (phase === "blocked") return tAccess("access.proposal_blocked");
    if (phase === "opened") return tAccess(proposalId === null ? "access.setup_waiting" : "access.proposal_waiting");
    if (phase === "closed") return tAccess("access.proposal_closed");
    if (phase !== "reported") return "";
    if (proposalId === null) return tAccess("access.setup_saved");
    if (record?.state === "stored" && record.probe?.ok === true) return tAccess("access.proposal_stored", { name: record.name, detail: record.probe.detail });
    if (record?.state === "stored" && record.probe !== null) return tAccess("access.proposal_stored_failed", { name: record.name, detail: record.probe.detail });
    if (flow.gaveUp || outcome.kind !== "rejected") return tAccess("access.proposal_unseen");
    return "";
  };
  const said = status();

  return (
    <Modal open onClose={proposalDialog.close} label={title} title={title} testid="access-proposal-dialog">
      {entry.kind === "unmatched" && <p class="push-status warn access-wrap">{tAccess("access.entry_unmatched", { hubs: entry.hubs.join(", ") })}</p>}
      {entry.kind === "missing" && (
        <>
          <p class="ui-modal-text">{tAccess("access.entry_missing")}</p>
          <p class="dim access-wrap">{tAccess("access.entry_missing_command")}</p>
          <p class="dim access-wrap">{tAccess("access.entry_editor_way")}</p>
        </>
      )}
      {entry.kind === "silent" && (
        <>
          <p class="push-status warn access-wrap">{tAccess("access.entry_silent", { origin: entry.origin })}</p>
          <p class="dim access-wrap">{tAccess("access.entry_silent_command")}</p>
          <p class="dim access-wrap">{tAccess("access.entry_editor_way")}</p>
        </>
      )}
      {entry.kind === "unknown" && <p class="dim">{tAccess("access.entry_unknown")}</p>}
      {record && <ProposalFacts record={record} />}
      {proposalId !== null && !record && entry.kind !== "unknown" && <p class="push-status warn">{tAccess("access.proposal_not_found")}</p>}
      {secretName && (
        <>
          <p class="ui-modal-text access-wrap">{tAccess("access.setup_api", { name: secretName })}</p>
          <p class="ui-modal-text access-wrap">{tAccess("access.setup_api_what", { name: secretName })}</p>
          <p class="ui-modal-text access-wrap">{tAccess("access.setup_api_where")}</p>
          <p class="ui-modal-text access-wrap">{tAccess("access.setup_api_after")}</p>
        </>
      )}
      {entry.kind === "ready" && <p class="dim access-wrap">{tAccess("access.entry_cert_hint")}</p>}
      {proposalId === null && !secretName && <p class="ui-modal-text">{tAccess("access.proposal_blank_hint")}</p>}
      {outcome.kind === "open" && <p class="dim access-wrap">{tAccess("access.proposal_check_hint")}</p>}
      {outcome.kind === "rejected" && (
        <p class="ui-modal-text" role="status" data-testid="access-proposal-status">
          {tAccess("access.proposal_rejected", { name: record?.name ?? "", target: record?.target ?? "" })}
        </p>
      )}
      {said !== "" && (
        <p class="ui-modal-text" role="status" data-testid="access-proposal-status">
          {said}
        </p>
      )}
      {flow.failure !== "" && <div class="reply-error">{flow.failure}</div>}
      {url && entry.kind === "ready" && phase !== "opened" && (
        <>
          <p class="dim access-wrap">{entry.origin}</p>
          <iframe ref={flow.frame} src={url} title={title} class="access-entry-frame" referrerPolicy="no-referrer" />
        </>
      )}
      <div class="ui-modal-actions">
        {url && (
          <Button onClick={() => flow.openForm(url)}>
            {phase === "opened" ? tAccess("access.proposal_open_again") : tAccess("access.open_browser")}
          </Button>
        )}
        {outcome.kind === "open" && (
          <Button variant="danger" disabled={flow.busy} onClick={() => void flow.reject()}>
            {tAccess("access.proposal_reject")}
          </Button>
        )}
        <Button class="ui-modal-cancel" onClick={proposalDialog.close}>
          {t("common.close")}
        </Button>
      </div>
    </Modal>
  );
}
