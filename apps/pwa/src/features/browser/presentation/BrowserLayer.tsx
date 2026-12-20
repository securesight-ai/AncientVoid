import { useEffect, useRef, useState } from "preact/hooks";
import { useBrowserFrame } from "../application/frame-context.ts";
import { projectName } from "../domain/project-name.ts";
import { BrowserPanel } from "./BrowserPanel.tsx";

/**
 * EPIC-P39 T39.3–T39.5 (ADR-0059): Browser-Panel. Chromium läuft auf dem Host der Session, die PWA zeigt nur ein
 * begrenztes Standbild und schickt Aktionen. Der Host-/Sessionbezug steht immer im Kopf; offline bleibt das letzte
 * Bild mit Zeitstempel sichtbar, die Eingabe ist gesperrt.
 */
export function BrowserLayer({
  focusedSessionId,
  hashOpen,
  onCloseHash,
}: {
  focusedSessionId: string | null;
  /** EPIC-P119 T119.7: die Adresse trägt `…/browser`. */
  hashOpen: boolean;
  onCloseHash: () => void;
}) {
  const { shell, getHubStatus } = useBrowserFrame();
  const [open, setOpen] = useState(hashOpen);
  const hashWasOpen = useRef(hashOpen);
  // EPIC-P43: geöffnet aus „Mehr“ der Session (keine Randlasche mehr über dem Inhalt).
  useEffect(() => shell.onLayerOpen(() => setOpen(true)), []);
  useEffect(() => {
    if (hashOpen) setOpen(true);
    else if (hashWasOpen.current) setOpen(false);
    hashWasOpen.current = hashOpen;
  }, [hashOpen]);
  const session = focusedSessionId ? getHubStatus().sessions.find((s) => s.id === focusedSessionId) : undefined;
  return (
    <>
      {open && (
        <BrowserPanel
          sessionId={focusedSessionId}
          label={session ? (session.title ?? projectName(session.project) ?? session.id.slice(0, 8)) : null}
          hostId={session?.hostId ?? null}
          onClose={() => {
            setOpen(false);
            onCloseHash();
          }}
        />
      )}
    </>
  );
}
