import { useState } from "preact/hooks";
import { useAutomationsFrame, useClient } from "./frame-context.ts";

/** Einmal-Session starten: Pflichtfelder prüfen, Session anlegen, danach zur Session springen. */
export function useTempSession(disabled: boolean) {
  const client = useClient();
  const frame = useAutomationsFrame();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const start = async (input: { harness: string; project: string; prompt: string }) => {
    setError("");
    if (disabled || !navigator.onLine) { setError("Offline — Session-Start ist gesperrt."); return; }
    if (!input.harness || !input.project.trim() || !input.prompt.trim()) { setError("Harness, Projekt und Prompt sind Pflicht."); return; }
    setBusy(true);
    try {
      const record = await client.createSession({ adapter: input.harness, project: input.project.trim(), prompt: input.prompt });
      location.hash = frame.shell.sessionHash(record.id, frame.shell.remoteHost(record.hostId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Session-Start fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, start };
}
