import { useSettingsFrame } from "../application/frame-context.ts";
import type { SettingsDisplayInput } from "../application/ports.ts";

/** Kopie aus shared/StatusDot.tsx (EPIC-P112 T112.72); die Statusregel kommt über den Port `display`. */
export function StatusDot({ label = true, class: cls, ...input }: SettingsDisplayInput & { label?: boolean; class?: string }) {
  const display = useSettingsFrame().display;
  const state = display.state(input);
  const text = display.label(input);
  return (
    <span class={`status status-${state}${cls ? ` ${cls}` : ""}`} data-status={input.status} data-display={state} title={label ? undefined : text}>
      <span key={state} class={`status-mark${MOTION[state] ? ` ${MOTION[state]}` : ""}`} aria-hidden="true" />
      <span class={label ? "status-label" : "status-label sr-only"}>{text}</span>
    </span>
  );
}

const MOTION: Record<string, string> = {
  working: "mv-breathe",
  approval: "mv-call",
  question: "mv-call",
  done: "mv-snap",
  error: "mv-shake",
};
