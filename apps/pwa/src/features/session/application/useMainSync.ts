import { useEffect, useRef, useState } from "preact/hooks";
import { type MainSyncApplyDto, type MainSyncCheckDto } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "./ports.ts";
import { tSession } from "../i18n.ts";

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

  /** „Main prüfen“: Trockenlauf, Ergebnis als Satz (ADR-0102). */
  const checkMainSyncNow = async () => {
    setMainSyncBusy(true);
    setMainSyncResult(null);
    try {
      const check = await api.mainSyncCheck(sessionId);
      setMainSync(check);
      setMainSyncResult(
        check.behind === 0
          ? tSession("session.up_to_date", { branch: check.branch })
          : check.conflicts && check.conflicts.length > 0
            ? tSession("session.conflict_in_session", { behind: check.behind, branch: check.branch, conflicts: check.conflicts.join(", ") })
            : tSession("session.dry_run_clean", { behind: check.behind, branch: check.branch }),
      );
    } catch {
      setMainSyncResult(tSession("session.check_failed"));
    } finally {
      setMainSyncBusy(false);
    }
  };

  /** „Main einmischen“: der Ausgang als Satz, danach der Stand neu. */
  const applyMainSyncNow = async () => {
    setMainSyncBusy(true);
    setMainSyncResult(null);
    try {
      const result = await api.mainSyncApply(sessionId);
      if (result.outcome === "applied") setMainSyncResult(tSession("session.merged_into_main", { to: result.to }));
      else if (result.outcome === "conflict") setMainSyncResult(tSession("session.conflict_nothing", { files: (result.files ?? []).join(", ") }));
      else if (result.outcome === "failed") setMainSyncResult(tSession("session.failed_reason", { reason: result.reason }));
      else setMainSyncResult(tSession("session.skipped_detail", { reason: result.reason, detail: result.detail ? `: ${result.detail}` : "" }));
      setMainSync(await api.mainSyncCheck(sessionId));
    } catch {
      setMainSyncResult(tSession("session.merge_failed"));
    } finally {
      setMainSyncBusy(false);
    }
  };

  return {
    checkMainSyncNow,
    applyMainSyncNow,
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

/** Der API-Ausschnitt, den das Modal braucht — erfüllt von hostApi/ApiContext. */
export interface MainSyncApi {
  mainSyncCheck: (sessionId: string) => Promise<MainSyncCheckDto>;
  mainSyncApply: (sessionId: string, opts?: { conflictStrategy?: "abort" | "favor-session" }) => Promise<MainSyncApplyDto>;
}

type MainSyncPhase = "checking" | "merging" | "done";

/**
 * ADR-0102: der Ablauf des Main-Sync-Modals — prüfen, bei Rückstand mischen (`favor-session`), Ergebnis.
 * Er gehört zum Öffnen des Modals und zum erneuten Versuch (`run`); Fehler bleiben sichtbar (fail loud).
 */
export function useMainSyncRun({ api, open, sessionId, initial, run, onDone }: {
  api: MainSyncApi;
  open: boolean;
  sessionId: string;
  initial: MainSyncCheckDto | null;
  run: number;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<MainSyncPhase>("checking");
  const [check, setCheck] = useState<MainSyncCheckDto | null>(initial);
  const [result, setResult] = useState<MainSyncApplyDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setPhase("checking");
    setResult(null);
    setError(null);
    const step = async () => {
      try {
        const current = await api.mainSyncCheck(sessionId);
        if (!alive) return;
        setCheck(current);
        if (current.behind === 0) {
          setPhase("done");
          onDone();
          return;
        }
        setPhase("merging");
        const applied = await api.mainSyncApply(sessionId, { conflictStrategy: "favor-session" });
        if (!alive) return;
        setResult(applied);
        setPhase("done");
        onDone();
      } catch (err) {
        if (!alive) return;
        setError(err instanceof Error ? err.message : tSession("session.merge_failed"));
        setPhase("done");
      }
    };
    void step();
    return () => {
      alive = false;
    };
    // Der Ablauf gehört zum Öffnen des Modals und zum erneuten Versuch —
    // initial/onDone sind Anzeige-Refresh, keine Auslöser.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionId, run]);
  return { phase, check, result, error };
}
