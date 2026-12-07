import type { LoopCapabilities, LoopConnector, LoopStartSpec } from "@ancientvoid/contracts";

/** Ein hub-getriebener Loop in der Form von ralph-hub (ADR-0110): Ziel, Agenten-Befehl, Turn-Limit. */
const HUB_CAPS: LoopCapabilities = {
  agents: "hub",
  intake: ["prompt", "backlog"],
  modes: ["goal-gate"],
  riskyModes: [],
  orchestrators: [],
  controls: ["pause", "resume"],
  gates: ["verify"],
  asks: "none",
  options: [
    { key: "target", label: "Ziel (Epic, Bug oder neuer Kurzname)", kind: "text", required: true },
    { key: "command", label: "Agenten-Befehl (Prompt als {prompt} oder letztes Argument)", kind: "text", required: true },
    { key: "maxTurns", label: "Turn-Limit", kind: "text" },
  ],
};

/** Minimaler Connector ohne Wirkung: `start` meldet die Startvorgabe an `onStart` und Ende. */
export function createHubLoop(onStart: (spec: LoopStartSpec) => void = () => undefined): LoopConnector {
  return {
    id: "hub-loop",
    version: "0.0.0",
    capabilities: () => HUB_CAPS,
    async start(spec) {
      onStart(spec);
      return { sessionId: "hub-loop" };
    },
    async control() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}
