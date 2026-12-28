import { isLastSession } from "../../../shared/session/current.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import type { OverviewSession } from "../application/ports.ts";
import { pendingFor } from "../application/queue.ts";
import type { OverviewModel } from "../application/useOverview.ts";
import { SessionRow } from "./SessionRow.tsx";

/** Eine Karte mit allem, was die Übersicht über ihre Session weiß — dieselbe in der Liste und im Sessions-Modal (EPIC-P128 T128.3). */
export function OverviewCard({ model, session: s }: { model: OverviewModel; session: OverviewSession }) {
  const { targetKey } = useOverviewFrame();
  const hostId = model.remoteHost(s.hostId);
  const key = model.sessionKey(s);
  return (
    <SessionRow
      session={s}
      hit={model.contentHits.get(model.hitKey(s.id))}
      hosts={model.hosts ?? []}
      onOpen={model.onOpen}
      isLast={isLastSession(model.lastSession, s.id, hostId)}
      approval={hostId ? null : pendingFor(model.open, s.id)}
      onDecided={(id) => model.setDecided((prev) => new Set(prev).add(id))}
      moved={model.moved.current.has(`${s.hostId ?? ""}:${s.id}`)}
      inWindow={model.windowKeys.has(targetKey({ kind: "session", sessionId: s.id, ...(hostId ? { hostId } : {}) }))}
      tileNo={model.tileNos?.get(`${hostId ?? ""}:${s.id}`)}
      deskNo={model.deskNos.get(`${hostId ?? ""}:${s.id}`)}
      onArchive={model.archive}
      onPin={model.pin}
      onDone={model.done}
      onDelete={(record) => void model.remove([record])}
      onDialog={model.openCardDialog}
      {...(model.showArchived ? {
        selection: {
          checked: model.selected.has(key),
          disabled: model.deleting,
          toggle: (checked: boolean) => model.setSelected((prev) => {
            const next = new Set(prev);
            if (checked) next.add(key);
            else next.delete(key);
            return next;
          }),
        },
      } : {})}
    />
  );
}
