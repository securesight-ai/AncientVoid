import { t } from "../../../shared/i18n/index.ts";
import { tSession } from "../i18n.ts";
import { useShelfCopy } from "../application/use-shelf-copy.ts";


/** T8.4: take an answer along — one tap, no selecting on a phone. */
export function CopyButton({ text }: { text: string }) {
  const { state, copy } = useShelfCopy("eintrag");
  return (
    <button
      type="button"
      class="link-btn copy-btn"
      onClick={(ev) => {
        ev.stopPropagation();
        void copy(text);
      }}
    >
      {state === "ok" ? t("session.copied") : state === "fail" ? tSession("session.not_allowed") : t("session.copy")}
    </button>
  );
}
