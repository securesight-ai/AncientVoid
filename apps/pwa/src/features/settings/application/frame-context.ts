import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { SettingsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createSettingsFeature` liefert. */
export const SettingsFrameContext = createContext<SettingsFrame | null>(null);

export function useSettingsFrame(): SettingsFrame {
  const frame = useContext(SettingsFrameContext);
  if (!frame) throw new Error("settings not wired");
  return frame;
}
