import { type AdapterDescriptor, type AdapterCapabilities } from "@ancientvoid/contracts";
import { z } from "zod";

export const DummyConfig = z.object({
  /** P27 synthetic native-resume declaration, enabled only in test configs. */
  hubResume: z.boolean().default(false),
  /** ADR-0155 (EPIC-P117 T117.3): der Dummy ist Träger der Tests zur Einmalwahl. Nur hiermit
   * meldet er `turnModel: "restart"` — ohne Schalter bleibt alles, wie es war. */
  turnModel: z.boolean().default(false),
  eventsPerSecond: z.number().int().min(1).max(100).default(5),
  cycleTypes: z.boolean().default(true),
  giantEvery: z.number().int().min(0).default(0),
  giantBytes: z.number().int().min(4096).default(1024 * 1024),
  autoStopAfterEvents: z.number().int().min(0).default(0),
  /** ADR-0083: jeder assistant-Block geht als zwei Live-Frames raus (zweiter final),
   * bevor das Block-Ereignis kommt — determinische Quelle fuer Hub-/E2E-Tests. */
  liveFrames: z.boolean().default(false),
  /** ADR-0083: verzögert das Block-Ereignis um N ms nach den Frames — damit ein
   * E2E-Test die wachsende Live-Blase tatsaechlich beobachten kann. */
  blockLeadMs: z.number().int().min(0).default(0),
  /** ADR-0083: denkt der Adapter auch live (thinking-Frames)? Aus, weil sonst alle
   * bestehenden Frame-Zaehlungen ihre Zahlen behalten. */
  liveThinkingFrames: z.boolean().default(false),
  /** BUG-0207: Anzahl Frames pro Block. >2 verteilt den Text ueber die Zeit wie ein
   * echtes LLM — Tests sehen damit die Phase, in der Frames laufen aber keine neuen
   * Ereignisse eintreffen. 2 erhaelt die bisherige Zwei-Frame-Form exakt. */
  liveChunks: z.number().int().min(2).max(300).default(2),
  /** BUG-0207: Abstand der Frames in ms (0 = alle sofort, wie bisher). */
  liveChunkDelayMs: z.number().int().min(0).max(2000).default(0),
  failStart: z.boolean().default(false),
  resumeOnRecover: z.boolean().default(true),
});
export type DummyConfig = z.infer<typeof DummyConfig>;

export function capabilities(cfg: DummyConfig): AdapterCapabilities {
  // ADR-0042 (EPIC-P25): one sample command so contract tests and E2E
  // can exercise the whole pipe — a test double, not a claim about a CLI.
  return { ...(cfg.hubResume ? { resume: { argv: ["dummy", "--resume", "{sessionId}"], ref: "native" as const, hub: true as const, auto: true as const } } : {}), reasoning: true, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: cfg.hubResume ? "native" : "none", commands: [{ name: "/compact", description: "Kontext komprimieren (Testdouble)", scope: "both" }], features: { followUp: true, interrupt: true, toolGate: "none", questions: false, modelChoice: "none", modelSwitch: false, ...(cfg.turnModel ? { turnModel: "restart" as const } : {}), permissionModes: [], skills: false, agents: false, images: false, files: false, contextFork: false, isolatedReview: true } };
}

export function describeAdapter(config?: Readonly<Record<string, unknown>>): AdapterDescriptor {
  const cfg = DummyConfig.parse(config ?? {});
  return {
    id: "dummy", version: "0.1.0",
    capabilities: () => capabilities(cfg),
    models: false, recover: true,
  };
}
