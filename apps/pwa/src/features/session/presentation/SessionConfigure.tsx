import { useAdapterModels, useSessionActions } from "../application/use-session-actions.ts";
import { EvoStart } from "./EvoStart.tsx";
import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { type HarnessFeatures } from "../domain/hub-dto.ts";
import { type SessionRecord } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "../application/ports.ts";
import { tSession } from "../i18n.ts";

/** ADR-0033: Namen, wie die Oberfläche sie zeigt; unbekannte Modi erscheinen unverändert. */
const MODE_LABEL: Record<string, string> = {
  auto: tSession("session.auto"),
  manual: tSession("session.ask"),
  plan: t("common.plan"),
  acceptEdits: tSession("session.edits_no_ask"),
  dontAsk: tSession("session.never_ask"),
  bypassPermissions: tSession("session.allow_all"),
};

/**
 * ADR-0033: Modus und Modell der Session, direkt über der Eingabe. Gezeigt wird
 * nur, was der Adapter meldet; der Wechsel gilt ab dem nächsten Zug.
 * EPIC-P117 (ADR-0155 §2): daneben „Nur diese Nachricht“ — eine Einmalwahl für die nächste Nachricht
 * aus der Eingabe, nur wenn der Hub `turnModel: "restart"` meldet (ein Alt-Hub ohne Feld: nichts).
 */
export function SessionConfigure({
  session,
  features,
  api,
  onChanged,
  turnModel,
  onTurnModel,
  online,
}: {
  session: SessionRecord;
  features: HarnessFeatures | null;
  api: SessionAwareApi;
  onChanged: (patch: Partial<SessionRecord>) => void;
  /** Die vorbereitete Einmalwahl (leer = die dauerhafte Wahl gilt) — Gerätezustand des Composers. */
  turnModel: string;
  onTurnModel: (model: string) => void;
  online: boolean;
}) {
  const modes = features?.permissionModes ?? [];
  const canModel = features?.modelSwitch === true;
  const canTurnModel = features?.turnModel === "restart";
  const models = useAdapterModels(api, session.adapter, canModel || canTurnModel);
  const actions = useSessionActions(api);
  const [warm, setWarm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");


  const once = canTurnModel && models.length > 0;
  if (modes.length === 0 && !canModel && !once) return null;

  const change = async (patch: { model?: string; permissionMode?: string }) => {
    setBusy(true);
    setError("");
    const ack = await actions.configure(session.id, patch).catch((err: unknown) => ({ ok: false, detail: err instanceof Error ? err.message : t("common.change_failed") }));
    setBusy(false);
    if (ack.ok) {
      onChanged(patch);
      if (patch.model !== undefined) setWarm(patch.model);
    }
    else setError(ack.detail ?? tSession("session.change_not_possible"));
  };

  const current = session.model ?? "";
  const known = models.some((m) => m.id === current);
  return (
    <div class="session-configure">
      {modes.length > 0 && (
        <label>
          <span class="lb">{t("common.mode")}</span>
          <select
            aria-label={t("common.mode")}
            title={session.permissionMode ? (MODE_LABEL[session.permissionMode] ?? session.permissionMode) : t("common.mode")}
            disabled={busy}
            value={session.permissionMode ?? ""}
            onChange={(e) => void change({ permissionMode: (e.target as HTMLSelectElement).value })}
          >
            {!session.permissionMode && <option value="">—</option>}
            {modes.map((m) => (
              <option key={m} value={m}>
                {MODE_LABEL[m] ?? m}
              </option>
            ))}
          </select>
        </label>
      )}
      {canModel && (
        <label>
          <span class="lb">{t("common.model")}</span>
          {models.length > 0 ? (
            <select aria-label={t("common.model")} title={current || t("common.standard")} disabled={busy} value={current} onChange={(e) => void change({ model: (e.target as HTMLSelectElement).value })}>
              {!current && <option value="">{t("common.standard")}</option>}
              {current && !known && <option value={current}>{current}</option>}
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label ?? m.id}
                </option>
              ))}
            </select>
          ) : (
            <span class="dim">{current || t("common.standard")}</span>
          )}
        </label>
      )}
      {once && (
        <label>
          <span class="lb">{tSession("session.turn_model_label")}</span>
          <select
            aria-label={tSession("session.turn_model_label")}
            title={tSession("session.turn_model_hint")}
            disabled={!online}
            value={turnModel}
            onChange={(e) => { onTurnModel(e.currentTarget.value); setWarm(e.currentTarget.value); }}
          >
            <option value="">{tSession("session.turn_model_default")}</option>
            {turnModel && !models.some((m) => m.id === turnModel) && <option value={turnModel}>{turnModel}</option>}
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label ?? m.id}
              </option>
            ))}
          </select>
        </label>
      )}
      {warm.startsWith("av-evo/") && <EvoStart key={warm} model={warm} api={api} />}
      {error && <div class="reply-error">{error}</div>}
    </div>
  );
}
