import { useState } from "preact/hooks";
import type { PlayerSource } from "@ancientvoid/contracts";
import { useMediaFrame } from "./frame-context.ts";
import { tMedia } from "../i18n.ts";

/** Radio/Suche abspielen; ein Start zur Zeit, Fehler als Text. */
export function usePlaySource(disabled: boolean) {
  const { player } = useMediaFrame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const play = async (source: PlayerSource) => {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      await player.playSource(source);
    } catch (err) {
      setError(err instanceof Error ? err.message : tMedia("media.not_available"));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, play };
}
