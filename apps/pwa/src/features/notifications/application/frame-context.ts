import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { NotificationsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createNotificationsFeature` liefert. */
export const NotificationsFrameContext = createContext<NotificationsFrame | null>(null);

export function useNotificationsFrame(): NotificationsFrame {
  const frame = useContext(NotificationsFrameContext);
  if (!frame) throw new Error("notifications not wired");
  return frame;
}
