import { t } from "../../../shared/i18n/index.ts";
import type { Ref } from "preact";
import { Button } from "../../../shared/ui/index.ts";
import type { QuickItem } from "../application/quick.ts";
import { tCommands } from "../i18n.ts";

export function CommandForm(props: {
  inputRef: Ref<HTMLInputElement>;
  text: string;
  busy: boolean;
  voice: "off" | "on" | "working";
  onVoice: () => void;
  jumps: QuickItem[];
  selected: number;
  onText: (text: string) => void;
  onSelected: (update: (i: number) => number) => void;
  onSubmitChosen: () => void;
  onSubmitText: () => void;
  onClose: () => void;
}) {
  const {
    inputRef,
    text,
    busy,
    jumps,
    selected,
    onText,
    onSelected,
    onSubmitChosen,
    onSubmitText,
    onClose,
    voice,
    onVoice,
  } = props;
  return (
    <form
      class="command-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (jumps[selected]) return onSubmitChosen();
        onSubmitText();
      }}
    >
      <input
        ref={inputRef}
        value={text}
        placeholder={tCommands("commands.palette_hint")}
        aria-label={tCommands("commands.commandpalette")}
        role="combobox"
        aria-expanded={jumps.length > 0}
        aria-controls="quick-jumps"
        aria-activedescendant={selected >= 0 ? `quick-jump-${selected}` : undefined}
        onInput={(e) => onText((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (jumps.length === 0 || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          onSelected((i) =>
            e.key === "ArrowDown" ? Math.min(i + 1, jumps.length - 1) : Math.max(i - 1, -1),
          );
        }}
      />
      <button type="button" class={`ui-button command-mic${voice === "on" ? " live" : ""}`} data-shortcut="command.speak" disabled={voice === "working"}
        aria-pressed={voice === "on"} aria-label={tCommands(voice === "on" ? "commands.speak_stop" : "commands.speak")} title={tCommands(voice === "on" ? "commands.speak_stop" : "commands.speak")} onClick={onVoice}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
      <Button type="submit" disabled={busy || !text.trim()} variant="primary">
        {busy ? "…" : tCommands("commands.plan_btn")}
      </Button>
      <Button aria-label={t("common.close")} onClick={onClose}>
        ✕
      </Button>
    </form>
  );
}
