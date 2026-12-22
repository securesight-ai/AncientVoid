import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { type SessionRecord } from "../domain/session-dto.ts";
import { type HandoverApi, type HandoverSource, useHandoverForm, useHandoverRepair } from "../application/use-handover.ts";

export type { HandoverApi, HandoverSource };
import { HANDOVER_CATEGORIES, type ProviderFailure } from "../domain/handover.ts";
import { Button, Sheet } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";

/**
 * EPIC-P21 T21.2: a provider failure (login expired, rate limit, quota) is shown in words, and the work can
 * move to another provider/harness/model with one tap. Nothing switches silently: the target is chosen and the
 * text the next agent starts from is shown, editable, before anything starts.
 */
export function HandoverBar({ failure, session, api, onHandedOver, onRepaired }: { failure: ProviderFailure; session: SessionRecord; api: HandoverApi; onHandedOver: (created: SessionRecord) => void; onRepaired: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const { repairing, error, repair } = useHandoverRepair(api, session.id, onRepaired);
  if (!HANDOVER_CATEGORIES.has(failure.category)) return null;
  return (
    <div class="handover-bar" role="alert">
      <div >
        <strong>{failure.title}</strong>
        <span class="dim"> — {failure.detail}</span>
      </div>
      {failure.category === "session" && (
        <Button  disabled={repairing} onClick={() => void repair()} variant="primary" class={repairing ? "busy" : undefined}>
          {repairing ? tSession("session.repaired") : tSession("session.continue_here")}
        </Button>
      )}
      {!open && (
        <Button onClick={() => setOpen(true)}>
          {tSession("session.hand_over_to_other")}
        </Button>
      )}
      {open && <HandoverForm session={session} api={api} onCancel={() => setOpen(false)} onHandedOver={onHandedOver} />}
      {error && <div class="error">{error}</div>}
    </div>
  );
}

/**
 * Übergabe aus der Übersichtskarte (ADR-0039): dasselbe zentrierte Modal wie
 * „Neue Session“ (BUG-0291) — Titel + ✕, Hinterlegung über dem ganzen
 * Fenster. Der Übergabetext (Hub-Entwurf) steht schon im Textfeld. Als
 * Body-Portal (Muster Anhang-Ansicht) hängt es nicht mehr im Karten-DOM:
 * Dort fing die Tiefenebene (transform auf .app-page) das Blatt in einem
 * Stapelzusammenhang unter dem Dock ein — Klicks auf die Knöpfe gingen an
 * den Dock, die Hinterlegung deckte nur die App-Spalte.
 */
export function HandoverModal({ session, api, onClose, onHandedOver }: { session: HandoverSource; api: HandoverApi; onClose: () => void; onHandedOver: (created: SessionRecord) => void }) {
  return createPortal(
    <Sheet open onClose={onClose} label={t("common.handover")} variant="modal" testid="handover-modal" class="new-session-modal">
      <div class="new-session-modal-head">
        <h3>{t("common.handover")}</h3>
        {/* tool-pane-close: Zielflächengröße (--icon-target) wie die ×-Taste der Werkzeugfläche. */}
        <button type="button" class="tool-pane-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>
          ×
        </button>
      </div>
      {/* Die Quelle parkt der Hub beim Übergeben (SessionManager.handover) —
       * hier wird nur das Ziel gewählt und der Übergabetext gesichtet. */}
      <HandoverForm session={session} api={api} onCancel={onClose} onHandedOver={onHandedOver} />
    </Sheet>,
    document.body,
  );
}

export function HandoverForm({ session, api, onCancel, onHandedOver }: { session: HandoverSource; api: HandoverApi; onCancel: () => void; onHandedOver: (created: SessionRecord) => void }) {
  const { adapters, target, setTarget, model, setModel, models, canPickModel, prompt, setPrompt, busy, tightening, canUndo, error, tighten, undoTighten, go } = useHandoverForm(api, session, onHandedOver);

  return (
    <div class="handover-form">
      <label>
        {t("newsession.target")}
        <select value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value)} aria-label={tSession("session.target_provider")}>
          <option value="">{tSession("session.choose_dash")}</option>
          {adapters.map((a) => (
            <option key={a.id} value={a.id}>
              {a.id}
            </option>
          ))}
        </select>
      </label>
      {canPickModel && (
        <label>
          {t("common.model")}
          <select value={model} onChange={(e) => setModel((e.target as HTMLSelectElement).value)} aria-label={tSession("session.target_model")}>
            <option value="">{t("session.harness_default")}</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {tSession("session.handover_text_first_input")}
        <textarea rows={8} value={prompt} onInput={(e) => setPrompt((e.target as HTMLTextAreaElement).value)} aria-label={tSession("session.handover_text")} maxLength={3500} />
      </label>
      {error && <div class="error">{error}</div>}
      <div class="approval-actions">
        <Button  disabled={busy || tightening || !target || !prompt.trim()} onClick={() => void tighten()} title={target ? tSession("session.text_goes_to", { "target": target }) : tSession("session.choose_target_first")} class={tightening ? "busy" : undefined}>
          {tightening ? tSession("session.formulating") : tSession("session.tighten_with_model")}
        </Button>
        {canUndo && (
          <Button onClick={undoTighten}>
            {t("session.undo")}
          </Button>
        )}
        <Button  disabled={busy || !target || !prompt.trim()} onClick={() => void go()} variant="primary" class={busy ? "busy" : undefined}>
          {busy ? tSession("session.starting") : tSession("session.hand_over")}
        </Button>
        <Button disabled={busy} onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}
