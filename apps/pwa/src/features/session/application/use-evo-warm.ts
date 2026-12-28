import { EvoWarmEvent } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { tSession } from "../i18n.ts";
import type { SessionClient } from "./ports.ts";

/**
 * Das Aufwärmen eines lokalen Modells (`av-evo/…`): der Antwortstrom des Hubs liefert die jeweilige Phase
 * (`line`), die geschätzte Dauer (`seconds`), „bereit“ oder einen Fehler. `remote` heißt „nicht lokal“
 * (kein Strom). Abbruch beim Unmount oder Modellwechsel; `retry()` startet nach einem Fehler neu.
 * „Bereit“ kommt erst, nachdem das Modell auf dem Evo einer Anfrage geantwortet hat.
 */
export function useEvoWarm(api: Pick<SessionClient, "warmEvo">, model: string) {
  const [remote, setRemote] = useState(false);
  const [line, setLine] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const [waits, setWaits] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setRemote(false);
    setLine("");
    setSeconds(0);
    setElapsed(0);
    setReady(false);
    setError("");
    let timer: ReturnType<typeof setInterval> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    async function run() {
      const response = await api.warmEvo(model.slice("av-evo/".length), signal);
      if (signal.aborted) return;
      if (!response) return setRemote(true);
      const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
      if (!reader) throw Error(tSession("session.evo_failed"));
      let pending = "";
      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        if (signal.aborted) return;
        const rows = (pending + value).split("\n");
        pending = rows.pop() ?? "";
        for (const row of rows) {
          const event = EvoWarmEvent.parse(JSON.parse(row));
          if ("error" in event) {
            if (!event.busy || waits >= 12) throw Error(event.error);
            setSeconds(0);
            setLine(tSession("session.evo_busy", { reason: event.error.replace(/^Evo: /, "") }));
            retryTimer = setTimeout(() => setWaits((n) => n + 1), 5000);
            return;
          }
          if ("ready" in event) return setReady(true);
          if ("line" in event) setLine(event.line);
          if ("seconds" in event) {
            setSeconds(event.seconds);
            const start = Date.now();
            clearInterval(timer);
            timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
          }
        }
      }
      throw Error(tSession("session.evo_failed"));
    }
    void run().catch((e: unknown) => {
      // Nach einem Fehler läuft keine Phase mehr: Die letzte Zeile blieb sonst unter dem Grund stehen.
      if (!signal.aborted) {
        setError(e instanceof Error ? e.message : tSession("session.evo_failed"));
        setLine("");
      }
    }).finally(() => clearInterval(timer));
    return () => { controller.abort(); clearInterval(timer); clearTimeout(retryTimer); };
  }, [model, attempt, waits]);

  return { remote, line, seconds, elapsed, ready, error, retry: () => { setWaits(0); setAttempt((n) => n + 1); } };
}
