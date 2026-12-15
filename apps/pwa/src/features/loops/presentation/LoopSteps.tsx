import type { LoopView } from "../domain/loop-view.ts";
import { tLoops, type LoopsI18nKey } from "../i18n.ts";

export const GATE_STATE: Record<string, string> = { running: "läuft", passed: "bestanden", pass: "bestanden", failed: "fehlgeschlagen", fail: "fehlgeschlagen", green: "grün", red: "rot" };

/** Die Schritte eines Dark-Laufs in Worten; Gates anderer Loops stehen da unter ihrem Namen. */
const STEP_LABEL: Record<string, LoopsI18nKey> = { verify: "loops.step_verify", review: "loops.step_review", ci: "loops.step_ci", merge: "loops.step_merge", policy: "loops.step_policy" };

/** Gate-Meldungen verschiedener Loops auf die vier Schritt-Stände: erledigt, aktuell, rot, offen. */
function stepState(state: string): "green" | "running" | "red" | "pending" {
  if (/^(green|passed|pass|success|ok)$/i.test(state)) return "green";
  if (/^(red|failed|fail|error)$/i.test(state)) return "red";
  if (/^(running|in_progress)$/i.test(state)) return "running";
  return "pending";
}

/** BUG-0347: die Schritte des Laufs als Leiste — erledigt, aktuell, rot, offen — auf einen Blick statt einer Zeile. */
export function LoopSteps({ names, view }: { names: readonly string[]; view: LoopView }) {
  if (view.gates.length === 0 || names.length === 0) return null;
  return (
    <ol class="loop-steps" aria-label={tLoops("loops.steps")}>
      {names.map((name) => {
        const raw = view.gates.find((gate) => gate.name === name)?.state ?? "pending";
        const state = stepState(raw);
        const label = STEP_LABEL[name] ? tLoops(STEP_LABEL[name]) : name;
        return (
          <li key={name} class="loop-step" data-state={state} data-gate={name} aria-current={state === "running" ? "step" : undefined}>
            <span class="loop-step-mark" aria-hidden="true">
              {state === "green" ? "✓" : ""}
            </span>
            <span class="loop-step-label">{label}</span>
            {GATE_STATE[raw] && <span class="sr-only">{`: ${GATE_STATE[raw]}`}</span>}
          </li>
        );
      })}
    </ol>
  );
}
