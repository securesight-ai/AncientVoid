import { t } from "../../../shared/i18n/index.ts";
import { QUICK_KIND_LABEL, type QuickItem, type QuickTarget } from "../application/quick.ts";

export function QuickJumps(props: {
  jumps: QuickItem[];
  selected: number;
  onJump: (target: QuickTarget) => void;
}) {
  const { jumps, selected, onJump } = props;
  if (jumps.length === 0) return null;
  return (
    <div class="quick-jumps" id="quick-jumps" role="listbox" aria-label={t("commands.jump_to")}>
      {jumps.map((j, i) => (
        <button
          key={`${j.kind}-${j.label}-${i}`}
          id={`quick-jump-${i}`}
          type="button"
          role="option"
          aria-selected={i === selected}
          class={`quick-jump${i === selected ? " selected" : ""}`}
          onClick={() => onJump(j.target)}
        >
          <span class="quick-kind">{t(QUICK_KIND_LABEL[j.kind])}</span>
          <span class="quick-label">{j.label}</span>
          <span class="quick-detail dim">{j.detail}</span>
        </button>
      ))}
    </div>
  );
}
