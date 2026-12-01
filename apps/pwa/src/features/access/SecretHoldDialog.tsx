import { useEffect, useRef, useState } from "preact/hooks";
import type { SecretHold } from "@ancientvoid/contracts";
import { t } from "../../shared/i18n/index.ts";
import { copyIntoShelf } from "../../shared/clipboard-copy.ts";
import { onSecretHold } from "../../shared/secret-hold.ts";
import { Button, Modal } from "../../shared/ui/index.ts";

/**
 * EPIC-P97 T97.3: the hub held a message with a secret. Nothing was stored; the
 * draft stays. "Send anyway" is the second, deliberate action.
 */
export function SecretHoldDialog() {
  const [held, setHeld] = useState<SecretHold | null>(null);
  const [copied, setCopied] = useState(false);
  const answer = useRef<((send: boolean) => void) | null>(null);

  const settle = (send: boolean) => {
    answer.current?.(send);
    answer.current = null;
    setHeld(null);
    setCopied(false);
  };

  useEffect(
    () =>
      onSecretHold(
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
    <Modal open onClose={() => settle(false)} label={t("access.held_title")} title={t("access.held_title")} testid="secret-hold">
      <p class="ui-modal-text">{t("access.held_body", { names: held.names.join(", ") })}</p>
      <code class="access-path">{held.path}</code>
      <div class="ui-modal-actions">
        <Button class="ui-modal-cancel" onClick={() => settle(false)}>
          {t("access.held_back")}
        </Button>
        <Button onClick={() => void copyIntoShelf(held.path, "eintrag").then(setCopied)}>{copied ? t("session.copied") : t("access.copy_path")}</Button>
        <Button variant="danger" onClick={() => settle(true)}>
          {t("access.held_send")}
        </Button>
      </div>
    </Modal>
  );
}
