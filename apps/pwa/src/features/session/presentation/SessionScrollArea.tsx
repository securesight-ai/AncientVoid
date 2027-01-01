import type { ComponentChildren } from "preact";
import type { ChatItem } from "../domain/turns.ts";
import { LiveStream } from "./LiveStream.tsx";
import { PendingOwnChat } from "./PendingOwnChat.tsx";
import { useViewModel } from "./use-view-model.ts";
import { SessionTabPanels } from "./SessionTabPanels.tsx";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";
import type { SessionViewKind } from "../application/frame.ts";


export function SessionScrollArea(props: {
  pc: { open: boolean };
  viewWindow: { id: string } | null | undefined;
  viewKind: SessionViewKind | null;
  diffWarning: ComponentChildren;
}) {
  const sessionFrame = useSessionFrame();
  const v = useViewModel();
  const {
    session, activeTab, events, olderNote, loadOlder, tailRef, stickRef, awayRef,
    userInputAt, touchY, tailMaxHeight, liveText, queueRefresh, api, chatLevel, chatItems,
  } = v;
  // Herausgelöst liegt der Platzhalter in derselben Fläche; ihr Klemmen auf 0 beim Herauslösen ist
  // keine Leseposition. Die gehört jetzt dem Fenster (AC-P43-7, BUG-0526).
  const detached = Boolean(props.viewWindow && props.viewKind);
  return (
    <div
      ref={tailRef}
      class={`tail-scroll${activeTab === "chat" ? " chat-readable" : ""}`}
      onWheel={(event) => {
        userInputAt.current = Date.now();
        if (event.deltaY < 0) {
          stickRef.current = false;
          if (event.currentTarget.scrollTop <= 24) void loadOlder();
        }
      }}
      onTouchStart={(event) => {
        touchY.current = event.touches[0]?.clientY ?? null;
      }}
      onTouchMove={(event) => {
        userInputAt.current = Date.now();
        const y = event.touches[0]?.clientY;
        if (y === undefined || touchY.current === null || y - touchY.current < 12) return;
        if (event.currentTarget.scrollTop <= 24) {
          touchY.current = null;
          void loadOlder();
        }
      }}
      onPointerDown={() => (userInputAt.current = Date.now())}
      onKeyDown={() => (userInputAt.current = Date.now())}
      onScroll={() => {
        const el = tailRef.current;
        if (!el || detached) return;
        if (el.scrollHeight - el.clientHeight - el.scrollTop < 48) {
          stickRef.current = true;
          awayRef.current = false;
        } else if (Date.now() - userInputAt.current < 800) {
          stickRef.current = false;
          awayRef.current = true;
          if (el.scrollTop <= 24 && events.length > 0 && events[0]!.seq > 1)
            void loadOlder();
        }
        sessionFrame.device.writeTailScroll(session.id, activeTab, stickRef.current ? 0 : el.scrollTop);
      }}
      style={`overflow-y: auto; max-height: ${tailMaxHeight !== null ? `calc(${tailMaxHeight}px / var(--ui-zoom, 1))` : "60vh"}`}
    >
      {olderNote !== "ende" && events.length > 0 && events[0]!.seq > 1 && (
        <div class="tail-older" data-testid="load-older">
          <button
            type="button"
            class="link-btn"
            disabled={olderNote === "laden"}
            onClick={() => void loadOlder()}
          >
            {olderNote === "laden"
              ? tSession("session.older_loading")
              : tSession("session.older_entries", { n: events[0]!.seq - 1 })}
          </button>
          {olderNote === "fehler" && (
            <span class="tail-older-hint dim">{tSession("session.hub_not_answering")}</span>
          )}
        </div>
      )}
      <SessionTabPanels
        pc={props.pc}
        viewWindow={props.viewWindow}
        viewKind={props.viewKind}
        diffWarning={props.diffWarning}
      />
      {(activeTab === "chat" || activeTab === "verlauf") && <LiveStream live={liveText} level={chatLevel} working={chatItems.some((item: ChatItem) => item.kind === "work" && item.running)} />}
      {(activeTab === "chat" || activeTab === "verlauf") && (
        <PendingOwnChat sessionId={session.id} api={api} refresh={queueRefresh} />
      )}
    </div>
  );
}
