import { describe, expect, it, vi } from "vitest";
import { LOOP_ARG } from "@ancientvoid/contracts";
import type { FabricDispatchRequest } from "../../../src/features/fabric/application/dispatch.ts";
import { wireFabricDispatcher, wireFabricRunProbe } from "../../../src/composition/fabric-dispatch.ts";
import { fabricTarget } from "../../../src/features/fabric/domain/contract-text.ts";

/** EPIC-P96 T96.14 S5b/S6: der Dispatch-Hafen ist der Dark-Lauf; Betreiber-Kommando, nie ein Text aus dem Auftrag. */
const req = (over: Partial<FabricDispatchRequest> = {}) =>
  ({
    projectId: "project-0123456789abcdef0123",
    repo: "/srv/demo",
    targetRef: "main",
    task: { id: "task-a", objective: "Auth bauen" },
    claimKey: "task.dispatch:task-a:r1:f0",
    ...over,
  }) as unknown as FabricDispatchRequest;

function world(over: { enabled?: boolean; command?: string | undefined; allowed?: boolean; preflight?: { ok: false; code: string; reason: string } | { ok: true }; status?: string; refusal?: { code: string; reason: string } | null } = {}) {
  const create = vi.fn(async () => ({ id: "session-9", status: over.status ?? "running" }));
  const darkFactory = {
    settings: () => ({ ok: true as const, config: { enabled: over.enabled ?? true, agentCommand: "command" in over ? over.command : "claude -p {prompt}" } as never }),
    allowsProject: () => over.allowed ?? true,
    busy: () => false,
    preflight: () => (over.preflight ?? { ok: true }) as never,
    refusalFor: () => (over.refusal ?? null) as never,
  };
  return { dispatcher: wireFabricDispatcher({ darkFactory, sessions: { create } }), create };
}

describe("wireFabricDispatcher", () => {
  it("startet ralph-hub in dark auf dem FAB-Ziel, mit Betreiber-Kommando und Bestätigung", async () => {
    const { dispatcher, create } = world();
    expect(await dispatcher.start(req())).toEqual({ ok: true, sessionId: "session-9" });
    const [spec, actor] = create.mock.calls[0] as unknown as [{ adapter: string; args: Record<string, { mode: string; options: Record<string, string> }> }, string];
    expect(spec.adapter).toContain("ralph-hub");
    expect(spec.args[LOOP_ARG]).toMatchObject({ mode: "dark", options: { target: fabricTarget("project-0123456789abcdef0123", "task-a"), command: "claude -p {prompt}", defined: "true" } });
    expect(actor.startsWith("fabric:")).toBe(true);
    expect(JSON.stringify(spec.args)).not.toContain("contract");
  });

  it("verweigert ohne Not-Aus-Freigabe, ohne Allowlist und ohne Betreiber-Kommando — ohne Session", async () => {
    for (const [over, code, retry] of [
      [{ enabled: false }, "fabric_off", true],
      [{ allowed: false }, "project_not_allowed", false],
      [{ command: undefined }, "no_agent_command", false],
    ] as const) {
      const { dispatcher, create } = world(over);
      expect(await dispatcher.start(req()), code).toMatchObject({ ok: false, code, retry });
      expect(create).not.toHaveBeenCalled();
    }
  });

  it("Bremsen der Dark Factory: Tageslimit/Duplikat warten (retry), Zustandsfehler nicht", async () => {
    expect(await world({ preflight: { ok: false, code: "limit", reason: "Tageslimit" } }).dispatcher.start(req())).toMatchObject({ code: "dark_limit", retry: true });
    expect(await world({ preflight: { ok: false, code: "state", reason: "kaputt" } }).dispatcher.start(req())).toMatchObject({ code: "dark_state", retry: false });
  });

  it("Session im Fehlerzustand: Grund aus dem Dark-Ledger", async () => {
    const { dispatcher } = world({ status: "error", refusal: { code: "off", reason: "Not-Aus" } });
    expect(await dispatcher.start(req())).toMatchObject({ ok: false, code: "dark_off", retry: true });
  });
});

describe("wireFabricRunProbe", () => {
  const sessions = (record: object | undefined) => ({ get: () => record as never });
  it("Kosten und Tokens nur, wo die Session sie meldet — sonst null, nie 0", () => {
    const outcome = () => "open" as const;
    const known = wireFabricRunProbe({ darkFactory: { outcome }, sessions: sessions({ costUsd: 0.5, tokensEst: 1200, metrics: { cost: "native", tokens: "estimated" } }) });
    expect(known.usage("s")).toEqual({ costUsd: 0.5, tokensEst: 1200 });
    const unknown = wireFabricRunProbe({ darkFactory: { outcome }, sessions: sessions({ costUsd: 0, tokensEst: 0, metrics: { cost: "unknown", tokens: "unknown" } }) });
    expect(unknown.usage("s")).toEqual({ costUsd: null, tokensEst: null });
    expect(wireFabricRunProbe({ darkFactory: { outcome }, sessions: sessions(undefined) }).usage("s")).toEqual({ costUsd: null, tokensEst: null });
  });
});
