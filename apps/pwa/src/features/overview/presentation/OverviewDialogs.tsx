import { stripChatStyleMarker } from "@ancientvoid/contracts";
import { ConfirmDialog } from "../../../shared/ui/index.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import type { OverviewModel } from "../application/useOverview.ts";
import { t, tOverview } from "../i18n.ts";

/** Was eine Karte öffnet: Übergabe, „Hier weiterarbeiten“ und die Rückfrage vor dem Löschen. */
export function OverviewDialogs({ model }: { model: OverviewModel }) {
  const { shell, hashes } = useOverviewFrame();
  const { cardDialog, closeCardDialog, deleteAsk, onOpen, remoteHost } = model;
  return (
    <>
      {cardDialog?.kind === "handover" &&
        shell.renderHandover({
          session: cardDialog.session,
          onClose: closeCardDialog,
          onHandedOver: (created) => {
            closeCardDialog();
            onOpen(created);
          },
        })}
      {cardDialog?.kind === "lead" &&
        shell.renderLeadHandover({
          session: cardDialog.session,
          onClose: closeCardDialog,
          onMoved: (targetId) => {
            closeCardDialog();
            location.hash = hashes.session(targetId, remoteHost(cardDialog.session.hostId));
          },
        })}
      <ConfirmDialog
        open={deleteAsk !== null}
        onClose={() => model.setDeleteAsk(null)}
        onConfirm={() => void model.removeConfirmed()}
        title={t("common.delete")}
        body={deleteAsk?.length === 1 && !deleteAsk[0]!.archived
          ? tOverview("overview.delete_active", { name: deleteAsk[0]!.focus?.text || deleteAsk[0]!.title || (deleteAsk[0]!.originIntent ? stripChatStyleMarker(deleteAsk[0]!.originIntent) : null) || deleteAsk[0]!.id })
          : t("common.delete_forever", { "label": deleteAsk === null ? "" : deleteAsk.length === 1 ? t("common.one_session") : t("common.n_sessions", { "n": deleteAsk.length }) })}
        danger
        confirmLabel={t("common.delete")}
        busy={model.deleting}
      />
    </>
  );
}
