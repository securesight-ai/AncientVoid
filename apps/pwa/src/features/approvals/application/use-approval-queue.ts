import { useEffect, useState } from "preact/hooks";
import { useApprovalsFrame } from "./frame-context.ts";
import type { ApprovalRequest } from "./ports.ts";

const POLL_MS = 3000;

/** Die globale Freigabe-Inbox: lädt sofort und danach alle 3 s; 501 heißt „nicht eingerichtet“. */
export function useApprovalQueue() {
  const approvalsFrame = useApprovalsFrame();
  const [items, setItems] = useState<ApprovalRequest[] | null>(null);
  const [unsupported, setUnsupported] = useState(false);

  const reload = () => {
    approvalsFrame.api
      .approvals()
      .then((res) => setItems(res))
      .catch((err) => {
        if (err instanceof Error && err.message.includes("501")) setUnsupported(true);
        setItems([]);
      });
  };

  useEffect(() => {
    reload();
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  return { items, unsupported, reload };
}
