import { useEffect, useState } from "preact/hooks";
import { useCodeFrame } from "./frame-context.ts";
import type { ActionDefinition, ActionRun } from "./ports.ts";
import { loopbackFromOutput } from "../domain/loopback.ts";

/** Überlebt das Unmounten der Kachel: sonst öffnet derselbe Lauf nach „Browser schließen“ erneut (AC-P119-3). */
const autoOpenedRuns = new Set<string>();

/** Befehle der Session laden, starten, stoppen; solange einer läuft, im Sekundentakt nachladen. */
export function useCodeActions(sessionId: string, hostId: string | null, active: boolean) {
  const codeFrame = useCodeFrame();
  const api = codeFrame.api.forHost(hostId);
  const { shell } = codeFrame;
  const local = hostId === null;
  const [actions, setActions] = useState<ActionDefinition[] | null>(null);
  const [runs, setRuns] = useState<ActionRun[]>([]);
  const [params, setParams] = useState<Record<string, Record<string, string>>>({});
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const load = async () => {
    try {
      const r = await api.sessionActions(sessionId);
      setActions(r.actions);
      setRuns(r.runs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Befehle nicht ladbar");
    }
  };
  useEffect(() => {
    void load();
  }, [sessionId, hostId]);

  const running = runs.some((r) => r.status === "running");
  const runningRun = (actionId: string) => runs.find((r) => r.actionId === actionId && r.status === "running");
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void load(), 1000);
    return () => clearInterval(timer);
  }, [running]);

  // EPIC-P119 T119.6 (AC-P119-3/4): genau einmal je Lauf, nie bei einem Antwortentwurf, nie für eine fremde Session.
  useEffect(() => {
    if (!active || !local) return;
    for (const run of runs) {
      if (run.status !== "running" || autoOpenedRuns.has(run.id)) continue;
      const url = loopbackFromOutput(run.output);
      if (!url) continue;
      autoOpenedRuns.add(run.id);
      if (shell.replyDraft(sessionId).trim()) continue;
      shell.openBrowser(sessionId, url);
    }
  }, [runs, active, local, sessionId, shell]);

  const run = async (a: ActionDefinition) => {
    setError("");
    try {
      const started = await api.runAction(sessionId, a.id, params[a.id] ?? {});
      setRuns((prev) => [started, ...prev]);
      setOpen(a.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Befehl nicht gestartet");
    }
  };

  const stop = async (r: ActionRun) => {
    setError("");
    try {
      await api.stopAction(sessionId, r.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Befehl nicht gestoppt");
    }
  };
  return { actions, runs, params, setParams, error, open, setOpen, filter, setFilter, local, shell, runningRun, run, stop };
}
