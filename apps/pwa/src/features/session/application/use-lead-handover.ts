import { useEffect, useRef, useState } from "preact/hooks";
import type { LeadTarget } from "@ancientvoid/contracts";
import type { AdapterInfo } from "../domain/hub-dto.ts";
import { leadChain } from "../domain/lead.ts";
import type { SessionRecord } from "../domain/session-dto.ts";
import { leadOrderId } from "./lead-order-id.ts";
import type { SessionAwareApi } from "./ports.ts";
import { errorText } from "./use-busy-action.ts";
import { useOnline } from "./use-online.ts";

export type LeadHandoverApi = Pick<SessionAwareApi, "handoverDraft" | "handoverLead" | "adapters" | "adapterModels" | "sessions">;

/** Was „Hier weiterarbeiten“ von der Quelle liest — die Übersicht reicht ihre Session-Sicht durch (kein Feature→Feature-Import). */
export type LeadHandoverSource = Pick<SessionRecord, "id" | "adapter" | "hostId">;

/**
 * EPIC-P117 T117.15 (ADR-0155 §4): das Formular „Hier weiterarbeiten“. Ein Netzfehler wäre keine Aussage: ohne
 * Verbindung lädt es nichts, online lädt es nach (Ziele, Entwurf des Hubs, verknüpfte Sitzungen); ein leerer
 * Übergabetext bekommt dann den Stand des Hubs, eigener Text bleibt. `go()` übergibt die Führung, `onMoved`
 * bekommt das Ziel. Dieselbe Auftrags-ID gilt für denselben Inhalt (der Hub meldet den bekannten Stand),
 * anderer Inhalt braucht eine neue (ADR-0155 §1).
 */
export function useLeadHandoverForm(api: LeadHandoverApi, session: LeadHandoverSource, onMoved: (targetId: string) => void) {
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
  const sent = useRef<{ content: string; id: string } | null>(null);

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
      .catch((e: unknown) => alive && setError(errorText(e)));
    api.handoverDraft(session.id).then((d) => alive && setPrompt((vorher) => vorher || d.prompt)).catch((e: unknown) => alive && setError(errorText(e)));
    api.sessions()
      .then((all) => {
        if (!alive) return;
        const chain = leadChain(session.id, all);
        setLinked(all.filter((s) => s.id !== session.id && chain.has(s.id) && !s.archived));
      })
      .catch((e: unknown) => alive && setError(errorText(e)));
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

  /** Ein anderes Ziel-Adapter: Modellwahl und -liste beginnen von vorn. */
  const pickAdapter = (id: string): void => {
    setAdapter(id);
    setModel("");
    setModels([]);
  };

  const ready = prompt.trim().length > 0 && (kind === "new" ? adapter !== "" : existing !== "");
  const go = async (): Promise<void> => {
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
      setError(errorText(e));
      setBusy(false);
    }
  };

  return { kind, setKind, adapters, adapter, pickAdapter, model, setModel, models, canPickModel, linked, existing, setExisting, prompt, setPrompt, busy, error, online, ready, go };
}
