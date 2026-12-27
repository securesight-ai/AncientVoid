import { useState } from "preact/hooks";
import { useSessionApi } from "./use-session-api.ts";

/** EPIC-P126 (ADR-0168): „Stoppen“ an einem getippten Befehl; scheitert es, steht der Grund an der Karte. */
export function useShellStop() {
  const api = useSessionApi();
  const [fehler, setFehler] = useState("");
  const stop = (sessionId: string, runId: string) =>
    api.shellStop(sessionId, runId).then(
      () => setFehler(""),
      (err: unknown) => setFehler(err instanceof Error ? err.message : String(err)),
    );
  return { fehler, stop };
}
