import type { CommandsClient, CommandsShell } from "./application/ports.ts";
import { resetCommands, wireCommands } from "./application/frame.ts";
import { CommandBar, openCommandBar } from "./presentation/CommandBar.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface CommandsFeatureDeps {
  api: CommandsClient;
  shell: CommandsShell;
}

export interface CommandsFeature {
  CommandBar: typeof CommandBar;
  openCommandBar: typeof openCommandBar;
}

export function createCommandsFeature(deps: CommandsFeatureDeps): CommandsFeature {
  resetCommands();
  wireCommands({
    api: deps.api,
    shell: deps.shell,
  });
  return { CommandBar, openCommandBar };
}

export { CommandBar, openCommandBar };
