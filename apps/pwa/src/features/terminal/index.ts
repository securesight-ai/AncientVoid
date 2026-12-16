import { resetTerminal, wireTerminal, type TerminalFrame } from "./application/frame.ts";
import { TerminalPage } from "./presentation/TerminalEntry.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface TerminalFeatureDeps {
  api: TerminalFrame["api"];
  last: TerminalFrame["last"];
  clipboard: TerminalFrame["clipboard"];
}

export interface TerminalFeature {
  TerminalPage: typeof TerminalPage;
}

export function createTerminalFeature(deps: TerminalFeatureDeps): TerminalFeature {
  resetTerminal();
  wireTerminal({ api: deps.api, last: deps.last, clipboard: deps.clipboard });
  return { TerminalPage };
}
