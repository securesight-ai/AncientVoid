import { dayLabel, needsDaySeparator } from "../../../shared/i18n/day-label.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import type { NormalizedEvent } from "../../../shared/session/ws.ts";

import { Fragment } from "preact";

import { ChatTurns, itemFirstSeq, itemLastSeq } from "./ChatTurns.tsx";

import { turnsClosedBetween } from "../domain/run-stats.ts";

import { turnStatsText } from "./run-stats-text.ts";

import { toolIdOf } from "../domain/event-filter.ts";

import { EventRow } from "./EventRow.tsx";

import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


export function SessionChatList() {
  const sessionFrame = useSessionFrame();
  const v = useViewModel();
  const {
    session, sessionRef, activeTab, setActiveTab, setOpenFile, setOpenFileRendered,
    chatItems, live, shownModel, expanded, toggleExpanded, jumpTo, firstNew,
    showVerlaufTab, tokenStats, visible, hiddenOlder, chatMultiActor, toolResultByToolId, status,
  } = v;

  if (activeTab === "chat") {
    return chatItems.length === 0 ? (
      <div class="ui-empty">
        {live
          ? tSession("session.tail_loading", { suffix: shownModel ? ` · ${shownModel}` : "" })
          : tSession("session.no_messages")}
      </div>
    ) : (
      <ChatTurns foldLatest={v.foldLatest}
        key={session.id}
        sessionId={session.id}
        sessionRef={sessionRef}
        hostId={remoteHost(session.hostId) ?? null}
        onOpenFile={(path?: string) => {
          if (path && sessionFrame.openContent({ sessionId: session.id, ...(remoteHost(session.hostId) ? { hostId: remoteHost(session.hostId)! } : {}), content: { kind: "session", tab: "datei", file: path } })) return;
          if (path) {
            setOpenFile(path);
            setOpenFileRendered(true);
          }
          setActiveTab("datei");
          if (matchMedia("(min-width: 700px)").matches) sessionFrame.shell.openLayer("files");
          if (path) location.hash = sessionFrame.fileHash(session.id, path, remoteHost(session.hostId));
        }}
        items={chatItems}
        expanded={expanded}
        onToggleExpand={toggleExpanded}
        onJump={jumpTo}
        firstNewSeq={firstNew?.seq ?? null}
        onOpenVerlauf={showVerlaufTab}
        after={(item, next) => {
          if (item.kind !== "event" && item.kind !== "work") return null;
          const last = item.kind === "event" ? item.event.seq : itemLastSeq(item);
          const closed = turnsClosedBetween(tokenStats.turns, last, next ? itemFirstSeq(next) : null);
          if (closed.length === 0) return null;
          return (
            <div class="turn-stats dim">
              {turnStatsText(
                tokenStats.turns.findIndex((x: { endSeq: number }) => x.endSeq === closed[0]!.endSeq) + 1,
                closed,
              )}
            </div>
          );
        }}
      />
    );
  }

  if (visible.length === 0) {
    return (
      <div class="ui-empty">
        {status === "working" || status === "starting"
          ? tSession("session.tail_loading", { suffix: shownModel ? ` · ${shownModel}` : "" })
          : tSession("session.no_messages")}
      </div>
    );
  }
  return (
    <>
      {hiddenOlder > 0 && (
        <div class="dim" data-testid="older-hidden">
          {hiddenOlder} {tSession("session.older_entries")}
        </div>
      )}
      {visible.map((e: NormalizedEvent, i: number) => {
        const closed = turnsClosedBetween(tokenStats.turns, e.seq, visible[i + 1]?.seq ?? null);
        return (
          <Fragment key={e.seq}>
            {needsDaySeparator(visible[i - 1]?.ts, e.ts) && (
              <div class="day-sep" data-testid="day-sep">
                <span>{dayLabel(e.ts)}</span>
              </div>
            )}
            {e.seq === firstNew?.seq && (
              <div class="new-divider" id="seit-letztem-besuch">
                {tSession("session.new_since_last_visit_cap")}
              </div>
            )}
            <EventRow
              event={e}
              expanded={expanded.has(e.seq)}
              onToggleExpand={() => toggleExpanded(e.seq)}
              sessionRef={sessionRef}
              showActor={chatMultiActor}
              fileLinks={{
                sessionId: session.id,
                hrefFor: (path: string) => sessionFrame.fileHash(session.id, path, remoteHost(session.hostId) ?? undefined),
                imageSrc: (path: string) => sessionFrame.sessionApiFor(session.hostId).toolImageBlobUrl(`session=${encodeURIComponent(session.id)}`, path),
                anhangSrc: (id: string) => sessionFrame.sessionApiFor(session.hostId).attachmentUrl(id),
                onOpen: (path: string) => {
                  if (sessionFrame.openContent({ sessionId: session.id, ...(remoteHost(session.hostId) ? { hostId: remoteHost(session.hostId)! } : {}), content: { kind: "session", tab: "datei", file: path } })) return;
                  setOpenFile(path);
                  setOpenFileRendered(false);
                  setActiveTab("datei");
                  if (matchMedia("(min-width: 700px)").matches) sessionFrame.shell.openLayer("files");
                  location.hash = sessionFrame.fileHash(session.id, path, remoteHost(session.hostId));
                },
              }}
              toolResult={e.type === "tool_use" ? toolResultByToolId.get(toolIdOf(e) ?? "") : undefined}
              onJump={jumpTo}
            />
            {closed.length > 0 && (
              <div class="turn-stats dim">
                {turnStatsText(
                  tokenStats.turns.findIndex((x: { endSeq: number }) => x.endSeq === closed[0]!.endSeq) + 1,
                  closed,
                )}
              </div>
            )}
          </Fragment>
        );
      })}
    </>
  );
}
