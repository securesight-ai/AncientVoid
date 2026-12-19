/** Kopie aus shared/SpeakButton.tsx (EPIC-P112 T112.83) — TTS über application/frame. */
import { t, type I18nKey } from "../../../shared/i18n/index.ts";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useApprovalsFrame } from "../application/frame-context.ts";
import type { ApprovalsTtsStatus } from "../application/ports.ts";
import { tApprovals } from "../i18n.ts";

/** UI-Entscheidung aus dem Hub-Status: nennt der Knopf einen Grund, ist er aus. */
export function ttsBlockReason(status: ApprovalsTtsStatus): "tts.reason_unconfigured" | "tts.reason_unreachable" | null {
  if (status.available) return null;
  return status.checkedMsAgo !== undefined ? "tts.reason_unreachable" : "tts.reason_unconfigured";
}

type Phase = "idle" | "loading" | "playing" | "error";

/**
 * EPIC-P75 (ADR-0097): Vorlesen-Knopf an Freigabe-Fragen.
 * Der Tipp ist die Autoplay-Geste; ein zweiter Tipp stoppt.
 */
export function SpeakButton({ text, class: cls }: { text: string; class?: string }) {
  const approvalsFrame = useApprovalsFrame();
  const [phase, setPhase] = useState<Phase>("idle");
  const [blocked, setBlocked] = useState<I18nKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const tts = approvalsFrame.tts;
  const truncated = useMemo(() => tts.clipToTtsCap(text).truncated, [text, tts]);

  useEffect(() => {
    let alive = true;
    void tts.ttsStatus().then((status) => {
      if (alive) setBlocked(ttsBlockReason(status));
    });
    return () => {
      alive = false;
    };
  }, [tts]);

  const toggle = async () => {
    if (phase === "playing") {
      tts.ttsPlayer.stop();
      return;
    }
    if (phase === "loading") return;
    const mine = ++run.current;
    setPhase("loading");
    setError(null);
    try {
      const clipped = tts.clipToTtsCap(text);
      const handle = await tts.ttsPlayer.speak(clipped.text);
      if (run.current !== mine) return;
      setPhase("playing");
      await handle.ended;
      if (run.current !== mine) return;
      setPhase("idle");
    } catch (err) {
      if (run.current !== mine) return;
      setError(err instanceof Error ? err.message : t("tts.error"));
      setPhase("error");
    }
  };

  const label =
    phase === "loading"
      ? t("common.loading_dots")
      : phase === "playing"
        ? tApprovals("approvals.stop")
        : phase === "error"
          ? t("tts.error")
          : blocked
            ? tApprovals(blocked === "tts.reason_unconfigured" ? "approvals.play_setup" : "approvals.play_offline")
            : tApprovals("approvals.play");
  const hint = phase === "error" && error ? error : blocked ? t(blocked) : truncated ? tApprovals("approvals.truncated_title") : undefined;

  return (
    <>
      <button
        type="button"
        class={`link-btn tts-btn${cls ? ` ${cls}` : ""}`}
        data-testid="tts-play"
        data-phase={phase}
        disabled={blocked !== null || phase === "loading"}
        title={hint ?? undefined}
        aria-label={`${tApprovals("approvals.play")}${truncated ? ` — ${tApprovals("approvals.truncated")}` : ""}${hint ? ` — ${hint}` : ""}`}
        onClick={(ev) => {
          ev.stopPropagation();
          void toggle();
        }}
      >
        {phase === "playing" ? "⏸" : "▶"} {label}
      </button>
      {truncated && phase !== "idle" && <span class="dim tts-cut">{tApprovals("approvals.truncated")}</span>}
      {phase === "error" && error && <span class="dim tts-err">{error}</span>}
    </>
  );
}
