import { StatusDot } from "./StatusDot.tsx";
import { useHubStatus } from "../application/frame-context.ts";


/** EPIC-P43 T43.2: der Zustand im Kopf — eigener Baustein, damit die Hub-Abfrage nicht die ganze Session neu zeichnet. */
export function LiveStatus({
  sessionId,
  status,
}: {
  sessionId: string;
  status: string;
}) {
  const hub = useHubStatus();
  return (
    <StatusDot
      status={status}
      question={hub.questionSessions.includes(sessionId)}
    />
  );
}
