import type { SessionClient } from "../application/ports.ts";
import { useEvoWarm } from "../application/use-evo-warm.ts";
import { tSession } from "../i18n.ts";

/**
 * Das Hochfahren eines lokalen Modells auf dem Evo: Phase, Zeitschätzung und Balken, bis das Modell
 * geantwortet hat. Lädt es nicht, steht der Grund des Pools hier — mit einem neuen Start, denn nach
 * dem Freigeben des Grafikspeichers klappt es dann.
 */
export function EvoStart({ model, api }: { model: string; api: Pick<SessionClient, "warmEvo"> }) {
  const { remote, line, seconds, elapsed, ready, error, retry } = useEvoWarm(api, model);
  if (remote) return <div class="evo-start" role="status">{tSession("session.evo_remote")}</div>;
  const status = ready ? tSession("session.evo_ready") : !seconds ? tSession("session.evo_wait")
    : elapsed < seconds ? tSession("session.evo_time", { n: seconds - elapsed }) : tSession("session.evo_long");
  return (
    <div class="evo-start">
      {error ? <div class="reply-error" role="alert">{error.replace(/^Evo: /, "")}</div> : (
        <>
          <div role="status">{model} · {status}</div>
          <progress aria-label={model} max={seconds || 1} value={ready ? seconds || 1 : seconds ? Math.min(elapsed, seconds - 1) : undefined} />
        </>
      )}
      {error && <button type="button" onClick={retry}>{tSession("session.evo_retry")}</button>}
      {line && <div class="dim">{line}</div>}
    </div>
  );
}
