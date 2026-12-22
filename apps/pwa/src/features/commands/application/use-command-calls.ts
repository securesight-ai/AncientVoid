import { useCommandsFrame } from "./frame-context.ts";
import type { CommandsClient } from "./ports.ts";

/** Die drei Hub-Aufrufe der Befehlsleiste: planen, ausführen, Text umformen. Der Kontext (offene Seite,
 * Felder) kommt aus der Shell des Frames. */
export function useCommandCalls() {
  const { api, shell } = useCommandsFrame();
  return {
    plan: (text: string, answers?: Record<string, string>) => api.commandPlan(text, shell.commandContext(), answers),
    execute: (planId: string) => api.commandExecute(planId, shell.commandContext()),
    transform: (text: string, transform: string): ReturnType<CommandsClient["commandTransform"]> =>
      api.commandTransform(text, transform),
  };
}
