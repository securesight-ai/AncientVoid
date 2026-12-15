import { t } from "../../../shared/i18n/index.ts";
import { TOASTS_SHOWN, isQuestionKind, visibleToasts, type Toast } from "../domain/toasts.ts";
import { tNotifications } from "../i18n.ts";

export function ToastStack({ toasts, onOpen, onDismiss, onShowAll }: { toasts: Toast[]; onOpen: (toast: Toast) => void; onDismiss: (key: string) => void; onShowAll: () => void }) {
  return (
    <div class="toast-stack" role="status" aria-live="polite">
      {visibleToasts(toasts).map((toastItem) => (
        <div key={toastItem.key} class={`toast ${toastItem.level}${isQuestionKind(toastItem.kind) ? " question" : ""}`}>
          <button class="toast-body" type="button" onClick={() => onOpen(toastItem)}>
            <strong>{toastItem.title}</strong>
            {toastItem.detail && <span>{toastItem.detail}</span>}
          </button>
          <button class="toast-close" type="button" aria-label={t("notifications.close")} onClick={() => onDismiss(toastItem.key)}>
            ✕
          </button>
        </div>
      ))}
      {toasts.length > TOASTS_SHOWN && (
        <button class="toast-more" type="button" onClick={onShowAll}>
          +{toasts.length - TOASTS_SHOWN} {tNotifications("notifications.more_suffix")}
        </button>
      )}
    </div>
  );
}
