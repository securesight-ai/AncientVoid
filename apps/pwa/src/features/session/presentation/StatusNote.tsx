import { useEffect, useRef, useState } from "preact/hooks";
import { readStatusNote, saveStatusNote, subscribeOpenStatusNote, subscribeStatusNotes } from "../application/status-notes.ts";
import { sessionDevice } from "../application/frame.ts";
import { tSession } from "../i18n.ts";

/** Persönliche Arbeitsnotiz; getrennt vom belegten Laufzeitstatus, gerätelokal wie Entwürfe. */
export function StatusNote({ sessionId }: { sessionId: string }) {
  const [text, setText] = useState(() => readStatusNote(sessionId));
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const sync = () => setText(readStatusNote(sessionId));
    sync();
    const open = () => {
      if (!sessionDevice().takeOpenStatusNote(sessionId)) return;
      const menu = panel.current?.closest<HTMLDetailsElement>(".session-menu");
      if (menu) menu.open = true;
      input.current?.focus();
    };
    open();
    const offOpen = subscribeOpenStatusNote(open);
    const offNotes = subscribeStatusNotes(sync);
    window.addEventListener("storage", sync);
    return () => {
      offOpen();
      offNotes();
      window.removeEventListener("storage", sync);
    };
  }, [sessionId]);
  return <div class="session-status-note" ref={panel} role="group" aria-label={tSession("session.work_note")}>
    <span class="setting-title">{tSession("session.work_note_this_device")}</span>
    <label>{tSession("session.fachliche_statusnotiz")}<textarea ref={input} aria-label={tSession("session.fachliche_statusnotiz")} maxLength={400} rows={2} value={text} onInput={e => {
      const next = e.currentTarget.value;
      setText(next);
      try { saveStatusNote(sessionId, next); setError(""); } catch { setError(tSession("session.note_save_failed")); }
    }} /></label>
    <span class="dim">{tSession("session.own_note_not_sent")}</span>
    {error && <p role="alert">{error}</p>}
  </div>;
}
