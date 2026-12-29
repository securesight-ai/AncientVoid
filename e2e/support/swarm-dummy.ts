import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import type { Adapter } from "@ancientvoid/contracts";

// Der normale Dummy bestätigt Folgeprompts nur. P102 erwartet nach der
// automatischen Planreparatur eine zweite, eigenständige Antwort.
export function createAdapter(config?: Readonly<Record<string, unknown>>): Adapter {
  const base = createDummy(config);
  return {
    ...base,
    capabilities() {
      const caps = base.capabilities();
      return { ...caps, features: { ...caps.features, modelChoice: "start" } };
    },
    async steer(handle, input, ctx) {
      const ack = await base.steer(handle, input, ctx);
      if (ack.ok && input.kind === "prompt") {
        ctx.emit({ type: "assistant", summary: "Kein Plan verfügbar", payload: { text: "Kein Plan verfügbar" } });
        ctx.turn?.("idle");
      }
      return ack;
    },
  };
}
