import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { accessInstructionPrompt, accessPurposeLabel } from "./access-instruction.ts";
import type { AccessKind } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { CopyButton } from "./CopyButton.tsx";
import { tSession } from "../i18n.ts";
import type { SessionFrame } from "../application/frame.ts";
import { useSessionFrame } from "../application/frame-context.ts";


interface Access {
  kind: "access.needed" | "access.secret_seen";
  name: string;
  path: string;
  present: boolean;
  /** T97.10: sudo gets no password with the broker; the path is the rules file. */
  rule: boolean;
  /** Issue #171: die Erkennungsart sagt, wofür der Eintrag gebraucht wird —
   * der Wert selbst bleibt draußen (ADR-0137), die Tür darf benannt werden. */
  access?: AccessKind;
}

export function accessNoticeOf(event: NormalizedEvent): Access | null {
  const { kind, name, path, present, rule, access } = event.payload as { kind?: unknown; name?: unknown; path?: unknown; present?: unknown; rule?: unknown; access?: unknown };
  if (event.type !== "system" || (kind !== "access.needed" && kind !== "access.secret_seen")) return null;
  const art = access === "sudo" || access === "ssh" || access === "database" || access === "api" ? access : undefined;
  return typeof name === "string" && typeof path === "string" ? { kind, name, path, present: present === true, rule: rule === true, ...(art ? { access: art } : {}) } : null;
}

/** Der Anleitungsknopf: dasselbe Prefill wie die Suche — Formular öffnet
 * vorbefüllt, den Start betätigt der Mensch selbst. */
function askAgentForInstructions(sessionFrame: SessionFrame, notice: Access, project: string | undefined): void {
  sessionFrame.device.preselectPrompt(accessInstructionPrompt(notice));
  if (project) sessionFrame.device.preselectProject(project);
  sessionFrame.openNewSession();
}

/** EPIC-P97: where to enter the access by hand — path and entry name, never a value. */
export function AccessNotice({ event, notice, time, project }: { event: NormalizedEvent; notice: Access; time: string; project?: string }) {
  const sessionFrame = useSessionFrame();

  const keyFile = notice.name === "PRIVATE_KEY";
  const purpose = accessPurposeLabel(notice.access);
  const title =
    notice.kind === "access.secret_seen" ? tSession("session.access_secret_seen") : notice.present ? tSession("session.access_failed") : tSession("session.access_needed");
  return (
    <div class="event system access-notice" data-seq={event.seq} data-testid="access-notice">
      <div class="meta">
        <span>#{event.seq} · {event.type}</span>
        <span>{time}</span>
      </div>
      <strong class="access-title">{title}</strong>
      <div class="summary prose">
        {keyFile
          ? tSession("session.access_key_file")
          : notice.rule
            ? tSession("session.access_sudo_rule")
            : notice.present
              ? tSession("session.access_check", { name: notice.name })
              : tSession("session.access_enter", { name: notice.name })}
      </div>
      {purpose && <div class="dim access-purpose">{tSession("session.access_purpose", { purpose })}</div>}
      {!keyFile && (
        <>
          <code class="access-path">{notice.path}</code>
          <CopyButton text={notice.path} />
        </>
      )}
      <div class="access-proposal-actions">
        {sessionFrame.accessProposals?.setup && (
          <Button variant="primary" onClick={() => sessionFrame.accessProposals?.setup?.(notice.name, notice.rule ? "sudo" : notice.access, notice.present)}>
            {tSession("session.access_setup")}
          </Button>
        )}
        <button type="button" class="link-btn access-ask" onClick={() => askAgentForInstructions(sessionFrame, notice, project)}>
          {tSession("session.access_ask")}
        </button>
      </div>
    </div>
  );
}
