import type { SearchApiPort, SearchShell } from "./application/ports.ts";
import { resetSearch, wireSearch } from "./application/frame.ts";
import { SearchPane } from "./presentation/SearchPane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SearchFeatureDeps {
  api: SearchApiPort;
  shell: SearchShell;
}

export interface SearchFeature {
  SearchPane: typeof SearchPane;
}

export function createSearchFeature(deps: SearchFeatureDeps): SearchFeature {
  resetSearch();
  wireSearch({ api: deps.api, shell: deps.shell });
  return { SearchPane };
}
