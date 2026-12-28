import { expect, it, vi } from "vitest";
import { chmodSync } from "node:fs";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { agent, context } from "./adapter.support.ts";

chmodSync(agent, 0o755);

it("50 ACP-Einträge laden weder Laufzeit noch Zugangsdateien beim Auflisten", async () => {
  const load = vi.fn();
  vi.doMock("../src/runtime.ts", load);
  try {
    const list = Array.from({ length: 50 }, () => createAdapter({ preset: "omp", envFiles: { TEST: "/does/not/exist" } }));
    for (const a of list) expect(a.capabilities().steer).toBe(true);
    expect(load).not.toHaveBeenCalled();
    await expect(list[0]!.models!()).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(1);
  } finally {
    vi.doUnmock("../src/runtime.ts");
  }
});

it.each(["qwen", "kimi", "vibe", "goose", "cline", "openhands", "crush", "openclaw", "dsh", "omp"])("%s startet und stoppt über den ACP-Testagenten", async (preset) => {
  const turns: string[] = [];
  const ctx = context({ turns });
  const a = createAdapter({ preset, command: [agent] });
  const handle = await a.start({ adapter: "acp", project: process.cwd(), prompt: "Hallo" }, ctx);
  try {
    await waitFor(() => turns.includes("idle"));
  } finally {
    await a.stop(handle, ctx);
  }
});
