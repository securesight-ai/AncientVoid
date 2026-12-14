import type { CodeApiPort, CodeShell, OpenContentRef } from "./application/ports.ts";
import { resetCode, wireCode } from "./application/frame.ts";
import { CodePane } from "./presentation/CodePane.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface CodeFeatureDeps {
  api: CodeApiPort;
  shell: CodeShell;
  openContent: (ref: OpenContentRef) => boolean;
}

export interface CodeFeature {
  CodePane: typeof CodePane;
}

export function createCodeFeature(deps: CodeFeatureDeps): CodeFeature {
  resetCode();
  wireCode({
    api: deps.api,
    shell: deps.shell,
    openContent: deps.openContent,
  });
  return { CodePane };
}
