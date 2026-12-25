import type { AppEntry } from "../domain/types.ts";
import { tApps } from "../i18n.ts";
import { ConfirmDialog } from "../../../shared/ui/index.ts";

type AppsDialogsProps = {
  askRemove: AppEntry | null;
  askReplace: AppEntry | null;
  onCloseRemove: () => void;
  onCloseReplace: () => void;
  onConfirmRemove: () => void;
  onConfirmReplace: () => void;
};

/** Die beiden Rückfragen der App-Liste: einen Eintrag mit offenem Editor entfernen, sein Ziel wechseln. */
export function AppsDialogs({ askRemove, askReplace, onCloseRemove, onCloseReplace, onConfirmRemove, onConfirmReplace }: AppsDialogsProps) {
  return (
    <>
      <ConfirmDialog
        open={askRemove !== null}
        onClose={onCloseRemove}
        onConfirm={onConfirmRemove}
        title={tApps("apps.remove_running_title")}
        body={askRemove ? tApps("apps.remove_running_body", { name: askRemove.name }) : ""}
        danger
        confirmLabel={tApps("apps.remove")}
        testid="apps-remove-running"
      />
      <ConfirmDialog
        open={askReplace !== null}
        onClose={onCloseReplace}
        onConfirm={onConfirmReplace}
        title={tApps("apps.replace_running_title")}
        body={askReplace ? tApps("apps.replace_running_body", { name: askReplace.name }) : ""}
        confirmLabel={tApps("apps.save")}
        testid="apps-replace-running"
      />
    </>
  );
}
