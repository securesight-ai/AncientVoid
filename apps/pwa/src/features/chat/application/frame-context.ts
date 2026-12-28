import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ChatFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createChatFeature` liefert. */
export const ChatFrameContext = createContext<ChatFrame | null>(null);

export function useChatFrame(): ChatFrame {
  const frame = useContext(ChatFrameContext);
  if (!frame) throw new Error("chat not wired");
  return frame;
}
