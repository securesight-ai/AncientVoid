import { useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/** T8.4: take an answer along — one tap, no selecting on a phone. */
export function CopyButton({ text }: { text: string }) {
  const sessionFrame = useSessionFrame();
  const [done, setDone] = useState<"" | "ok" | "fail">("");
  return (
    <button
      type="button"
      class="link-btn copy-btn"
      onClick={(ev) => {
        ev.stopPropagation();
        void sessionFrame.shell.copyIntoShelf(text, "eintrag").then((ok) => setDone(ok ? "ok" : "fail"));
        setTimeout(() => setDone(""), 1500);
      }}
    >
      {done === "ok" ? t("session.copied") : done === "fail" ? tSession("session.not_allowed") : t("session.copy")}
    </button>
  );
}
