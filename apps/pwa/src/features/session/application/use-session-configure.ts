import { useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import type { SessionRecord } from "../domain/session-dto.ts";
import { tSession } from "../i18n.ts";
import type { SessionAwareApi } from "./ports.ts";
import { useAdapterModels } from "./use-session-data.ts";

/**
 * ADR-0033: Modus und Modell einer Session umstellen. `change(patch)` schickt die Wahl an den Hub; gelingt
 * sie, geht der Patch an `onChanged` (und ein neues Modell an `warm`, damit ein lokales Modell hochfährt),
 * sonst steht der Grund in `error`. Die Modelle des Adapters liefert `useAdapterModels`.
 */
export function useSessionConfigure(api: SessionAwareApi, session: SessionRecord, listModels: boolean, onChanged: (patch: Partial<SessionRecord>) => void) {
  const models = useAdapterModels(api, session.adapter, listModels);
  const [warm, setWarm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = async (patch: { model?: string; permissionMode?: string; effort?: string | null }): Promise<void> => {
    setBusy(true);
    setError("");
    const ack = await api.steer(session.id, { kind: "configure", ...patch }).catch((err: unknown) => ({ ok: false, detail: err instanceof Error ? err.message : t("common.change_failed") }));
    setBusy(false);
    if (ack.ok) {
      onChanged(patch);
      if (patch.model !== undefined) setWarm(patch.model);
    } else setError(ack.detail ?? tSession("session.change_not_possible"));
  };
  return { models, warm, setWarm, busy, error, change };
}
