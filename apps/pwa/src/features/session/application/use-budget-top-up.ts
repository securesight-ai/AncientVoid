import { useState } from "preact/hooks";
import { tSession } from "../i18n.ts";
import { useSessionApi } from "./use-session-api.ts";

/**
 * Budget-Aufstockung einer wegen Budget geparkten Sitzung (T2.7): Betrag, `busy` und die Rückmeldung.
 * Eine Freigabe-Antwort (422) wirft im Client — der genaue Grund steht trotzdem als Meldung da, denn
 * die Anfrage ist angekommen.
 */
export function useBudgetTopUp(sessionId: string, currentBudgetUsd: number | null) {
  const api = useSessionApi();
  const [amount, setAmount] = useState(String(((currentBudgetUsd ?? 1) * 2).toFixed(2)));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const submit = async (): Promise<void> => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return;
    setBusy(true);
    setMessage("");
    try {
      await api.requestBudgetTopUp(sessionId, value);
      setMessage(tSession("session.budget_topped_up"));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  return { amount, setAmount, busy, message, submit };
}
