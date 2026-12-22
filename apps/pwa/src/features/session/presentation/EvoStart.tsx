import { EvoWarmEvent } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import type { SessionClient } from "../application/ports.ts";
import { useWarmEvo } from "../application/use-session-actions.ts";
import { tSession } from "../i18n.ts";

export function EvoStart({ model, api }: { model: string; api: Pick<SessionClient, "warmEvo"> }) {
  const warmEvo = useWarmEvo(api);
  const [remote, setRemote] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLines([]);
    setSeconds(0);
    setElapsed(0);
    setReady(false);
    setError("");
    let timer: ReturnType<typeof setInterval> | undefined;
    async function run() {
      const response = await warmEvo(model.slice("av-evo/".length), signal);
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
          if ("error" in event) throw Error(event.error);
          if ("ready" in event) return setReady(true);
          if ("line" in event) setLines(prev => [...prev.slice(-4), event.line]);
          if ("seconds" in event) {
            setSeconds(event.seconds);
            const start = Date.now();
            timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
          }
        }
      }
      throw Error(tSession("session.evo_failed"));
    }
    void run().catch((e: unknown) => {
      if (!signal.aborted) setError(e instanceof Error ? e.message : tSession("session.evo_failed"));
    }).finally(() => clearInterval(timer));
    return () => { controller.abort(); clearInterval(timer); };
  }, [model, attempt]);

  if (remote) return <div class="evo-start" role="status">{tSession("session.evo_remote")}</div>;
  const status = ready ? tSession("session.evo_ready") : !seconds ? tSession("session.evo_wait")
    : elapsed < seconds ? tSession("session.evo_time", { n: seconds - elapsed }) : tSession("session.evo_long");
  return (
    <div class="evo-start">
      <div role="status">{model} · {error || status}</div>
      {error ? <button type="button" onClick={() => retry(attempt + 1)}>{tSession("session.evo_retry")}</button>
        : <progress aria-label={model} max={seconds || 1} value={ready ? seconds || 1 : seconds ? Math.min(elapsed, seconds - 1) : undefined} />}
      {lines.length > 0 && <pre>{lines.join("\n")}</pre>}
    </div>
  );
}
