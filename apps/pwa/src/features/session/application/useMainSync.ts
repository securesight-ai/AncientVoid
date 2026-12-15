import { useEffect, useRef, useState } from "preact/hooks";
import { type MainSyncCheckDto } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "./ports.ts";

type Api = SessionAwareApi;

export function useMainSync(api: Api, sessionId: string, tileActive: boolean) {
  // EPIC-P67 T67.8: Main-Sync-Stand der Session (N hinter main). null = kein
  // Stand (noch nicht geladen, kein Git/Remote oder direkter Modus) — dann
  // gibt es weder Hinweis noch Menüpunkte, still und ehrlich.
  const [mainSync, setMainSync] = useState<MainSyncCheckDto | null>(null);
  const [mainSyncBusy, setMainSyncBusy] = useState(false);
  const [mainSyncResult, setMainSyncResult] = useState<string | null>(null);
  const [mainSyncModalOpen, setMainSyncModalOpen] = useState(false);
  // BUG-0219: Die Abfrage gehört zur Auswahl, nicht zum Mount. Generation und
  // In-Flight-Merker lassen nur die zuletzt gestellte Frage den Stand setzen —
  // eine späte Antwort kann nie einen neueren Stand überschreiben.
  const mainSyncGen = useRef(0);
  const mainSyncAsked = useRef(false);
  const refreshMainSync = async (): Promise<void> => {
    if (mainSyncAsked.current) return;
    mainSyncAsked.current = true;
    const gen = ++mainSyncGen.current;
    try {
      const check = await api.mainSyncCheck(sessionId);
      if (gen !== mainSyncGen.current) return;
      setMainSync(check);
      setMainSyncResult(null);
    } catch {
      if (gen !== mainSyncGen.current) return;
      setMainSync(null);
    } finally {
      mainSyncAsked.current = false;
    }
  };
  useEffect(() => {
    void refreshMainSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  // BUG-0219: Auswahl ohne Remount (Kachelfokus) und Rückkehr zur offenen
  // Ansicht (Sichtbarkeit) stellen dieselbe Frage erneut — der Hinweis zeigt
  // sonst weiter den Stand eines früheren Zeitpunkts.
  useEffect(() => {
    if (tileActive) void refreshMainSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileActive]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && tileActive) void refreshMainSync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileActive]);

  return {
    mainSync,
    setMainSync,
    mainSyncBusy,
    setMainSyncBusy,
    mainSyncResult,
    setMainSyncResult,
    mainSyncModalOpen,
    setMainSyncModalOpen,
    refreshMainSync,
  };
}
