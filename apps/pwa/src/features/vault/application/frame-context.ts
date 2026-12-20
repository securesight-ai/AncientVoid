import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { VaultFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createVaultFeature` liefert. */
export const VaultFrameContext = createContext<VaultFrame | null>(null);

export function useVaultFrame(): VaultFrame {
  const frame = useContext(VaultFrameContext);
  if (!frame) throw new Error("vault not wired");
  return frame;
}
