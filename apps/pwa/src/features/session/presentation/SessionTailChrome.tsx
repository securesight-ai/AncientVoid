import type { ComponentChildren } from "preact";
import { t } from "../../../shared/i18n/index.ts";
import { useViewModel } from "./use-view-model.ts";
import { SessionHead } from "./SessionHead.tsx";
import { NewSinceVisit, SessionNotes } from "./SessionNotes.tsx";
import { SessionBanners } from "./SessionBanners.tsx";
import { SessionScrollArea } from "./SessionScrollArea.tsx";
import { SessionDockPanel } from "./SessionDockPanel.tsx";
import { SessionDialogs } from "./SessionDialogs.tsx";
import type { SessionViewKind } from "../application/frame.ts";

export function SessionTailChrome(props: {
  pc: { open: boolean };
  viewWindow: { id: string } | null | undefined;
  viewKind: SessionViewKind | null;
  detach: ComponentChildren;
  diffWarning: ComponentChildren;
  showVerlaufFilterBar: boolean;
}) {
  const { status, graphFull, copyFlash, activeTab } = useViewModel();
  return (
    <>
      <div
        data-tab={activeTab}
        class={`session-live${status === "working" ? " st-working" : status === "waiting_approval" ? " st-waiting" : ""}${graphFull ? " graph-full" : ""}`}
      >
        {copyFlash && (
          <div class="copy-flash" role="status">
            {t("common.copied_to_clipboard")}
          </div>
        )}
        <div>
          <SessionHead pc={props.pc} detach={props.detach} />
          <SessionNotes />
          <SessionBanners />
          <SessionScrollArea
            pc={props.pc}
            viewWindow={props.viewWindow}
            viewKind={props.viewKind}
            diffWarning={props.diffWarning}
          />
          <NewSinceVisit />
          <SessionDockPanel showVerlaufFilterBar={props.showVerlaufFilterBar} pc={props.pc} />
        </div>
      </div>
      <SessionDialogs />
    </>
  );
}
