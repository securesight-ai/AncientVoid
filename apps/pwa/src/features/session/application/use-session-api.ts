import { useApi } from "./api-context.ts";
import type { SessionAwareApi } from "./ports.ts";

/** ApiContext unter SessionTail liefert SessionAwareApi & SessionClient (T101.25). */
export function useSessionApi(): SessionAwareApi {
  return useApi() as SessionAwareApi;
}
