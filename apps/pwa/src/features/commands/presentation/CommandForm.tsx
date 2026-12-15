import { t } from "../../../shared/i18n/index.ts";
import type { Ref } from "preact";
import { Button } from "../../../shared/ui/index.ts";
import type { QuickItem } from "../application/quick.ts";
import { tCommands } from "../i18n.ts";

export function CommandForm(props: {
  inputRef: Ref<HTMLInputElement>;
  text: string;
  busy: boolean;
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
      <Button type="submit" disabled={busy || !text.trim()} variant="primary">
        {busy ? "…" : tCommands("commands.plan_btn")}
      </Button>
      <Button aria-label={t("common.close")} onClick={onClose}>
        ✕
      </Button>
    </form>
  );
}
