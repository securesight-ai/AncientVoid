import { useEffect, useState } from "preact/hooks";
import { useApprovalsFrame } from "./frame-context.ts";
import type { ApprovalRequest } from "./ports.ts";

/** Was offen ist, meldet die Shell (`onPendingChange`); dieser Takt holt nur nach, was sich ohne neue Anfrage ändert. */
const HISTORY_MS = 30_000;

/** Die globale Freigabe-Inbox: lädt sofort und bei jeder Änderung der offenen Anfragen; 501 heißt „nicht eingerichtet“. */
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
        // Ein Aussetzer leert die Liste nicht — „nichts offen“ wäre eine falsche Auskunft.
        setItems((prev) => prev ?? []);
      });
  };

  useEffect(() => {
    reload();
    const off = approvalsFrame.onPendingChange(reload);
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") reload();
    }, HISTORY_MS);
    return () => {
      off();
      clearInterval(timer);
    };
  }, []);

  return { items, unsupported, reload };
}
