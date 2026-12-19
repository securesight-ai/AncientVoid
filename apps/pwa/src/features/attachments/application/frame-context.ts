import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { AttachmentsFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createAttachmentsFeature` liefert. */
export const AttachmentsFrameContext = createContext<AttachmentsFrame | null>(null);

export function useAttachmentsFrame(): AttachmentsFrame {
  const frame = useContext(AttachmentsFrameContext);
  if (!frame) throw new Error("attachments not wired");
  return frame;
}
