import { useEffect, useState } from "preact/hooks";
import type { AdapterInfo } from "../domain/hub-dto.ts";
import { secondOpinionRefusal, type SecondOpinionPreviewDto, type SecondOpinionSubject, type SecondOpinionWunsch } from "../domain/second-opinion-dto.ts";
import { tSession } from "../i18n.ts";
import { useOnline } from "./use-online.ts";
import { useSessionApi } from "./use-session-api.ts";
import { useTargetModels } from "./use-target-models.ts";

/**
 * EPIC-P117 T117.12 / ADR-0155 §3 „Freigabe“: das Formular einer Zweitmeinung — Ziele (nur Adapter mit
 * `isolatedReview`), Modell, Blindmodus, Zusatz. Gesendet wird nur, was die Vorschau gezeigt hat: `send()` geht
 * erst nach ihr (`preview` gesetzt); jede Änderung am Wunsch verwirft sie (`changed()`). Eine Ablehnung des Hubs
 * steht da, mit ihrem Grund; eine veraltete Freigabe oder ein veralteter Diff verlangen eine neue Vorschau.
 */
export function useSecondOpinionForm(sessionId: string, kind: "message" | "diff", subject: SecondOpinionSubject, onClose: () => void) {
  const api = useSessionApi();
  const online = useOnline();
  const [adapters, setAdapters] = useState<AdapterInfo[]>([]);
  const [target, setTarget] = useState("");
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
  const { model, setModel, models } = useTargetModels(api, target, canPickModel);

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

  const showPreview = async (): Promise<void> => {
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

  const send = async (): Promise<void> => {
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

  /** Jede Änderung am Wunsch macht die gezeigte Vorschau ungültig. */
  const changed = (): void => setPreview(null);

  return { online, adapters, target, setTarget, model, setModel, models, canPickModel, blind, setBlind, extra, setExtra, preview, changed, busy, error, stale, showPreview, send };
}
