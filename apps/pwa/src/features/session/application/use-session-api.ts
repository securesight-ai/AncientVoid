import { useApi } from "../session-deps.ts";
import type { SessionAwareApi } from "./ports.ts";

/** ApiContext unter SessionTail liefert HubApi & SessionClient (T101.25). */
export function useSessionApi(): SessionAwareApi {
  return useApi() as SessionAwareApi;
}
