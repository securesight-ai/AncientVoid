

import { t } from "../../../shared/i18n/index.ts";
import { projectName } from "../domain/project-name.ts";
import { touchField } from "../application/shell-kit.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useViewModel } from "./use-view-model.ts";
import { tSession } from "../i18n.ts";

export function SessionTitleControl() {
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
        onFocus={() => touchField("session_title")}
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
      {record.originIntent && (
        <span class="session-origin">
          {t("session.origin_intent", { text: record.originIntent })}
        </span>
      )}
    </button>
  );
}
