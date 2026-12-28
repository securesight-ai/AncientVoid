import { Button, Modal } from "../../../shared/ui/index.ts";
import type { PasteReview } from "../application/use-terminal-clipboard.ts";
import { lineCount } from "../domain/paste.ts";
import { t, tTerminal } from "../i18n.ts";

/** EPIC-P128 T128.5: Mehrere Zeilen erst zeigen und bearbeiten lassen. Es geht nie ein Enter mit. */
export function PasteDialog({ review, target, connected }: { review: PasteReview; target: string; connected: boolean }) {
  const holds = review.targetHolds();
  const lines = lineCount(review.text);
  const needsOneLine = holds && lines > 1 && !review.bracketed();
  return (
    <Modal open onClose={review.cancel} label={tTerminal("terminal.paste_title")} title={tTerminal("terminal.paste_title")} testid="terminal-paste">
      <p class="terminal-paste-target">
        {tTerminal("terminal.paste_target", { target })} · {tTerminal(lines === 1 ? "terminal.paste_line" : "terminal.paste_lines", { n: lines })}
      </p>
      <textarea
        class="terminal-paste-text"
        aria-label={tTerminal("terminal.paste_text")}
        value={review.text}
        rows={8}
        spellcheck={false}
        autocapitalize="off"
        onInput={(e) => review.edit(e.currentTarget.value)}
      />
      {!holds && <p class="ui-error" role="alert">{tTerminal(connected ? "terminal.paste_target_changed" : "terminal.paste_offline")}</p>}
      {needsOneLine && <p class="ui-error" role="alert">{tTerminal("terminal.paste_unsafe")}</p>}
      {holds && !needsOneLine && <p class="dim">{tTerminal("terminal.paste_no_enter")}</p>}
      <div class="ui-modal-actions">
        <Button onClick={review.cancel}>{t("common.cancel")}</Button>
        {holds || !connected ? (
          <Button variant="primary" disabled={!review.canSend()} onClick={review.confirm}>{tTerminal("terminal.paste")}</Button>
        ) : (
          <Button variant="primary" onClick={review.retarget}>{tTerminal("terminal.paste_retarget", { target })}</Button>
        )}
      </div>
    </Modal>
  );
}
