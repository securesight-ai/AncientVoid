import type { StatusClient } from "./application/ports.ts";
import { StatusPage, setStatusApi } from "./presentation/StatusPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface StatusFeatureDeps {
  api: StatusClient;
}

export interface StatusFeature {
  StatusPage: typeof StatusPage;
}

export function createStatusFeature(deps: StatusFeatureDeps): StatusFeature {
  setStatusApi(deps.api);
  return { StatusPage };
}

export type {
  StatusAdapterInfo,
  StatusAdapterUsage,
  StatusClient,
} from "./application/ports.ts";
