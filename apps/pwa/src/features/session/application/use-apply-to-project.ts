import { useState } from "preact/hooks";
import { tSession } from "../i18n.ts";
import { useSessionApi } from "./use-session-api.ts";

/**
 * „Ins Projekt übernehmen“ mit Rückfrage: `ask()` öffnet die Rückfrage und räumt das alte Ergebnis weg,
 * `apply()` übernimmt die Änderungen der isolierten Sitzung und legt das Ergebnis (Erfolg oder Grund) ab.
 * Die Rückfrage schließt nach jedem Versuch.
 */
export function useApplyToProject(sessionId: string) {
  const api = useSessionApi();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const ask = (): void => {
    setResult(null);
    setConfirming(true);
  };
  const apply = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await api.applyToProject(sessionId);
      setResult(
        r.ok
          ? { ok: true, text: tSession("session.taken_over", { "files": r.files, "into": r.into, "commit": r.commit }) }
          : { ok: false, text: r.detail ?? tSession("session.take_over_failed") },
      );
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : tSession("session.take_over_failed") });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  return { confirming, setConfirming, busy, result, ask, apply };
}
