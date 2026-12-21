import { useEffect, useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import type { LeadTarget } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { Button, Sheet } from "../../../shared/ui/index.ts";
import { leadOrderId } from "../application/lead-order-id.ts";
import { useOnline } from "../application/use-online.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { type AdapterInfo } from "../domain/hub-dto.ts";
import { leadChain } from "../domain/lead.ts";
import { type SessionRecord } from "../domain/session-dto.ts";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


type LeadHandoverApi = Pick<SessionAwareApi, "handoverDraft" | "handoverLead" | "adapters" | "adapterModels" | "sessions">;

const text = (e: unknown) => (e instanceof Error ? e.message : String(e));
const titel = (s: SessionRecord) => s.focus?.text ?? s.title ?? s.adapter;

/** Was „Hier weiterarbeiten“ von der Quelle liest — die Übersicht reicht ihre Session-Sicht durch (kein Feature→Feature-Import). */
type LeadHandoverSource = Pick<SessionRecord, "id" | "adapter" | "hostId">;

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
        <button type="button" class="tool-pane-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>
          ×
        </button>
      </div>
      <LeadHandoverForm session={session} api={sessionFrame.sessionApiFor(session.hostId)} onCancel={onClose} onMoved={onMoved} />
    </Sheet>,
    document.body,
  );
}

function LeadHandoverForm({ session, api, onCancel, onMoved }: { session: LeadHandoverSource; api: LeadHandoverApi; onCancel: () => void; onMoved: (targetId: string) => void }) {
  const [kind, setKind] = useState<"new" | "existing">("new");
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [adapter, setAdapter] = useState(session.adapter);
  const [model, setModel] = useState("");
  const [models, setModels] = useState<{ id: string }[]>([]);
  const [linked, setLinked] = useState<SessionRecord[]>([]);
  const [existing, setExisting] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const online = useOnline();
  // Die Auftrags-ID gehört zum Inhalt: derselbe Inhalt nach einem abgebrochenen Versuch ist derselbe
  // Auftrag (der Hub meldet den bekannten Stand), anderer Inhalt braucht eine neue ID (ADR-0155 §1).
  const sent = useRef<{ content: string; id: string } | null>(null);

  // Ein Netzfehler wäre keine Aussage: ohne Verbindung lädt das Formular nichts, online lädt es nach. Ein leerer
  // Übergabetext bekommt dann den Stand des Hubs, eigener Text bleibt.
  useEffect(() => {
    let alive = true;
    if (!online) return;
    setError(null);
    api.adapters()
      .then((all) => {
        if (!alive) return;
        setAdapters(all);
        if (!all.some((a) => a.id === session.adapter) && all[0]) setAdapter(all[0].id);
      })
      .catch((e: unknown) => alive && setError(text(e)));
    api.handoverDraft(session.id).then((d) => alive && setPrompt((vorher) => vorher || d.prompt)).catch((e: unknown) => alive && setError(text(e)));
    api.sessions()
      .then((all) => {
        if (!alive) return;
        const chain = leadChain(session.id, all);
        setLinked(all.filter((s) => s.id !== session.id && chain.has(s.id) && !s.archived));
      })
      .catch((e: unknown) => alive && setError(text(e)));
    return () => {
      alive = false;
    };
  }, [api, session.id, session.adapter, online]);

  const canPickModel = adapters.find((a) => a.id === adapter)?.capabilities.features.modelChoice === "start";
  useEffect(() => {
    if (!adapter || !canPickModel || !online) return;
    let alive = true;
    api.adapterModels(adapter).then((r) => alive && setModels(r.models ?? [])).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, adapter, canPickModel, online]);

  const ready = prompt.trim().length > 0 && (kind === "new" ? adapter !== "" : existing !== "");
  const go = async () => {
    if (!online) return;
    setBusy(true);
    setError(null);
    try {
      const target: LeadTarget =
        kind === "new" ? { kind: "new", adapter, model: canPickModel && model ? model : null } : { kind: "existing", sessionId: existing };
      const content = JSON.stringify([target, prompt]);
      if (sent.current?.content !== content) sent.current = { content, id: leadOrderId() };
      const outcome = await api.handoverLead(session.id, { requestId: sent.current.id, target, prompt });
      onMoved(outcome.to);
    } catch (e) {
      setError(text(e));
      setBusy(false);
    }
  };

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
              onChange={(e) => {
                setAdapter((e.target as HTMLSelectElement).value);
                setModel("");
                setModels([]);
              }}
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
