import { verlaufKurz } from "../domain/prompt-history.ts";
import { tComposer } from "../i18n.ts";

export function ComposerHistory(props: {
  verlauf: string[];
  verlaufIndex: number;
  verlaufOffen: boolean;
  setVerlaufOffen: (v: boolean | ((o: boolean) => boolean)) => void;
  eintragNehmen: (eintrag: string) => void;
}) {
  const { verlauf, verlaufIndex, verlaufOffen, setVerlaufOffen, eintragNehmen } = props;
  return (
    <div class="composer-history" data-testid="composer-history">
      {verlaufOffen ? (
        <div
          class="composer-history-list"
          role="listbox"
          aria-label={tComposer("composer.history_label")}
          data-testid="composer-history-list"
        >
          {verlauf.length === 0 ? (
            <div class="dim" data-testid="composer-history-empty">
              {tComposer("composer.history_empty")}
            </div>
          ) : (
            verlauf.slice(0, 20).map((eintrag, i) => (
              <div
                key={`${i}:${eintrag.slice(0, 32)}`}
                class={i === verlaufIndex ? "history-entry is-selected" : "history-entry"}
                role="option"
                tabIndex={0}
                aria-selected={i === verlaufIndex}
                data-testid="composer-history-entry"
                onClick={() => eintragNehmen(eintrag)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  eintragNehmen(eintrag);
                }}
              >
                {verlaufKurz(eintrag)}
              </div>
            ))
          )}
        </div>
      ) : null}
      <div class="composer-history-bar">
        <button
          type="button"
          class="history-toggle"
          data-testid="composer-history-toggle"
          aria-expanded={verlaufOffen}
          title={tComposer("composer.history_hint")}
          onClick={() => setVerlaufOffen((offen) => !offen)}
        >
          {`\u2193 ${tComposer("composer.history_button")}`}
          {verlauf.length > 0 ? ` \u00b7 ${verlauf.length}` : ""}
        </button>
      </div>
    </div>
  );
}
