import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { type AdapterInfo } from "../domain/hub-dto.ts";
import { secondOpinionRefusal, type SecondOpinionPreviewDto, type SecondOpinionSubject, type SecondOpinionWunsch } from "../domain/second-opinion-dto.ts";
import { useSecondOpinionOnline } from "../application/use-second-opinion.ts";
import { useSessionApi } from "../application/use-session-api.ts";
import { Button, Sheet } from "../../../shared/ui/index.ts";
import { tSession } from "../i18n.ts";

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
        <button type="button" class="tool-pane-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>
          ×
        </button>
      </div>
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
  const api = useSessionApi();
  const online = useSecondOpinionOnline();
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [target, setTarget] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<{ id: string }[]>([]);
  const [blind, setBlind] = useState(false);
  const [extra, setExtra] = useState("");
  // Einmal je Dialog: dieselbe Anfrage-ID macht Wiederholen sicher (gleicher Inhalt heißt bekannter Stand, nie ein zweiter Start).
  const [requestId] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<SecondOpinionPreviewDto | null>(null);
  const [busy, setBusy] = useState<"" | "vorschau" | "senden">("");
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .adapters()
      .then((all) => alive && setAdapters(all.filter((a) => a.capabilities.features.isolatedReview === true)))
      .catch(() => alive && setError(tSession("session.so_targets_unreachable")));
    return () => {
      alive = false;
    };
  }, [api]);

  const chosen = adapters.find((a) => a.id === target);
  const canPickModel = chosen?.capabilities.features.modelChoice === "start";
  useEffect(() => {
    setModel("");
    setModels([]);
    if (!target || !canPickModel) return;
    let alive = true;
    api.adapterModels(target).then((r) => alive && setModels(r.models ?? [])).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, target, canPickModel]);

  const wunsch = (): SecondOpinionWunsch => ({
    requestId,
    kind,
    subject,
    adapter: target,
    model: canPickModel && model ? model : null,
    blind,
    ...(extra.trim() ? { chosen: [{ name: "ergaenzung", label: tSession("session.so_extra"), ref: tSession("session.so_extra_ref"), text: extra.trim() }] } : {}),
  });

  /** Eine Ablehnung des Hubs: ihr Satz; eine veraltete Freigabe oder ein veralteter Diff verlangen eine neue Vorschau. */
  const refused = (err: unknown): void => {
    const { status, text } = secondOpinionRefusal(err);
    const e = err as { error?: unknown } | null;
    const code = typeof e?.error === "string" ? e.error : "";
    setError(code === "revision_mismatch" ? tSession("session.so_revision_stale") : text);
    setStale(code === "revision_mismatch");
    if (status === 409) setPreview(null);
  };

  const vorschau = async (): Promise<void> => {
    setBusy("vorschau");
    setError(null);
    setStale(false);
    try {
      setPreview(await api.secondOpinionPreview(sessionId, wunsch()));
    } catch (err) {
      refused(err);
    } finally {
      setBusy("");
    }
  };

  const senden = async (): Promise<void> => {
    if (!preview) return;
    setBusy("senden");
    setError(null);
    try {
      await api.secondOpinionSend(sessionId, { ...wunsch(), consent: preview.consent });
      // Die Karte entsteht aus dem Journal der Quelle, nicht aus dieser Antwort — gleich neu lesen.
      void api.secondOpinionStand(sessionId).refresh();
      onClose();
    } catch (err) {
      refused(err);
      setBusy("");
    }
  };

  return (
    <div class="second-opinion-form">
      <label>
        {tSession("session.so_target")}
        <select value={target} onChange={(e) => { setTarget((e.target as HTMLSelectElement).value); setPreview(null); }} aria-label={tSession("session.so_target_label")}>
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
          <select value={model} onChange={(e) => { setModel((e.target as HTMLSelectElement).value); setPreview(null); }} aria-label={tSession("session.so_model_label")}>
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
        <input type="checkbox" checked={blind} onChange={(e) => { setBlind((e.target as HTMLInputElement).checked); setPreview(null); }} />
        {tSession("session.so_blind")}
      </label>
      <label class="second-opinion-extra" title={tSession("session.so_extra_hint")}>
        {tSession("session.so_extra")}
        <textarea rows={3} value={extra} maxLength={4000} onInput={(e) => { setExtra((e.target as HTMLTextAreaElement).value); setPreview(null); }} aria-label={tSession("session.so_extra")} />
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
        <Button disabled={busy !== "" || !online || !target} onClick={() => void vorschau()} title={tSession("session.so_preview_hint")}>
          {busy === "vorschau" ? tSession("session.so_previewing") : tSession("session.so_preview")}
        </Button>
        <Button disabled={busy !== "" || !online || !target || !preview} onClick={() => void senden()} variant="primary" class={busy === "senden" ? "busy" : undefined} title={preview ? tSession("session.so_send_hint", { "target": target }) : tSession("session.so_send_first")}>
          {busy === "senden" ? tSession("session.so_sending") : tSession("session.so_send")}
        </Button>
        <Button disabled={busy !== ""} onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}
