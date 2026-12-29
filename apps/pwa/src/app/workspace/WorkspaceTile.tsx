import { t } from "../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { hostApi, type SessionRecord } from "../api.ts";
import type { Page } from "../Dock.tsx";
import { SessionTail } from "../../features/session/presentation/SessionTail.tsx";
import { pointerOutside, type DropPoint } from "../windows/drag.ts";
import { Button, EmptyState } from "../../shared/ui/index.ts";
import type { TileRef } from "./tiles.ts";
import { ContentCard } from "./ContentCard.tsx";
import { tApp } from "../i18n.ts";

export function WorkspaceTile({
  index,
  tileRef,
  focused,
  active,
  compact,
  onFocus,
  onClose,
  onPopout,
  onNavigate,
  onSwitchToken,
}: {
  onSwitchToken: () => void;
  onPopout?: (drop?: DropPoint) => void;
  index: number;
  tileRef: TileRef | null;
  focused: boolean;
  active: boolean;
  compact: boolean;
  onFocus: () => void;
  onClose: () => void;
  onNavigate: (page: Page) => void;
}) {
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [missing, setMissing] = useState(false);
  // EPIC-P34 T34.11: am Griff aus dem Fenster ziehen. Der Zeiger bleibt erfasst, auch außerhalb des Fensters.
  const [dragOut, setDragOut] = useState(false);
  const startGrip = (e: PointerEvent) => {
    if (!onPopout || e.button !== 0) return;
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const outside = (ev: PointerEvent) => pointerOutside(ev.clientX, ev.clientY, { width: window.innerWidth, height: window.innerHeight });
    const move = (ev: PointerEvent) => setDragOut(outside(ev));
    const end = (ev: PointerEvent, drop: boolean) => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", cancel);
      setDragOut(false);
      if (drop && outside(ev)) onPopout({ left: ev.screenX, top: ev.screenY });
    };
    const up = (ev: PointerEvent) => end(ev, true);
    const cancel = (ev: PointerEvent) => end(ev, false);
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", cancel);
  };
  useEffect(() => {
    setSession(null);
    setMissing(false);
    if (!tileRef || (tileRef.content && tileRef.content.kind !== "session")) return;
    let alive = true;
    hostApi(tileRef.hostId)
      .session(tileRef.sessionId)
      .then((s) => alive && setSession(s))
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [tileRef?.sessionId, tileRef?.hostId]);

  // EPIC-P43 T43.6: ein Kopf je Kachel — mit Session trägt ihn SessionTail (Titel, Zustand, Reiter dazwischen).
  const headStart = (
    <>
      <span class="tile-no">{index + 1}</span>
      {onPopout && (
        <span class={`tile-grip${dragOut ? " dragging" : ""}`} aria-hidden="true" title={tApp("app.drag_out")} onPointerDown={startGrip}>
          ⠿{dragOut ? " Loslassen öffnet ein eigenes Fenster" : ""}
        </span>
      )}
    </>
  );
  const popoutButton = onPopout && (
        <button type="button" class="tile-popout" aria-label={`Kachel ${index + 1} in eigenem Fenster öffnen`} title={t("common.open_in_window")} onClick={() => onPopout()}>
          ⧉
        </button>
  );
  const headEnd = (
      <button type="button" class="tile-close" aria-label={`Kachel ${index + 1} schließen`} title={tApp("app.close_tile_altw")} onClick={(e) => { e.stopPropagation(); onClose(); }}>
        ×
      </button>
  );
  return (
    <section
      class={`tile${focused ? " focused" : ""}${dragOut ? " drag-out" : ""}`}
      data-tile={index + 1}
      aria-label={`Kachel ${index + 1}`}
      onPointerDownCapture={onFocus}
      onFocusCapture={onFocus}
    >
      {tileRef && !session && (!tileRef.content || tileRef.content.kind === "session") && (
        <div class="tile-head">
          {headStart}
          {popoutButton}
          {headEnd}
        </div>
      )}
      {tileRef?.content && tileRef.content.kind !== "session" ? (
        <ContentCard card={tileRef} active={active} onClose={onClose} onSwitchToken={onSwitchToken} onPopout={onPopout ? () => onPopout() : undefined} />
      ) : !tileRef ? (
        <div class="ui-empty tile-empty">
          <span class="brand-cube brand-cube--large" aria-hidden="true" />
          {tApp("app.tile")} {index + 1} {tApp("app.is_free")}
          {index > 0 && <div class="dim">{tApp("app.list_opens_tiles")}</div>}
        </div>
      ) : missing ? (
        // P18 premortem 4: a remembered session that is gone says so.
        <div class="ui-empty tile-empty" data-testid="tile-missing">
          {tApp("app.session_gone")}
          <Button onClick={onClose}>
            {tApp("app.close_tile")}
          </Button>
        </div>
      ) : session ? (
        <SessionTail key={`${tileRef.sessionId}@${tileRef.hostId ?? ""}`} session={session} onNavigate={onNavigate} onArchived={onClose} {...(tileRef?.content?.kind === "session" ? { workspaceTab: tileRef.content.tab, ...(tileRef.content.file ? { initialFile: tileRef.content.file } : {}), ...(tileRef.content.code ? { initialCode: tileRef.content.code } : {}), ...(tileRef.content.seq !== undefined ? { initialSeq: tileRef.content.seq, ...(tileRef.content.seqAt !== undefined ? { seqAt: tileRef.content.seqAt } : {}) } : {}) } : {})} tile={{ active, compact, head: { start: headStart, end: headEnd, popout: onPopout ? () => onPopout() : undefined } }} />
      ) : (
        <EmptyState class="tile-empty dim" text={t("common.loading_dots")} />
      )}
    </section>
  );
}
