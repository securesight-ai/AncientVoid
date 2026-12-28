import { useEffect, useState } from "preact/hooks";
import { Button } from "../../shared/ui/index.ts";
import { tApp } from "../i18n.ts";
import { openPopout } from "../windows/windows.ts";
import { closedDesks, deskNo, discardDesk } from "./desks.ts";
import { useLiveDesks } from "./live.ts";

/** Offene Bildschirme haben nach einem Neustart so lange Zeit, sich auf `ping` zu melden. */
const SETTLE_MS = 3500;

/**
 * EPIC-P128 T128.17: Bildschirme, die geschlossen sind und noch etwas zeigen würden. Ein Knopf je Bildschirm, weil Browser
 * je Klick nur ein Fenster erlauben. Nur der offene Bildschirm mit der kleinsten Nummer bietet sie an.
 */
export function DeskRestore({ onBlocked }: { onBlocked: () => void }) {
  const live = useLiveDesks();
  const [settled, setSettled] = useState(false);
  const [, redraw] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!settled || live.some((n) => n < deskNo())) return null;
  const closed = closedDesks(localStorage, [deskNo(), ...live]);
  if (closed.length === 0) return null;
  return (
    <div class="restore-bar" role="status">
      <span>{tApp("windows.desk_closed")}</span>
      {closed.map((n) => (
        <span key={n} class="desk-restore">
          <Button onClick={() => void openPopout({ kind: "desk", desk: n }).then((r) => r === "blocked" && onBlocked())}>{tApp("windows.desk_reopen", { n })}</Button>
          <Button
            aria-label={tApp("windows.desk_discard", { n })}
            title={tApp("windows.desk_discard", { n })}
            onClick={() => {
              discardDesk(localStorage, n);
              redraw((v) => v + 1);
            }}
          >
            ×
          </Button>
        </span>
      ))}
    </div>
  );
}
