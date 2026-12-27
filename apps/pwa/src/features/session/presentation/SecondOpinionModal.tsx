import { useSecondOpinionForm } from "../application/use-second-opinion-form.ts";
import { t } from "../../../shared/i18n/index.ts";
import { createPortal } from "preact/compat";
import { type SecondOpinionSubject } from "../domain/second-opinion-dto.ts";
import { Button, Sheet } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";
import { BetaHint, BetaLabel } from "./BetaLabel.tsx";

/**
 * EPIC-P117 T117.12 / ADR-0155 §3 „Freigabe": eine Zweitmeinung anfordern — Ziel (nur Adapter mit
 * `isolatedReview`), Modell, Blindmodus. Gesendet wird nur, was die Vorschau gezeigt hat: „Senden" gibt es
 * erst nach ihr und nur online. Eine Ablehnung des Hubs steht da, mit ihrem Grund.
 */
export function SecondOpinionModal({
  sessionId,
  kind,
  subject,
  onClose,
}: {
  sessionId: string;
  kind: "message" | "diff";
  subject: SecondOpinionSubject;
  onClose: () => void;
}) {
  return createPortal(
    <Sheet open onClose={onClose} label={tSession("session.so_title")} variant="modal" testid="second-opinion-modal" class="new-session-modal second-opinion-modal">
      <div class="new-session-modal-head">
        <h3>{tSession("session.so_title")}</h3>
        <BetaLabel />
        <button type="button" class="tool-pane-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>
          ×
        </button>
      </div>
      <BetaHint />
      <SecondOpinionForm sessionId={sessionId} kind={kind} subject={subject} onClose={onClose} />
    </Sheet>,
    document.body,
  );
}

function SecondOpinionForm({
  sessionId,
  kind,
  subject,
  onClose,
}: {
  sessionId: string;
  kind: "message" | "diff";
  subject: SecondOpinionSubject;
  onClose: () => void;
}) {
  const { online, adapters, target, setTarget, model, setModel, models, canPickModel, blind, setBlind, extra, setExtra, preview, changed, busy, error, stale, showPreview, send } =
    useSecondOpinionForm(sessionId, kind, subject, onClose);

  return (
    <div class="second-opinion-form">
      <label>
        {tSession("session.so_target")}
        <select value={target} onChange={(e) => { setTarget((e.target as HTMLSelectElement).value); changed(); }} aria-label={tSession("session.so_target_label")}>
          <option value="">{tSession("session.so_choose_target")}</option>
          {adapters.map((a) => (
            <option key={a.id} value={a.id}>
              {a.id}
            </option>
          ))}
        </select>
      </label>
      {target && adapters.length === 0 && <div class="dim">{tSession("session.so_no_targets")}</div>}
      {canPickModel && (
        <label>
          {t("common.model")}
          <select value={model} onChange={(e) => { setModel((e.target as HTMLSelectElement).value); changed(); }} aria-label={tSession("session.so_model_label")}>
            <option value="">{tSession("session.so_model_default")}</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
              </option>
            ))}
          </select>
        </label>
      )}
      <label class="second-opinion-blind" title={tSession("session.so_blind_hint")}>
        <input type="checkbox" checked={blind} onChange={(e) => { setBlind((e.target as HTMLInputElement).checked); changed(); }} />
        {tSession("session.so_blind")}
      </label>
      <label class="second-opinion-extra" title={tSession("session.so_extra_hint")}>
        {tSession("session.so_extra")}
        <textarea rows={3} value={extra} maxLength={4000} onInput={(e) => { setExtra((e.target as HTMLTextAreaElement).value); changed(); }} aria-label={tSession("session.so_extra")} />
      </label>
      {adapters.length > 0 && target === "" && <div class="dim">{tSession("session.so_choose_target_hint")}</div>}
      {preview && (
        <div class="second-opinion-preview" data-testid="second-opinion-preview">
          <div class="dim">
            {tSession("session.so_bytes", { "n": preview.bytes })} · {tSession("session.so_parts", { "n": preview.parts.length })}
          </div>
          <pre class="second-opinion-prompt" data-testid="second-opinion-prompt">
            {preview.prompt}
          </pre>
          {preview.missing.length > 0 && (
            <ul class="second-opinion-missing">
              {preview.missing.map((m) => (
                <li key={`${m.what}:${m.ref}`}>
                  {tSession("session.so_missing", { "what": m.what, "ref": m.ref })}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!online && <div class="review-warn">{tSession("session.so_offline_send")}</div>}
      {stale && <div class="review-warn" data-testid="second-opinion-stale">{tSession("session.so_stale_hint")}</div>}
      {error && (
        <div class="error" role="alert">
          {error}
        </div>
      )}
      <div class="approval-actions">
        <Button disabled={busy !== "" || !online || !target} onClick={() => void showPreview()} title={tSession("session.so_preview_hint")}>
          {busy === "vorschau" ? tSession("session.so_previewing") : tSession("session.so_preview")}
        </Button>
        <Button disabled={busy !== "" || !online || !target || !preview} onClick={() => void send()} variant="primary" class={busy === "senden" ? "busy" : undefined} title={preview ? tSession("session.so_send_hint", { "target": target }) : tSession("session.so_send_first")}>
          {busy === "senden" ? tSession("session.so_sending") : tSession("session.so_send")}
        </Button>
        <Button disabled={busy !== ""} onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}
