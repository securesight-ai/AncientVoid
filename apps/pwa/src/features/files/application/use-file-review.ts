import { useEffect, useState } from "preact/hooks";
import type { DiagnosticsResult, FileMeta, ProjectTrust } from "@ancientvoid/contracts";
import type { FileFeedbackItem } from "../domain/feedback.ts";
import type { FilesApi } from "./ports.ts";

/** EPIC-P46 T46.7 (ADR-0058 §9): Diagnose nur auf Klick, plus die Projekt-Freigabe. */
export function useDiagnostics(api: FilesApi, target: string, meta: FileMeta, onResult: (r: DiagnosticsResult | null) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [trust, setTrust] = useState<ProjectTrust | null>(null);
  useEffect(() => {
    api.diagnosticsTrust(target).then(setTrust).catch(() => setTrust(null));
  }, [target]);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      onResult(await api.diagnosticsRun(target, meta.path));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prüfung fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  const setTrusted = async (trusted: boolean) => {
    try {
      setTrust(await api.diagnosticsSetTrust(target, trusted));
      onResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Freigabe fehlgeschlagen");
    }
  };
  return { busy, error, trust, run, setTrusted };
}

export type FeedbackPreview = { prompt: string; stale: { path: string; reason: string | null }[] };

/** EPIC-P46 T46.8 (ADR-0058 §11): Vorschau und Senden der gesammelten Befunde an eine Session. */
export function useFeedbackSend(api: FilesApi, sessionId: string | null, items: FileFeedbackItem[], onSent: () => void) {
  const [preview, setPreview] = useState<FeedbackPreview | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const doPreview = async () => {
    if (!sessionId) return;
    setBusy(true);
    setStatus("");
    try {
      setPreview(await api.fileFeedbackPreview(sessionId, items));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Vorschau fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    if (!sessionId) return;
    setBusy(true);
    try {
      await api.fileFeedbackSend(sessionId, items, crypto.randomUUID());
      onSent();
      setPreview(null);
      setStatus("Gesendet.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Senden fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  return { preview, setPreview, status, setStatus, busy, doPreview, send };
}
