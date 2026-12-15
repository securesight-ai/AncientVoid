import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { sessionApiFor } from "./frame.ts";
import type { SessionAwareApi } from "./ports.ts";

/**
 * EPIC-P6: which host a view talks to. SessionTailView liefert den host-gebundenen
 * Client; ohne Provider gilt wie bisher der heimische Hub (früher der Vorgabewert
 * `hubApi` aus shared/api-context.ts — T112.104). Der Client kommt über den Frame,
 * damit application/ infrastructure/ nicht importiert.
 */
export const ApiContext = createContext<SessionAwareApi | null>(null);

export function useApi(): SessionAwareApi {
  return useContext(ApiContext) ?? sessionApiFor(null);
}
