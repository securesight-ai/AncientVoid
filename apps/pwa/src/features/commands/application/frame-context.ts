import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { CommandsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createCommandsFeature` liefert. */
export const CommandsFrameContext = createContext<CommandsFrame | null>(null);

export function useCommandsFrame(): CommandsFrame {
  const frame = useContext(CommandsFrameContext);
  if (!frame) throw new Error("commands not wired");
  return frame;
}
