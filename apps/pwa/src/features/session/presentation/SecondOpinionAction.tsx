import { useState } from "preact/hooks";
import { type SecondOpinionSubject } from "../domain/second-opinion-dto.ts";
import { SecondOpinionModal } from "./SecondOpinionModal.tsx";
import { Button } from "../../../shared/ui/index.ts";
import { BetaLabel } from "./BetaLabel.tsx";
import { tSession } from "../i18n.ts";

/**
 * EPIC-P117 T117.12: der Einstieg der Zweitmeinung — eine Taste an einer Antwort oder in der Diff-Leiste.
 * Ohne Stand (kein Commit im Arbeitsort) bleibt sie aus und sagt warum.
 */
export function SecondOpinionAction({
  sessionId,
  kind,
  subject,
  disabledReason,
}: {
  sessionId: string;
  kind: "message" | "diff";
  /** Die Auswahl: `seq` der Nachricht oder der Diff-Stand, den die Ansicht zeigt; null = es gibt keinen. */
  subject: SecondOpinionSubject | null;
  disabledReason?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button class="second-opinion-action" disabled={subject === null} onClick={() => setOpen(true)} title={subject === null ? disabledReason : tSession("session.so_action_hint")}>
        {tSession("session.so_action")}
      </Button>
      <BetaLabel />
      {open && subject !== null && <SecondOpinionModal sessionId={sessionId} kind={kind} subject={subject} onClose={() => setOpen(false)} />}
    </>
  );
}
