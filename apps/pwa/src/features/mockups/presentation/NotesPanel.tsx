import type { MockupScreen } from "@ancientvoid/contracts";
import { useMockupNotes } from "../application/use-mockup-notes.ts";
import { tMockups } from "../i18n.ts";

/** Anmerkungen sammeln, Vorschau des Sendetextes zeigen, an die verknüpfte Session schicken. */
export function NotesPanel({ setId, title, session, screen, variant, width }: { setId: string; title: string; session: string | null; screen: MockupScreen; variant: string; width: number }) {
  const { notes, draft, setDraft, status, busy, prompt, add, remove, send, copy } = useMockupNotes(setId, title, session, screen, variant, width);

  return (
    <section class="mk-notes" data-testid="mk-notes" aria-label={tMockups("mockups.notes")}>
      <h3>{tMockups("mockups.notes")}</h3>
      <textarea
        data-testid="mk-note-text"
        rows={2}
        maxLength={600}
        placeholder={tMockups("mockups.note_placeholder")}
        value={draft}
        onInput={(e) => setDraft((e.currentTarget as HTMLTextAreaElement).value)}
      />
      <button type="button" class="mk-chip" data-testid="mk-note-add" disabled={!draft.trim()} onClick={add}>
        {tMockups("mockups.note_add")}
      </button>
      {notes.length > 0 && (
        <>
          <ul class="mk-note-list">
            {notes.map((n, i) => (
              <li key={`${i}:${n.text}`} data-testid="mk-note">
                <span>
                  <em>{tMockups("mockups.note_context", { screen: n.screenTitle, variant: n.variant.toUpperCase(), width: n.width })}</em> — {n.text}
                </span>
                <button type="button" class="mk-chip" aria-label={tMockups("mockups.note_remove")} onClick={() => remove(i)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <details open>
            <summary>{tMockups("mockups.notes_preview")}</summary>
            <pre class="mk-prompt" data-testid="mk-note-preview">{prompt}</pre>
          </details>
          {session ? (
            <button type="button" class="mk-primary" data-testid="mk-note-send" disabled={busy} onClick={send}>
              {tMockups("mockups.notes_send")}
            </button>
          ) : (
            <>
              <p class="mk-hint">{tMockups("mockups.notes_no_session")}</p>
              <button type="button" class="mk-chip" onClick={copy}>
                {tMockups("mockups.notes_copy")}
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
