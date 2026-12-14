import { useState } from "preact/hooks";
import type { MockupScreen } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { mockupsFrame } from "../application/frame.ts";
import { addNote, notesPrompt } from "../domain/model.ts";
import type { MockupNote } from "../domain/model.ts";
import { message } from "./message.ts";

/** Anmerkungen sammeln, Vorschau des Sendetextes zeigen, an die verknüpfte Session schicken. */
export function NotesPanel({ setId, title, session, screen, variant, width }: { setId: string; title: string; session: string | null; screen: MockupScreen; variant: string; width: number }) {
  const [notes, setNotes] = useState<MockupNote[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const prompt = notesPrompt(setId, title, notes);

  const add = (): void => {
    setNotes((cur) => addNote(cur, { screenId: screen.id, screenTitle: screen.title, variant, width, text: draft }));
    setDraft("");
    setStatus("");
  };
  const send = (): void => {
    if (!session) return;
    setBusy(true);
    mockupsFrame()
      .sendPrompt(session, prompt)
      .then((ack) => {
        if (ack.ok === false) throw new Error(ack.detail ?? "abgelehnt");
        setNotes([]);
        setStatus(t("mockups.notes_sent"));
      })
      .catch((e: unknown) => setStatus(t("mockups.notes_error", { error: message(e) })))
      .finally(() => setBusy(false));
  };
  const copy = (): void => {
    mockupsFrame().device.copy(prompt);
  };

  return (
    <section class="mk-notes" data-testid="mk-notes" aria-label={t("mockups.notes")}>
      <h3>{t("mockups.notes")}</h3>
      <textarea
        data-testid="mk-note-text"
        rows={2}
        maxLength={600}
        placeholder={t("mockups.note_placeholder")}
        value={draft}
        onInput={(e) => setDraft((e.currentTarget as HTMLTextAreaElement).value)}
      />
      <button type="button" class="mk-chip" data-testid="mk-note-add" disabled={!draft.trim()} onClick={add}>
        {t("mockups.note_add")}
      </button>
      {notes.length > 0 && (
        <>
          <ul class="mk-note-list">
            {notes.map((n, i) => (
              <li key={`${i}:${n.text}`} data-testid="mk-note">
                <span>
                  <em>{t("mockups.note_context", { screen: n.screenTitle, variant: n.variant.toUpperCase(), width: n.width })}</em> — {n.text}
                </span>
                <button type="button" class="mk-chip" aria-label={t("mockups.note_remove")} onClick={() => setNotes(notes.filter((_, k) => k !== i))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <details open>
            <summary>{t("mockups.notes_preview")}</summary>
            <pre class="mk-prompt" data-testid="mk-note-preview">{prompt}</pre>
          </details>
          {session ? (
            <button type="button" class="mk-primary" data-testid="mk-note-send" disabled={busy} onClick={send}>
              {t("mockups.notes_send")}
            </button>
          ) : (
            <>
              <p class="mk-hint">{t("mockups.notes_no_session")}</p>
              <button type="button" class="mk-chip" onClick={copy}>
                {t("mockups.notes_copy")}
              </button>
            </>
          )}
        </>
      )}
      {status && (
        <p class="mk-note" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
