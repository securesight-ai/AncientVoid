import { createContext, type Context } from "preact";
import { useContext } from "preact/hooks";

/**
 * EPIC-P6 / P101 shared/session: which host a view talks to. The default value
 * (hubApi) is bound in the shared shim so this module never imports api.ts
 * (shared-nur-ausnahmeliste: only allowlisted shared buckets).
 */
export function createApiContext<T>(defaultValue: T): {
  ApiContext: Context<T>;
  useApi: () => T;
} {
  const ApiContext = createContext<T>(defaultValue);
  return {
    ApiContext,
    useApi: () => useContext(ApiContext),
  };
}
