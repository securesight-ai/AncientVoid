import { useLayoutEffect, useRef } from "preact/hooks";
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
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2);
    if (!node.contains(top)) node.scrollIntoView({ block: "center" });
  }, [model]);
  if (remote) return <div class="evo-start" role="status">{tSession("session.evo_remote")}</div>;
  const status = ready ? tSession("session.evo_ready") : !seconds ? tSession("session.evo_wait")
    : elapsed < seconds ? tSession("session.evo_time", { n: seconds - elapsed }) : tSession("session.evo_long");
  return (
    <div ref={panel} class="evo-start" tabIndex={-1}>
      {error ? <div class="reply-error" role="alert">{error.replace(/^Evo: /, "")}</div> : (
        <>
          <div role="status">{model} · {status}</div>
          <progress aria-label={model} max={seconds || 1} value={ready ? seconds || 1 : seconds ? Math.min(elapsed, seconds - 1) : undefined} />
        </>
      )}
      {error && <button type="button" onClick={() => { panel.current?.focus(); retry(); }}>{tSession("session.evo_retry")}</button>}
      {line && !ready && <div role="status" class="dim">{line}</div>}
    </div>
  );
}
