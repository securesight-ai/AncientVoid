

import { stripChatStyleMarker } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";

import { projectName } from "../domain/project-name.ts";

import { Button } from "../../../shared/ui/index.ts";

import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


export function SessionTitleControl() {
  const sessionFrame = useSessionFrame();
  const {
    session,
    record,
    renaming,
    titleDraft,
    setTitleDraft,
    setTitleModalOpen,
    saveTitle,
    title,
  } = useViewModel();
  const origin = record.originIntent ? stripChatStyleMarker(record.originIntent) : null;
  return renaming ? (
    <form
      class="rename-form"
      onSubmit={(e) => {
        e.preventDefault();
        void saveTitle();
      }}
    >
      <input
        aria-label={tSession("session.new_title")}
        value={titleDraft}
        maxLength={80}
        onFocus={() => sessionFrame.shell.touchField("session_title")}
        onInput={(e) => setTitleDraft((e.target as HTMLInputElement).value)}
      />
      <Button type="submit" variant="primary">
        {t("common.ok")}
      </Button>
    </form>
  ) : (
    <button
      type="button"
      class="session-top-heading"
      aria-haspopup="dialog"
      title={tSession("session.show_full_title")}
      onClick={() => setTitleModalOpen(true)}
    >
      <span class="session-top-title">{title ?? projectName(session.project)}</span>
      {origin && (
        <span class="session-origin">
          {t("session.origin_intent", { text: origin })}
        </span>
      )}
    </button>
  );
}
