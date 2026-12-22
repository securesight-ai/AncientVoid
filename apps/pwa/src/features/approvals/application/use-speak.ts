import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { t, type I18nKey } from "../../../shared/i18n/index.ts";
import { useApprovalsFrame } from "./frame-context.ts";
import type { ApprovalsTtsStatus } from "./ports.ts";

/** UI-Entscheidung aus dem Hub-Status: nennt der Knopf einen Grund, ist er aus. */
export function ttsBlockReason(status: ApprovalsTtsStatus): "tts.reason_unconfigured" | "tts.reason_unreachable" | null {
  if (status.available) return null;
  return status.checkedMsAgo !== undefined ? "tts.reason_unreachable" : "tts.reason_unconfigured";
}

export type SpeakPhase = "idle" | "loading" | "playing" | "error";

/** EPIC-P75 (ADR-0097): Vorlesen mit Phase, Sperrgrund aus dem Hub-Status und Kürzung. `toggle` startet,
 * ein zweiter Aufruf beim Abspielen stoppt; eine veraltete Wiedergabe setzt keine Phase mehr. */
export function useSpeak(text: string) {
  const { tts } = useApprovalsFrame();
  const [phase, setPhase] = useState<SpeakPhase>("idle");
  const [blocked, setBlocked] = useState<I18nKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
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

  return { phase, blocked, error, truncated, toggle };
}
