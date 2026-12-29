import { type SessionRecord } from "../domain/session-dto.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { SessionAwareApi } from "./ports.ts";
import { startPoll } from "./poll.ts";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "./frame-context.ts";



type Api = SessionAwareApi;

export function useSessionMeta(opts: {
  api: Api;
  session: SessionRecord;
  ownsHere: boolean;
  setStatus: (s: string) => void;
  setReplyError: (s: string) => void;
  onNavigate: (page: string) => void;
  onArchived?: () => void;
  tile?: { active?: boolean } | undefined;
  wsStatusRef: { current: { status: string; at: number } | null };
}) {
  const sessionFrame = useSessionFrame();
  const {
    api,
    session,
    ownsHere,
    setStatus,
    setReplyError,
    onNavigate,
    onArchived,
    tile,
    wsStatusRef,
  } = opts;

  const [record, setRecord] = useState<SessionRecord>(session);
  const [pinned, setPinned] = useState(session.pinned === true);
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  // Nutzerwunsch 28.11.2026: Titel und Ursprungszeile kürzen sich je auf
  // eine Zeile — der Kopf fraß sonst die Bildfläche (am Handy gemessen:
  // Ursprung brach ungekürzt über ~160 px Höhe um). Nutzerwunsch 29.11.2026:
  // Antippen zeigt beide komplett im Modal statt inline auszuklappen.
  const [titleModalOpen, setTitleModalOpen] = useState(false);
  const [archived, setArchived] = useState(session.archived === true);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const titleRef = useRef(titleDraft);
  titleRef.current = titleDraft;
  const wasArchived = useRef(session.archived === true);
  const menuRef = useRef<HTMLDetailsElement>(null);

  // T1.6-4: extends the existing 3s status poll to also carry costUsd/
  // tokensEst/updatedAt for the Bericht tab — not a second independent
  // timer (same principle as T1.5-3's usage poll).
  useEffect(
    () =>
      startPoll(() => api.session(session.id), (rec) => {
        const ws = wsStatusRef.current;
        // Ein vor dem settle gestarteter Poll kann noch „working“ liefern, nachdem
        // turn_end den Status bereits auf idle gesetzt hat — den Rückschritt verwerfen.
        const staleWorking =
          ws !== null &&
          Date.now() - ws.at < 5_000 &&
          ws.status === "idle" &&
          rec.status === "working";
        if (!staleWorking) {
          setStatus(rec.status);
          if (rec.status !== "working") wsStatusRef.current = null;
        }
        setRecord(rec);
      }, 3000, false),
    [session.id, api, setStatus, wsStatusRef],
  );

  useEffect(() => {
    if (!ownsHere) return;
    sessionFrame.shell.setHere({
      page: "session",
      sessionId: session.id,
      hostId: session.hostId ?? null,
      sessionRevision: record.inputRevision ?? null,
    });
  }, [session.id, record.inputRevision, ownsHere, session.hostId]);

  useEffect(() => {
    if (!ownsHere) return;
    return () => {
      if (sessionFrame.shell.getHere().sessionId === session.id)
        sessionFrame.shell.setHere({
          page: "dashboard",
          sessionId: null,
          hostId: null,
          sessionRevision: null,
        });
    };
  }, [ownsHere, session.id]);

  useEffect(
    () =>
      renaming
        ? sessionFrame.shell.registerField("session_title", {
            get: () => titleRef.current,
            set: setTitleDraft,
          })
        : undefined,
    [renaming],
  );

  const leaveArchived = () => {
    if (tile) onArchived?.();
    else onNavigate("dashboard");
  };

  // Eine Session, die ein anderes Gerät archiviert (am Handy archiviert →
  // PC-Kachel, am PC archiviert → geöffnete Handy-Ansicht), verlässt den
  // Vordergrund genauso wie nach dem eigenen Klick — der 3-s-Poll darüber
  // meldet den Übergang. Eine schon archiviert geöffnete Session (Archiv-
  // liste) bleibt offen: nur nicht-archiviert → archiviert löst aus.
  useEffect(() => {
    const now = record.archived === true;
    if (now && !wasArchived.current) leaveArchived();
    wasArchived.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.archived]);

  const menuDo = (fn: () => void) => {
    if (menuRef.current) menuRef.current.open = false;
    fn();
  };

  const saveTitle = async () => {
    try {
      const updated = await api.setSessionMeta(session.id, {
        title: titleDraft,
      });
      setRecord(updated);
      setRenaming(false);
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : tSession("session.rename_failed"),
      );
    }
  };

  const togglePin = async () => {
    try {
      const updated = await api.setSessionMeta(session.id, { pinned: !pinned });
      setPinned(updated.pinned === true);
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : tSession("session.pin_failed"),
      );
    }
  };

  const toggleArchive = async () => {
    const next = !archived;
    try {
      const updated = await api.setArchived(session.id, next);
      setArchived(updated.archived === true);
      if (updated.archived === true) leaveArchived();
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : tSession("session.archive_failed"),
      );
    }
  };

  /** ADR-0162: „erledigt“ setzt und hebt nur ein Mensch; die Marke bleibt bis zum nächsten Lesen der Sitzung. */
  const toggleDone = async () => {
    try {
      const updated = await api.setDone(session.id, record.doneAt == null);
      setRecord((prev) => ({ ...prev, doneAt: updated.doneAt, doneBy: updated.doneBy }));
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : tSession("session.done_failed"));
    }
  };

  /** Den Stand der Sitzung neu lesen (nach Reparatur oder Fortsetzen). */
  const refreshRecord = async () => {
    const updated = await api.session(session.id);
    setStatus(updated.status);
    setRecord(updated);
  };

  const setAutoResumeOnLimit = async (on: boolean) => {
    const updated = await api.setSessionMeta(session.id, { autoResumeOnLimit: on });
    setStatus(updated.status);
    setRecord(updated);
  };

  const resumeSession = async (release?: boolean) => {
    const ack = await api.resumeSession(session.id, release);
    if (!ack.ok) throw new Error(ack.detail ?? tSession("session.resume_failed"));
    await refreshRecord();
  };

  /** Fortsetzen mit einem Tipp im Kopf; was schiefgeht, steht an der Eingabe. */
  const resumeFromHead = async () => {
    try {
      await resumeSession();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : tSession("session.resume_failed"));
    }
  };

  /** Aus dem Unterbrechungs-Banner archivieren und die Ansicht verlassen. */
  const archiveAndLeave = async () => {
    const updated = await api.setArchived(session.id, true);
    setArchived(updated.archived === true);
    setStatus(updated.status);
    leaveArchived();
  };

  const deleteSession = () => {
    void api
      .deleteSession(session.id)
      .then(leaveArchived)
      .catch((err: unknown) => setReplyError(err instanceof Error ? err.message : tSession("session.delete_failed")));
  };

  return {
    refreshRecord,
    setAutoResumeOnLimit,
    resumeSession,
    resumeFromHead,
    archiveAndLeave,
    deleteSession,
    record,
    setRecord,
    pinned,
    setPinned,
    toggleDone,
    renaming,
    setRenaming,
    titleDraft,
    setTitleDraft,
    titleModalOpen,
    setTitleModalOpen,
    archived,
    setArchived,
    deleteAsk,
    setDeleteAsk,
    menuRef,
    menuDo,
    saveTitle,
    togglePin,
    toggleArchive,
    leaveArchived,
  };
}
