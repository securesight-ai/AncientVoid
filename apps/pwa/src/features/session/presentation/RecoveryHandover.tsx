import { useEffect, useRef } from "preact/hooks";
import { type SessionRecord } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { HandoverForm } from "./Handover.tsx";
import { tSession } from "../i18n.ts";

/** Native modal: focus trap, Escape, and controls above the fixed composer. */
export function RecoveryHandover({ session, api, onClose, onHandedOver }: {
  session: SessionRecord;
  api: SessionAwareApi;
  onClose: () => void;
  onHandedOver: (session: SessionRecord) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} class="recovery-handover" aria-label={tSession("session.hand_over_task")} onCancel={onClose}>
    <h2>{tSession("session.hand_over_task")}</h2>
    <HandoverForm session={session} api={api} onCancel={onClose} onHandedOver={onHandedOver} />
  </dialog>;
}
