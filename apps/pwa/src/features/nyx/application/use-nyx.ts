import { useState } from "preact/hooks";
import { useNyxFrame } from "./frame-context.ts";
import { tNyx } from "../i18n.ts";

/** Eine Antwort auf eine wartende Anfrage — derselbe Weg wie Freigaben-Seite und Session (P21), kein zweiter. */
export function useNyxAnswer(approvalId: string, onDone: () => void) {
  const { api } = useNyxFrame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const answer = async (decision: "approve" | "reject", answers?: Record<string, string>) => {
    setBusy(true);
    setError("");
    try {
      await api.decideApproval(approvalId, decision, undefined, answers);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : tNyx("nyx.answer_failed"));
      setBusy(false);
    }
  };
  return { busy, error, answer };
}
