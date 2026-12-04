import { useApi } from "../../shared/api-context.ts";
import type { SessionAwareApi } from "./application/ports.ts";

/** ApiContext unter SessionTail liefert HubApi & SessionClient (T101.25). */
export function useSessionApi(): SessionAwareApi {
  return useApi() as SessionAwareApi;
}
