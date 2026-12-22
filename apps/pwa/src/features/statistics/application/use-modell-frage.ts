import type { InferenceAskResult, InferenceModelStatus } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { useStatisticsFrame } from "./frame-context.ts";

/** BUG-0258: Status des gebundenen Modells und die Frage an es. */
export function useModellFrage() {
  const statisticsFrame = useStatisticsFrame();
  const [status, setStatus] = useState<InferenceModelStatus | null>(null);
  const [frage, setFrage] = useState("");
  const [busy, setBusy] = useState(false);
  const [antwort, setAntwort] = useState<InferenceAskResult | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    void statisticsFrame.api.inferenceModelStatus().then(setStatus).catch(() => setStatus(null));
  }, [antwort]);

  const stellen = async () => {
    const text = frage.trim();
    if (!text || busy) return;
    setBusy(true);
    setFehler(null);
    try {
      setAntwort(await statisticsFrame.api.inferenceAsk(text));
    } catch (err) {
      setFehler(err instanceof Error ? err.message : "Fragen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  return { status, frage, setFrage, busy, antwort, fehler, stellen };
}
