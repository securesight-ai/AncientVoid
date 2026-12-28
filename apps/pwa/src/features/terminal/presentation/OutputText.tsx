import { Button, Modal } from "../../../shared/ui/index.ts";
import { t, tTerminal } from "../i18n.ts";

/** EPIC-P128 T128.4: Verlauf als gewöhnlicher Text. Markieren geht hier mit den Griffen des Geräts. */
export function OutputText({ text, copied, onCopy, onClose }: { text: string; copied: boolean; onCopy: () => void; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} label={tTerminal("terminal.as_text_title")} title={tTerminal("terminal.as_text_title")} testid="terminal-text">
      <pre class="terminal-text-body" tabIndex={0}>{text || tTerminal("terminal.as_text_empty")}</pre>
      <div class="ui-modal-actions">
        <Button onClick={onClose}>{t("common.close")}</Button>
        <Button variant="primary" disabled={!text} onClick={onCopy}>{tTerminal(copied ? "terminal.copied" : "terminal.copy_all")}</Button>
      </div>
    </Modal>
  );
}
