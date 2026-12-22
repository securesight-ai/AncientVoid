import { type PcState } from "../domain/session-dto.ts";
import { tSession } from "../i18n.ts";

/** EPIC-P15 T15.4: command to see phone input in the open PC session. */
export function PcOpenNotice({ pc, resume }: { pc: PcState; resume?: { argv: string[]; ref: "native" | "token" } }) {
  if (!pc.open) return null;
  const short = (pc.nativeSessionId ?? "").slice(0, 8);
  // Display-only substitution (ADR-0036): a known provider id fills the
  // placeholder, an unknown one stays visible as such — never guessed.
  const resumeCmd = resume
    ? resume.argv
        .map((a) => (a === "{sessionId}" ? (pc.nativeSessionId ?? "<session-id>") : a === "{token}" ? "<resume-token>" : a))
        .join(" ")
    : `claude --resume ${pc.nativeSessionId}`;
  return (
    <div class="pc-open-notice dim" role="note">
      <strong>{tSession("session.open_on_pc")}{pc.name ? ` (${pc.name})` : ""}.</strong>{" "}
      {pc.kind === "background" ? (
        <>
          {tSession("session.background_session_live_with")} <code>{tSession("session.claude_attach")} {short}</code>.
        </>
      ) : (
        <>
          {tSession("session.what_you_send_shows_later")} <code>{resumeCmd}</code>.
        </>
      )}
    </div>
  );
}
