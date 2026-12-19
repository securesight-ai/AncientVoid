import type { CommandsClient, CommandsShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { CommandsFrame } from "./application/frame.ts";
import { CommandsFrameContext } from "./application/frame-context.ts";
import { CommandBar, openCommandBar } from "./presentation/CommandBar.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface CommandsFeatureDeps {
  api: CommandsClient;
  shell: CommandsShell;
}

export interface CommandsFeature {
  CommandBar: typeof CommandBar;
  openCommandBar: typeof openCommandBar;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: CommandsFrame;
}

export function createCommandsFeature(deps: CommandsFeatureDeps): CommandsFeature {
  const frame: CommandsFrame = {
    api: deps.api,
    shell: deps.shell,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(CommandsFrameContext.Provider, { value: frame }, children) as VNode;
  return { CommandBar, openCommandBar, Provider, frame };
}

export { CommandBar, openCommandBar };
