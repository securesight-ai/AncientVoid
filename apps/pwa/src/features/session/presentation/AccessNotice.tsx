import { t } from "../../../shared/i18n/index.ts";
import { type NormalizedEvent } from "../../../shared/session/ws.ts";
import { accessInstructionPrompt, accessPurposeLabel } from "./access-instruction.ts";
import type { AccessKind } from "@ancientvoid/contracts";
import { sessionDevice, openNewSession } from "../application/frame.ts";
import { CopyButton } from "./CopyButton.tsx";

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
function askAgentForInstructions(notice: Access, project: string | undefined): void {
  sessionDevice().preselectPrompt(accessInstructionPrompt(notice));
  if (project) sessionDevice().preselectProject(project);
  openNewSession();
}

/** EPIC-P97: where to enter the access by hand — path and entry name, never a value. */
export function AccessNotice({ event, notice, time, project }: { event: NormalizedEvent; notice: Access; time: string; project?: string }) {
  const keyFile = notice.name === "PRIVATE_KEY";
  const purpose = accessPurposeLabel(notice.access);
  const title =
    notice.kind === "access.secret_seen" ? t("session.access_secret_seen") : notice.present ? t("session.access_failed") : t("session.access_needed");
  return (
    <div class="event system access-notice" data-seq={event.seq} data-testid="access-notice">
      <div class="meta">
        <span>#{event.seq} · {event.type}</span>
        <span>{time}</span>
      </div>
      <strong class="access-title">{title}</strong>
      <div class="summary prose">
        {keyFile
          ? t("session.access_key_file")
          : notice.rule
            ? t("session.access_sudo_rule")
            : notice.present
              ? t("session.access_check", { name: notice.name })
              : t("session.access_enter", { name: notice.name })}
      </div>
      {purpose && <div class="dim access-purpose">{t("session.access_purpose", { purpose })}</div>}
      {!keyFile && (
        <>
          <code class="access-path">{notice.path}</code>
          <CopyButton text={notice.path} />
        </>
      )}
      <button type="button" class="link-btn access-ask" onClick={() => askAgentForInstructions(notice, project)}>
        {t("session.access_ask")}
      </button>
    </div>
  );
}
