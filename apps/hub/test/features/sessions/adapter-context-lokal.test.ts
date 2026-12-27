import { describe, expect, it, vi } from "vitest";
import { createDefaultAdapterContext, type AdapterContextFactoryDeps } from "../../../src/features/sessions/application/adapter-context.ts";

const spawnedEnv = async (model: string | null): Promise<unknown> => {
  const spawn = vi.fn(async (_spec: { env?: unknown }) => ({ onExit: () => undefined, kill: async () => undefined }));
  const context = createDefaultAdapterContext({
    session: { abort: new AbortController(), record: { id: "s1", model }, workdir: "/tmp" },
    runner: { spawn },
    shuttingDown: () => false,
    trackTurn: async () => undefined,
  } as unknown as AdapterContextFactoryDeps);
  await context.spawnWorker(["agent"]);
  return spawn.mock.calls[0]![0].env;
};

describe("Schlüssel für lokale Modelle sichtbar", () => {
  it("setzt den Schalter nur bei Modellen auf eigener Hardware", async () => {
    expect(await spawnedEnv("av-evo/qwen")).toEqual({ AV_GEHEIMNISSE: "sichtbar" });
    expect(await spawnedEnv("claude-sonnet")).toBeUndefined();
    expect(await spawnedEnv(null)).toBeUndefined();
  });
});
