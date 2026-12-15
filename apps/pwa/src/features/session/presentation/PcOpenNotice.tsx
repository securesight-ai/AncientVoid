import { useEffect, useState } from "preact/hooks";
import { type PcState } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { tSession } from "../i18n.ts";

const CLOSED: PcState = { open: false };

export function usePcState(api: SessionAwareApi, sessionId: string | null): PcState {
  const [sample, setSample] = useState<{ api: SessionAwareApi; sessionId: string; pc: PcState } | null>(null);
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;
    let closedInARow = 0;
    const load = () =>
      api
        .sessionPc(sessionId)
        .then((state) => {
          if (!alive) return;
          // BUG-0049: "closed" has to hold for three reads before the notice goes — one empty read
          // (a slow `claude agents`) must not make it blink and push the layout.
          closedInARow = state.open ? 0 : closedInARow + 1;
          if (!state.open && closedInARow < 3) return;
          setSample((prev) => (
            prev?.api === api && prev.sessionId === sessionId && prev.pc.open === state.open &&
              prev.pc.name === state.name && prev.pc.kind === state.kind && prev.pc.nativeSessionId === state.nativeSessionId
              ? prev
              : { api, sessionId, pc: state }
          ));
        })
        .catch(() => undefined); // ein Fehlschlag lässt den Hinweis stehen (BUG-0045)
    void load();
    const timer = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [sessionId, api]);
  return sample?.api === api && sample.sessionId === sessionId ? sample.pc : CLOSED;
}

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
