import { useEffect, useState } from "preact/hooks";
import { tSession } from "../i18n.ts";
import type { AdapterInfo } from "../domain/hub-dto.ts";
import type { SessionRecord } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "./ports.ts";
import { errorText } from "./use-busy-action.ts";
import { useTargetModels } from "./use-target-models.ts";

/** Schmale Naht für Übergabe-Formulare (kein vollständiger Client nötig). */
export type HandoverApi = Pick<
  SessionAwareApi,
  "repairSession" | "handoverDraft" | "handover" | "adapters" | "adapterModels" | "enhancePrompt"
>;

/** Was die Übergabe von der Quelle liest — die Übersicht reicht ihre Session-Sicht durch (kein Feature→Feature-Import). */
export type HandoverSource = Pick<SessionRecord, "id" | "adapter" | "project">;

/**
 * EPIC-P21 T21.2: „Hier weiterarbeiten“ nach einem Sitzungsfehler — der Hub repariert die Sitzung, danach
 * lädt die Ansicht neu (`onRepaired`). Eine Ablehnung des Hubs und ein Netzfehler stehen als Text da.
 */
export function useHandoverRepair(api: HandoverApi, sessionId: string, onRepaired: () => Promise<void>) {
  const [repairing, setRepairing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const repair = async (): Promise<void> => {
    setRepairing(true);
    setError(null);
    try {
      const ack = await api.repairSession(sessionId);
      if (!ack.ok) throw new Error(ack.detail ?? tSession("session.repair_failed"));
      await onRepaired();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setRepairing(false);
    }
  };
  return { repairing, error, repair };
}

/**
 * Das Übergabeformular (ADR-0039): Ziele, Modelle und der Entwurf des Hubs laden beim Öffnen (Abbruch beim
 * Unmount); „Mit Modell straffen“ formuliert den Text neu und merkt sich den alten (`undoTighten`);
 * `go()` übergibt. Nichts startet ohne das gewählte Ziel und den gesichteten Text.
 */
export function useHandoverForm(api: HandoverApi, session: HandoverSource, onHandedOver: (created: SessionRecord) => void) {
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [target, setTarget] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [tightening, setTightening] = useState(false);
  // Der Text vor dem Straffen — „Rückgängig“ stellt ihn wieder her.
  const [beforeTighten, setBeforeTighten] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.adapters().then((all) => alive && setAdapters(all.filter((a) => a.id !== session.adapter && a.capabilities.features.followUp !== undefined))).catch(() => undefined);
    api.handoverDraft(session.id).then((d) => alive && setPrompt(d.prompt)).catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
    };
  }, [api, session.id, session.adapter]);

  const chosen = adapters.find((a) => a.id === target);
  const canPickModel = chosen?.capabilities.features.modelChoice === "start";
  const { model, setModel, models } = useTargetModels(api, target, canPickModel);

  // Optional und nur auf Klick: das Ziel-Modell formuliert den Text neu. Der Text geht dafür an dieses Ziel
  // (ADR-0039: ohnehin das, was es als erste Eingabe bekäme); die Schwärzung von Schlüsseln lief schon im Entwurf.
  const tighten = async (): Promise<void> => {
    setTightening(true);
    setError(null);
    try {
      const result = await api.enhancePrompt(target, session.project, prompt);
      setBeforeTighten(prompt);
      setPrompt(result.enhanced.slice(0, 3500));
    } catch (e) {
      setError(e instanceof Error ? e.message : tSession("session.tighten_failed"));
    } finally {
      setTightening(false);
    }
  };

  const undoTighten = (): void => {
    if (beforeTighten === null) return;
    setPrompt(beforeTighten);
    setBeforeTighten(null);
  };

  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      onHandedOver(await api.handover(session.id, { adapter: target, ...(canPickModel && model ? { model } : {}), prompt }));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return { adapters, target, setTarget, model, setModel, models, canPickModel, prompt, setPrompt, busy, tightening, canUndo: beforeTighten !== null, error, tighten, undoTighten, go };
}
