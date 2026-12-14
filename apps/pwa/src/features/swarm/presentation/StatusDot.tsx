import { displayLabel, displayState, type DisplayInput } from "../domain/display-state.ts";

/** Kopie aus shared/StatusDot.tsx (EPIC-P112 T112.85). */
export function StatusDot({ label = true, class: cls, ...input }: DisplayInput & { label?: boolean; class?: string }) {
  const state = displayState(input);
  const text = displayLabel(input);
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
