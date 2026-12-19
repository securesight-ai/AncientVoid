import type { ReplaySummary } from "../../../shared/session/stt-replay.ts";
import type { SttFrame } from "./frame.ts";
import { tStt } from "../i18n.ts";

/**
 * ADR-0092 (Nachtrag 21.11.2026): „neu erkennen“ lebt in der Ablage — dieselbe
 * Aufnahme ein zweites Mal durch die eigene Erkennung schicken und den alten Text
 * ersetzen, wenn er noch unveraendert im Feld steht. Kein zusätzlicher Platz am
 * Eingabefeld; die Zahl am Ablage-Knopf zeigt, dass etwas wartet.
 */

export interface ReplayActions {
  reRecognize: (aufnahme: ReplaySummary) => Promise<{ ok: boolean; note: string }>;
  discardReplay: (aufnahme: ReplaySummary) => Promise<void>;
}

/** Die Ablage-Aktionen je App-Instanz; `beschaeftigt` (Taste darf nicht zweimal drücken) lebt in der Closure. */
export function createReplayActions(frame: SttFrame): ReplayActions {
  let beschaeftigt = false;

  /**
   * Neu erkennen. Rueckgabe ist der Hinweis fuer die Ablage — ehrlich darueber, was
   * mit dem Feld passiert ist: ersetzt, angehaengt, oder gar nicht (kein Feld).
   */
  async function reRecognize(aufnahme: ReplaySummary): Promise<{ ok: boolean; note: string }> {
    if (beschaeftigt) return { ok: false, note: tStt("stt.already_running") };
    const voll = await frame.replays.getRecording(aufnahme.id);
    if (!voll) return { ok: false, note: tStt("stt.recording_gone") };
    beschaeftigt = true;
    try {
      const rec = await frame.engine.transcribe(voll.blob);
      if (!rec.text) return { ok: false, note: tStt("stt.none_again_kept") };
      const ergebnis = await frame.paste.replaceOrPasteTranscript(voll.text ?? "", rec.text, { origin: "diktat" });
      const wie = ergebnis.mode === "replace" ? tStt("stt.replaced") : voll.text ? tStt("stt.appended_manual") : tStt("stt.inserted");
      const wo = ergebnis.where === "pasted" ? "" : ` ${tStt("stt.clipboard_only")}`;
      await frame.replays.dropRecording(aufnahme.id);
      return { ok: true, note: `${rec.engine} · ${(rec.latencyMs / 1000).toFixed(1)} s · ${wie}${wo}` };
    } catch (err) {
      return { ok: false, note: `${err instanceof Error ? err.message : tStt("stt.rerecognize_failed")} — Aufnahme bleibt gemerkt` };
    } finally {
      beschaeftigt = false;
    }
  }

  async function discardReplay(aufnahme: ReplaySummary): Promise<void> {
    await frame.replays.dropRecording(aufnahme.id);
  }

  return { reRecognize, discardReplay };
}
