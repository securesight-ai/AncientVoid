import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { FilesFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createFilesFeature` liefert. */
export const FilesFrameContext = createContext<FilesFrame | null>(null);

export function useFilesFrame(): FilesFrame {
  const frame = useContext(FilesFrameContext);
  if (!frame) throw new Error("files not wired");
  return frame;
}
