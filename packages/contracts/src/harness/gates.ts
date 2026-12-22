/**
 * EPIC-P106 T106.44: die Absagen liegen in contracts, weil sie reine Politik ueber
 * Vertragsformen sind (`HarnessFeatures`, `SessionSpec`, `SteerInput`) — der Kern und
 * seine Tests brauchen sie, die Flaehe auch, und eine Kante core → hub waer abwaerts.
 */
import type { HarnessFeatures, SteerInput } from "./adapter.ts";
import type { SessionSpec } from "../sessions/session.ts";

/**
 * ADR-0018: the server refuses what a harness can't do, before the adapter
 * sees it — a hidden button protects nothing. Returns the reason in words,
 * or null when the request fits.
 *
 * Skills are not checked here: the hub puts a skill chain in front of any
 * prompt itself (T5.x); `features.skills` only names native invocation.
 */
export function refuseSpec(features: HarnessFeatures, adapter: string, spec: Pick<SessionSpec, "model" | "args" | "attachments">): string | null {
  if (spec.model && features.modelChoice === "none") return `${adapter} kann beim Start kein Modell wählen.`;
  // AC-P7-4: an observer takes no input — its attachments would vanish.
  if (spec.attachments?.length && !features.followUp && !features.interrupt) return `${adapter} beobachtet nur — Anhänge kommen dort nicht an.`;
  const mode = (spec.args as { permissionMode?: unknown } | undefined)?.permissionMode;
  if (typeof mode === "string" && mode && !features.permissionModes.includes(mode)) return `${adapter} kennt den Modus „${mode}“ nicht.`;
  const effort = (spec.args as { effort?: unknown } | undefined)?.effort;
  if (typeof effort === "string" && effort) {
    if (!features.effortChoice) return `${adapter} kann keine Effort-Stufe wählen.`;
    if (!validEffort(effort)) return UNGUELTIGE_EFFORT;
  }
  const agent = (spec.args as { agent?: unknown } | undefined)?.agent;
  if (typeof agent === "string" && agent && !features.agents) return `${adapter} kennt keine Agenten.`;
  return null;
}

/** ADR-0155 §2: Grenzen der Modell-ID einer Einmalwahl. Nur geprüft — die ID wird nie verändert,
 * weil genau sie beim Adapter ankommt. */
const TURN_MODEL_MAX_LENGTH = 200;
const UNGUELTIGE_MODELL_ID = `Die Modell-ID ist ungültig — leer, länger als ${TURN_MODEL_MAX_LENGTH} Zeichen oder mit Steuerzeichen.`;

function validTurnModel(model: string): boolean {
  if (!model.trim() || model.length > TURN_MODEL_MAX_LENGTH) return false;
  for (let i = 0; i < model.length; i++) {
    const code = model.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

/** ADR-0158: eine Stufe ist ein kurzes Wort aus Kleinbuchstaben — die Katalogprüfung (welche Stufe welches Modell kennt) macht der Hub. */
const UNGUELTIGE_EFFORT = "Die Effort-Stufe ist ungültig — erlaubt sind 1 bis 16 Kleinbuchstaben.";
export function validEffort(effort: string): boolean {
  return /^[a-z]{1,16}$/.test(effort);
}

export function refuseSteer(features: HarnessFeatures, adapter: string, input: SteerInput): string | null {
  if (input.kind === "prompt" && !features.followUp) return `${adapter} nimmt keine weiteren Eingaben an.`;
  if (input.kind === "prompt" && input.model !== undefined) {
    if (features.turnModel !== "restart") return `${adapter} kann das Modell nicht für einen einzelnen Zug wählen.`;
    if (!validTurnModel(input.model)) return UNGUELTIGE_MODELL_ID;
  }
  if (input.kind === "park" && !features.interrupt) return `${adapter} kann einen laufenden Zug nicht anhalten.`;
  if (input.kind === "configure") {
    if (input.model === undefined && input.permissionMode === undefined && input.effort === undefined) return "Nichts zu ändern.";
    if (input.effort !== undefined && input.effort !== null) {
      if (!features.effortChoice) return `${adapter} kann keine Effort-Stufe wählen.`;
      if (!validEffort(input.effort)) return UNGUELTIGE_EFFORT;
    }
    if (input.model !== undefined && !features.modelSwitch) return `${adapter} kann das Modell nach dem Start nicht wechseln.`;
    if (input.permissionMode !== undefined && !features.permissionModes.includes(input.permissionMode))
      return `${adapter} kennt den Modus „${input.permissionMode}“ nicht.`;
  }
  return null;
}
