import type { SessionClient } from "../application/ports.ts";
import { useEvoWarm } from "../application/use-evo-warm.ts";
import { tSession } from "../i18n.ts";

export function EvoStart({ model, api }: { model: string; api: Pick<SessionClient, "warmEvo"> }) {
  const { remote, lines, seconds, elapsed, ready, error, retry } = useEvoWarm(api, model);
  if (remote) return <div class="evo-start" role="status">{tSession("session.evo_remote")}</div>;
  const status = ready ? tSession("session.evo_ready") : !seconds ? tSession("session.evo_wait")
    : elapsed < seconds ? tSession("session.evo_time", { n: seconds - elapsed }) : tSession("session.evo_long");
  return (
    <div class="evo-start">
      <div role="status">{model} · {error || status}</div>
      {error ? <button type="button" onClick={retry}>{tSession("session.evo_retry")}</button>
        : <progress aria-label={model} max={seconds || 1} value={ready ? seconds || 1 : seconds ? Math.min(elapsed, seconds - 1) : undefined} />}
      {lines.length > 0 && <pre>{lines.join("\n")}</pre>}
    </div>
  );
}
