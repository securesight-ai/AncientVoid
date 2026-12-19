import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { SearchFrame } from "./frame.ts";

/** Die Verdrahtung dieser App-Instanz; gesetzt vom Provider, den `createSearchFeature` liefert. */
export const SearchFrameContext = createContext<SearchFrame | null>(null);

export function useSearchFrame(): SearchFrame {
  const frame = useContext(SearchFrameContext);
  if (!frame) throw new Error("search not wired");
  return frame;
}
