import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ApprovalsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createApprovalsFeature` liefert. */
export const ApprovalsFrameContext = createContext<ApprovalsFrame | null>(null);

export function useApprovalsFrame(): ApprovalsFrame {
  const frame = useContext(ApprovalsFrameContext);
  if (!frame) throw new Error("approvals not wired");
  return frame;
}
