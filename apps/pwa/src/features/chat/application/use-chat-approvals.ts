import { useEffect, useRef, useState } from "preact/hooks";
import type { ApprovalRequest } from "@ancientvoid/contracts";
import type { ChatConversation } from "./conversation.ts";

/**
 * Chat-Fassade WP4 — die offenen Freigaben dieser Sitzung.
 *
 * Nur bei wartender Freigabe wird gefragt; jeder neue Ereignis-Stromstoß lädt sofort nach,
 * sonst ein langsamer Fallback-Takt. Ein Fehlschlag lässt die Karte stehen (nie „nichts
 * offen“ erfinden), eine abgelaufene Freigabe verschwindet zur Frist.
 */
const APPROVALS_POLL_MS = 10_000;
const EXPIRY_SLACK_MS = 250;

function same(a: ApprovalRequest[], b: ApprovalRequest[]): boolean {
  return a.length === b.length && a.every((one, i) => one.id === b[i]?.id && one.status === b[i]?.status);
}

export interface ChatApprovalsView {
  items: ApprovalRequest[];
  reload(): void;
}

export function useChatApprovals(
  conversation: ChatConversation,
  sessionId: string | null,
  waiting: boolean,
  changeSeq: number,
): ChatApprovalsView {
  const [items, setItems] = useState<ApprovalRequest[]>([]);
  const generation = useRef(0);
  const load = (onlyPending: boolean): void => {
    if (sessionId === null) return;
    const mine = generation.current;
    void conversation
      .approvals(sessionId)
      .then((rows) => {
        if (mine !== generation.current) return;
        const next = onlyPending ? rows.filter((one) => one.status === "pending") : rows;
        setItems((prev) => (same(prev, next) ? prev : next));
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    generation.current += 1;
    if (!waiting || sessionId === null) {
      setItems([]);
      return;
    }
    load(false);
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") load(true);
    }, APPROVALS_POLL_MS);
    return () => {
      generation.current += 1;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation, sessionId, waiting, changeSeq]);

  const expiry = items.length === 0 ? Number.NaN : Math.min(...items.map((one) => Date.parse(one.timeoutAt)));
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(() => load(true), Math.max(0, expiry - Date.now() + EXPIRY_SLACK_MS));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation, sessionId, expiry]);

  return { items, reload: () => load(false) };
}
