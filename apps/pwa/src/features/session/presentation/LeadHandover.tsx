import { createPortal } from "preact/compat";
import { t } from "../../../shared/i18n/index.ts";
import { Button, Sheet } from "../../../shared/ui/index.ts";
import { type LeadHandoverApi, type LeadHandoverSource, useLeadHandoverForm } from "../application/use-lead-handover.ts";
import { type SessionRecord } from "../domain/session-dto.ts";
import { tSession } from "../i18n.ts";
import { BetaHint, BetaLabel } from "./BetaLabel.tsx";
import { useSessionFrame } from "../application/frame-context.ts";


const titel = (s: SessionRecord) => s.focus?.text ?? s.title ?? s.adapter;

/**
 * EPIC-P117 T117.15 (ADR-0155 §4): „Hier weiterarbeiten“ aus dem Kartenmenü — dasselbe zentrierte Modal
 * wie die Übergabe (BUG-0291, Body-Portal). Die Quelle gibt die Führung ab: Ziel ist eine neue Session
 * (Adapter, Modell, Arbeitsort wie die Quelle) oder die Rückkehr in eine verknüpfte Session. Der
 * Übergabetext steht als Vorschau im Feld; nichts startet ohne „Hier weiterarbeiten“ (`lead: true`).
 * EPIC-P117 T117.21 (ADR-0155 §5): ohne Verbindung lädt das Formular nichts und der Versand ist gesperrt — es sagt
 * die Sperre statt eines Netzfehlers; ein offline gewähltes Ziel wirkt nicht. Online lädt es nach.
 */
export function LeadHandoverModal({ session, onClose, onMoved }: { session: LeadHandoverSource; onClose: () => void; onMoved: (targetId: string) => void }) {
  const sessionFrame = useSessionFrame();
  return createPortal(
    <Sheet open onClose={onClose} label={tSession("session.lead_title")} variant="modal" testid="lead-handover-modal" class="new-session-modal">
      <div class="new-session-modal-head">
        <h3>{tSession("session.lead_title")}</h3>
        <BetaLabel />
        <button type="button" class="tool-pane-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>
          ×
        </button>
      </div>
      <BetaHint />
      <LeadHandoverForm session={session} api={sessionFrame.sessionApiFor(session.hostId)} onCancel={onClose} onMoved={onMoved} />
    </Sheet>,
    document.body,
  );
}

function LeadHandoverForm({ session, api, onCancel, onMoved }: { session: LeadHandoverSource; api: LeadHandoverApi; onCancel: () => void; onMoved: (targetId: string) => void }) {
  const { kind, setKind, adapters, adapter, pickAdapter, model, setModel, models, canPickModel, linked, existing, setExisting, prompt, setPrompt, busy, error, online, ready, go } =
    useLeadHandoverForm(api, session, onMoved);

  return (
    <div class="lead-form">
      <label>
        {tSession("session.lead_target")}
        <select
          value={kind}
          onChange={(e) => setKind((e.target as HTMLSelectElement).value === "existing" ? "existing" : "new")}
          aria-label={tSession("session.lead_target")}
        >
          <option value="new">{tSession("session.lead_target_new")}</option>
          <option value="existing">{tSession("session.lead_target_existing")}</option>
        </select>
      </label>
      {kind === "new" ? (
        <>
          <label>
            {tSession("session.target_provider")}
            <select
              value={adapter}
              onChange={(e) => pickAdapter((e.target as HTMLSelectElement).value)}
              aria-label={tSession("session.target_provider")}
            >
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
        </>
      ) : (
        <label>
          {tSession("session.lead_pick_existing")}
          <select value={existing} onChange={(e) => setExisting((e.target as HTMLSelectElement).value)} aria-label={tSession("session.lead_pick_existing")}>
            <option value="">{linked.length === 0 ? tSession("session.lead_no_linked") : tSession("session.choose_dash")}</option>
            {linked.map((s) => (
              <option key={s.id} value={s.id}>
                {titel(s)} · {s.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
      )}
      <p class="dim">{tSession("session.lead_hint")}</p>
      <label>
        {tSession("session.handover_text_first_input")}
        <textarea rows={8} value={prompt} onInput={(e) => setPrompt((e.target as HTMLTextAreaElement).value)} aria-label={tSession("session.handover_text")} maxLength={3500} />
      </label>
      {!online && <div class="review-warn">{tSession("session.so_offline_send")}</div>}
      {error && <div class="error">{error}</div>}
      <div class="approval-actions">
        <Button disabled={busy || !online || !ready} onClick={() => void go()} variant="primary" class={busy ? "busy" : undefined}>
          {busy ? tSession("session.starting") : tSession("session.lead_confirm")}
        </Button>
        <Button disabled={busy} onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}
