import { useEffect, useState } from "preact/hooks";
import { useNyxFrame } from "./frame-context.ts";
import type { NyxApproval, NyxSession } from "./ports.ts";
import { tNyx } from "../i18n.ts";

const POLL_MS = 3000;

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

/** Sessions und wartende Freigaben für das Nyx-Fenster; `reload` lädt sofort neu, sonst alle 3 s. */
export function useNyxQueue() {
  const { api: client } = useNyxFrame();
  const [sessions, setSessions] = useState<NyxSession[]>([]);
  const [approvals, setApprovals] = useState<NyxApproval[]>([]);
  const [online, setOnline] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [fleet, pending] = await Promise.all([
          client.fleet().catch(async () => ({ sessions: await client.sessions() })),
          client.approvals("pending").catch(() => [] as NyxApproval[]),
        ]);
        if (!alive) return;
        setSessions(fleet.sessions);
        setApprovals(pending);
        setOnline(true);
      } catch {
        if (alive) setOnline(false);
      }
    };
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [tick]);
  return { sessions, approvals, online, reload: () => setTick((n) => n + 1) };
}
