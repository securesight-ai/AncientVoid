import { useEffect, useRef, useState } from "preact/hooks";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/** Persönliche Arbeitsnotiz; getrennt vom belegten Laufzeitstatus, gerätelokal wie Entwürfe. */
export function StatusNote({ sessionId, focus }: { sessionId: string; focus: boolean }) {
  const sessionFrame = useSessionFrame();
  const [text, setText] = useState(() => sessionFrame.statusNotes.read(sessionId));
  const input = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const sync = () => setText(sessionFrame.statusNotes.read(sessionId));
    sync();
    if (focus) input.current?.focus();
    const offNotes = sessionFrame.statusNotes.subscribe(sync);
    window.addEventListener("storage", sync);
    return () => {
      offNotes();
      window.removeEventListener("storage", sync);
    };
  }, [sessionId, focus]);
  return (
    <label class="head-note">
      <small>{tSession("session.head_note")}</small>
      <textarea
        ref={input}
        aria-label={tSession("session.fachliche_statusnotiz")}
        placeholder={tSession("session.head_note_hint")}
        maxLength={400}
        rows={1}
        value={text}
        onInput={(e) => {
          const next = e.currentTarget.value;
          setText(next);
          try { sessionFrame.statusNotes.save(sessionId, next); setError(""); } catch { setError(tSession("session.note_save_failed")); }
        }}
      />
      {error && <span role="alert">{error}</span>}
    </label>
  );
}
