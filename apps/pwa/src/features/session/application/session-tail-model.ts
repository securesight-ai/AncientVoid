import { createContext } from "preact";
import { useContext } from "preact/hooks";

/**
 * Combined view-model for SessionTail presentation (T101.24).
 * Assembled in SessionTail from the seven application hooks.
 * Presentation reads many fields; keep the boundary open so hooks can evolve
 * without a 400-line type file.
 */
export type SessionTailModel = any;

export const SessionTailModelContext = createContext<SessionTailModel | null>(null);

export function useSessionTailModel(): SessionTailModel {
  const m = useContext(SessionTailModelContext);
  if (!m) throw new Error("SessionTailModelContext missing");
  return m;
}
