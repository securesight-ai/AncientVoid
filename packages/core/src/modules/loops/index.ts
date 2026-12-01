/** Public API of this module (ADR-0020). Other modules import only from here. */
export { LoopRegistry, NOT_CONFIGURED_REASON, loopSessionTitle, toStartSpec } from "./registry.ts";
export { loopAsAdapter } from "./loop-adapter.ts";
export { loopAgents, withAgentCommand, withAgentOptions, type LoopAgent } from "./agents.ts";
export { internalLoopStarter, LOOP_REVIEW_ACTOR } from "./internal-starter.ts";
export { loadLoops } from "./load.ts";
