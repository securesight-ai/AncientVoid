/**
 * EPIC-P96 T96.13b: Factory-/Harness-Hooks.
 * Session-Capture, Checkpoint-Zuordnung, Egress-Sperre, Hub-Manifest
 * (AC-P96-12/13, PM96-9 / Q24/Q25). Kein Entire-Server, kein Hook-Egress.
 * P112 T112.54: aufgeteilt (N11 ≤400).
 */

export {
  QUALIFIED_HARNESS_CANDIDATES,
  type EmitFactoryHarnessBundleInput,
} from "./harness-hooks-types.ts";
export { bindCheckpoint, bindSessionCapture } from "./harness-session-bind.ts";
export {
  assertHookEgressLocked,
  buildHubHarnessManifest,
  emitFactoryHarnessBundle,
  qualifyHarnessAdapter,
} from "./harness-qualify-emit.ts";
