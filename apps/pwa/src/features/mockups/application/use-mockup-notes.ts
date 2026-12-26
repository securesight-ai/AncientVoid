import { useState } from "preact/hooks";
import type { MockupScreen } from "@ancientvoid/contracts";
import { useMockupsFrame } from "./frame-context.ts";
import { message } from "./message.ts";
import { addNote, notesPrompt } from "../domain/model.ts";
import type { MockupNote } from "../domain/model.ts";
import { tMockups } from "../i18n.ts";

/** Anmerkungen sammeln, den Sendetext bilden, an die verknüpfte Session schicken (oder kopieren).
 * Nach dem Senden sind die Anmerkungen weg; bei Ablehnung bleiben sie und `status` sagt warum. */
export function useMockupNotes(setId: string, title: string, session: string | null, screen: MockupScreen, variant: string, width: number) {
  const frame = useMockupsFrame();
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
  const remove = (index: number): void => setNotes((cur) => cur.filter((_, k) => k !== index));
  const send = (): void => {
    if (!session) return;
    setBusy(true);
    frame
      .sendPrompt(session, prompt)
      .then((ack) => {
        if (ack.ok === false) throw new Error(ack.detail ?? "abgelehnt");
        setNotes([]);
        setStatus(tMockups("mockups.notes_sent"));
      })
      .catch((e: unknown) => setStatus(tMockups("mockups.notes_error", { error: message(e) })))
      .finally(() => setBusy(false));
  };
  const copy = (): void => {
    // Versagen beide Wege, sagt es die Zeile — still war es bisher (BUG-0478).
    void frame.device.copy(prompt).then((ok) => {
      if (!ok) setStatus(tMockups("mockups.copy_not_allowed"));
    });
  };

  return { notes, draft, setDraft, status, busy, prompt, add, remove, send, copy };
}
