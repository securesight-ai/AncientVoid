/** P112 T112.126 — Frame des Moduls commands: injizierte Ports. Die Instanz entsteht in `createCommandsFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { CommandsClient, CommandsShell, OpenContentRef } from "./ports.ts";
export type CommandsFrame = {
  api: CommandsClient;
  shell: CommandsShell;
};
