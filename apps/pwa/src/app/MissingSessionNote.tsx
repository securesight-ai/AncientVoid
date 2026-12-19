import { t } from "../shared/i18n/index.ts";
import { tApp } from "./i18n.ts";
import type { SessionLoadFailure } from "./route.ts";

/**
 * BUG-0426: eine Session-Adresse, die nicht öffnete — gelöscht oder nicht erreichbar —,
 * endet auf der Übersicht mit diesem Hinweis statt stumm (Fail loud). Gleiche Leiste wie die
 * Offline-Meldung darüber; die Adresse bleibt auf der angeforderten Session: „Erneut versuchen“
 * lädt neu, „Zur Übersicht“ räumt sie weg.
 */
export function MissingSessionNote({ reason, onClose }: { reason: SessionLoadFailure; onClose: () => void }) {
  return (
    <div class="topbar">
      <div class="badge-stale offline-note" role="alert" data-testid="missing-session-note">
        {reason === "gone" ? tApp("app.session_gone") : tApp("app.session_unreachable")}{" "}
        {reason === "unreachable" && (
          <button type="button" class="link-btn" onClick={() => location.reload()}>
            {t("common.retry")}
          </button>
        )}{" "}
        <button type="button" class="link-btn" onClick={onClose}>
          {t("app.to_overview")}
        </button>
      </div>
    </div>
  );
}
