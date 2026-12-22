import { useEffect, useRef, useState } from "preact/hooks";
import type { SecretHold } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { Button, Modal } from "../../../shared/ui/index.ts";
import { useAccessFrame } from "../application/frame-context.ts";
import { useCopyPath } from "../application/use-copy-path.ts";
import { tAccess } from "../i18n.ts";

/**
 * EPIC-P97 T97.3: the hub held a message with a secret. Nothing was stored; the
 * draft stays. "Send anyway" is the second, deliberate action.
 */
export function SecretHoldDialog() {
  const accessFrame = useAccessFrame();
  const [held, setHeld] = useState<SecretHold | null>(null);
  const { copied, copy, reset } = useCopyPath();
  const answer = useRef<((send: boolean) => void) | null>(null);

  const settle = (send: boolean) => {
    answer.current?.(send);
    answer.current = null;
    setHeld(null);
    reset();
  };

  useEffect(
    () =>
      accessFrame.secretHold.onSecretHold(
        (next) =>
          new Promise<boolean>((resolve) => {
            // A second hold replaces the first, which counts as "do not send".
            answer.current?.(false);
            answer.current = resolve;
            setHeld(next);
          }),
      ),
    [],
  );

  if (!held) return null;
  return (
    <Modal open onClose={() => settle(false)} label={tAccess("access.held_title")} title={tAccess("access.held_title")} testid="secret-hold">
      <p class="ui-modal-text">{tAccess("access.held_body", { names: held.names.join(", ") })}</p>
      <code class="access-path">{held.path}</code>
      <div class="ui-modal-actions">
        <Button class="ui-modal-cancel" onClick={() => settle(false)}>
          {tAccess("access.held_back")}
        </Button>
        <Button onClick={() => copy(held.path)}>{copied ? t("session.copied") : tAccess("access.copy_path")}</Button>
        <Button variant="danger" onClick={() => settle(true)}>
          {tAccess("access.held_send")}
        </Button>
      </div>
    </Modal>
  );
}
