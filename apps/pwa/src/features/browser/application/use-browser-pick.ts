import { useState } from "preact/hooks";
import type { BrowserPick } from "@ancientvoid/contracts";
import { useBrowserFrame } from "./frame-context.ts";

/** Befund zu einem gewählten Element: Vorschau, Senden an die Session oder als Quelle in den Composer. */
export function useBrowserPick(sessionId: string, pick: BrowserPick, hostId: string | null, onDone: () => void) {
  const { api, shell, openContent } = useBrowserFrame();
  const [note, setNote] = useState("");
  const [shot, setShot] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const input = { pick, note, includeScreenshot: shot };

  const changeNote = (value: string) => {
    setNote(value);
    setPreview(null);
  };
  const changeShot = (value: boolean) => {
    setShot(value);
    setPreview(null);
  };
  const showPreview = () =>
    api
      .browserFeedbackPreview(sessionId, input)
      .then((r) => setPreview(r.prompt))
      .catch((e) => setMsg(e instanceof Error ? e.message : "Vorschau fehlgeschlagen"));
  const send = () =>
    api
      .browserFeedbackSend(sessionId, { ...input, operationId: crypto.randomUUID() })
      .then(() => {
        setMsg("Gesendet.");
        onDone();
      })
      .catch((e) => setMsg(e instanceof Error ? e.message : "Senden fehlgeschlagen"));
  const toComposer = () => {
    // EPIC-P43.5 T43.5-1: Befund als Quellenchip — Vorschau im Composer, bewusstes Senden.
    shell.addSource(sessionId, {
      id: `test:${pick.selector}`,
      kind: "test",
      label: `Browser-Element <${pick.tag}> ${pick.selector}`,
      excerpt: note.trim() || pick.text || null,
      hash: shell.browserHash(sessionId),
    });
    setMsg("Als Quelle im Composer — dort prüfen und mit dem nächsten Absenden mitgeben.");
    onDone();
    openContent({ sessionId, ...(hostId ? { hostId } : {}), content: { kind: "session", tab: "chat" } });
  };
  return { note, shot, preview, msg, changeNote, changeShot, showPreview, send, toComposer };
}
