/** Kopie aus shared/SpeakButton.tsx (EPIC-P112 T112.83) — TTS über application/frame. */
import { t } from "../../../shared/i18n/index.ts";
import { ttsBlockReason, useSpeak } from "../application/use-speak.ts";
import { tApprovals } from "../i18n.ts";

export { ttsBlockReason };

/**
 * EPIC-P75 (ADR-0097): Vorlesen-Knopf an Freigabe-Fragen.
 * Der Tipp ist die Autoplay-Geste; ein zweiter Tipp stoppt.
 */
export function SpeakButton({ text, class: cls }: { text: string; class?: string }) {
  const { phase, blocked, error, truncated, toggle } = useSpeak(text);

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
