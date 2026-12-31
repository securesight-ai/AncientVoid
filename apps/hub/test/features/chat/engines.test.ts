import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { policyFor } from "@ancientvoid/contracts";
import { operationOf } from "../../../src/composition/policy-operations.ts";
import { chatConfig } from "../../../src/features/chat/infrastructure/config.ts";
import { registerChatEngineRoutes } from "../../../src/features/chat/index.ts";
import { createChatEngines, type EngineHostPort } from "../../../src/features/chat/application/engines.ts";
import { parseUnits, type UnitState } from "../../../src/features/chat/domain/engines.ts";

const LIST = [
  { id: "qwen38", label: "Qwen 3.8", unit: "llm-qwen38.service", start: ["llm-switch", "qwen38"], models: { pi: "strata/qwen3.8" } },
  { id: "q4", label: "Qwen 4", unit: "llm-q4.service", start: ["llm-switch", "q4"], models: { pi: "paiton/q4" } },
];

function setup(over: { start?: EngineHostPort["start"]; config?: null } = {}) {
  const units = new Map<string, UnitState>([["llm-qwen38.service", { state: "running", usualMs: 51_000 }], ["llm-q4.service", { state: "off", usualMs: null }]]);
  const host = { units: vi.fn(async () => new Map(units)), start: vi.fn(over.start ?? (async () => undefined)) };
  let t = 1_000_000;
  const engines = createChatEngines({ config: over.config === null ? null : { adapters: ["freehand", "pi"], list: LIST }, host, log: () => undefined, now: () => t, watchMs: 5 });
  return { engines, host, units, pass: (ms: number) => { t += ms; } };
}
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); expect(check()).toBe(true); };

describe("systemctl show (echte Ausgabe, 31.12.2026)", () => {
  it("läuft, startet, stoppt, wartet auf seinen Auftrag, aus", () => {
    const block = (id: string, rest: string) => `Id=${id}\n${rest}`;
    const units = parseUnits([
      block("a.service", "ActiveState=active\nInactiveExitTimestampMonotonic=1000000\nActiveEnterTimestampMonotonic=142000000"),
      block("b.service", "ActiveState=activating\nInactiveExitTimestampMonotonic=200000000\nActiveEnterTimestampMonotonic=9000000"),
      block("c.service", "ActiveState=deactivating"),
      block("d.service", "Job=4711\nActiveState=inactive"),
      block("e.service", "ActiveState=inactive\nInactiveExitTimestampMonotonic=0\nActiveEnterTimestampMonotonic=0"),
      block("f.service", "ActiveState=failed"),
    ].join("\n\n"));
    expect([...units].map(([id, u]) => [id[0], u.state])).toEqual([["a", "running"], ["b", "starting"], ["c", "starting"], ["d", "starting"], ["e", "off"], ["f", "off"]]);
    expect(units.get("a.service")?.usualMs).toBe(141_000);
    expect(units.get("b.service")?.usualMs).toBeNull();
    expect(units.get("e.service")?.usualMs).toBeNull();
  });
});

describe("Modellwechsel im Chat (ADR-0199)", () => {
  it("ohne Eintrag in der Config gibt es nichts zu wählen, nichts wartet, kein Prozess startet", async () => {
    const { engines, host } = setup({ config: null });
    expect(await engines.view()).toEqual({ adapters: [], engines: [] });
    expect(await engines.starting("freehand")).toBe(false);
    expect(host.units).not.toHaveBeenCalled();
  });

  it("der Start läuft über den festen Befehl der Kennung; danach hält der Hub Fragen, bis die Engine steht", async () => {
    const { engines, host, units } = setup();
    const settled = vi.fn();
    expect(await engines.starting("freehand")).toBe(false);
    await engines.settled(); // nichts startet: niemand wartet
    expect(await engines.start("q4", "handy")).toEqual({ ok: true });
    expect(host.start).toHaveBeenCalledWith(["llm-switch", "q4"]);
    // Noch bevor systemd etwas zeigt, gilt der Wechsel als begonnen.
    expect(await engines.starting("freehand")).toBe(true);
    expect(await engines.starting("claude")).toBe(false);
    void engines.settled().then(settled);
    units.set("llm-qwen38.service", { state: "off", usualMs: 51_000 });
    units.set("llm-q4.service", { state: "starting", usualMs: null });
    await new Promise((r) => setTimeout(r, 30));
    expect(settled).not.toHaveBeenCalled();
    units.set("llm-q4.service", { state: "running", usualMs: 141_000 });
    await until(() => settled.mock.calls.length === 1);
    expect(await engines.starting("freehand")).toBe(false);
    expect((await engines.view()).engines.map((e) => [e.id, e.state, e.usualMs])).toEqual([["qwen38", "off", 51_000], ["q4", "running", 141_000]]);
  });

  it("ein Wechsel von anderswo (Befehl, Assistent) hält Fragen genauso und gibt sie wieder frei", async () => {
    const { engines, units } = setup();
    const settled = vi.fn();
    units.set("llm-q4.service", { state: "starting", usualMs: null });
    expect(await engines.starting("pi")).toBe(true);
    void engines.settled().then(settled);
    units.set("llm-q4.service", { state: "off", usualMs: null });
    await until(() => settled.mock.calls.length === 1);
  });

  it("unbekannt, schon unterwegs, schon da oder abgelehnt: jede Antwort nennt den Grund, nichts hängt", async () => {
    const { engines, host, units, pass } = setup();
    expect(await engines.start("rm -rf", "handy")).toMatchObject({ ok: false, status: 404 });
    expect(await engines.start("qwen38", "handy")).toEqual({ ok: true });
    expect(host.start).not.toHaveBeenCalled();
    units.set("llm-q4.service", { state: "starting", usualMs: null });
    pass(10_000);
    expect(await engines.start("qwen38", "handy")).toMatchObject({ ok: false, status: 409 });
    const broken = setup({ start: async () => { throw new Error("Unit fehlt"); } });
    expect(await broken.engines.start("q4", "handy")).toMatchObject({ ok: false, status: 502, detail: expect.stringContaining("Unit fehlt") });
    expect(await broken.engines.starting("freehand")).toBe(false);
  });

  it("nimmt der Dienst den Auftrag nie an, endet das Warten nach kurzer Frist", async () => {
    const { engines, pass } = setup();
    const settled = vi.fn();
    await engines.start("q4", "handy");
    expect(await engines.starting("pi")).toBe(true);
    void engines.settled().then(settled);
    pass(9_000);
    await until(() => settled.mock.calls.length === 1);
    expect(await engines.starting("pi")).toBe(false);
  });

  it("ein Blick gilt drei Sekunden, gleichzeitige Fragen teilen sich einen; ohne systemd wartet niemand", async () => {
    const { engines, host, pass } = setup();
    await Promise.all([engines.view(), engines.starting("pi"), engines.starting("freehand")]);
    expect(host.units).toHaveBeenCalledTimes(1);
    pass(3_001);
    host.units.mockRejectedValueOnce(new Error("kein systemd"));
    expect(await engines.starting("pi")).toBe(false);
    expect(host.units).toHaveBeenCalledTimes(2);
  });
});

describe("Route und Config (ADR-0199)", () => {
  it("jeder liest den Zustand, starten darf nur der Mensch", () => {
    expect(operationOf("GET", "/api/chat/engines", undefined)).toBe("read");
    expect(operationOf("POST", "/api/chat/engines/q4/start", undefined)).toBe("engine.start");
    expect(policyFor("engine.start", "pixel-9")).toBe("allow");
    for (const label of ["agent:pi", "fleet:home", "bridge:s1", "companion:pc", "display:nyx", "reporter:s1"]) expect(policyFor("engine.start", label), label).toBe("deny");
  });

  it("202 beim Start; eine Ablehnung nennt ihren Grund", async () => {
    const { engines, host } = setup();
    const app = Fastify();
    registerChatEngineRoutes(app, { engines, callerLabel: () => "handy" });
    expect((await app.inject({ method: "GET", url: "/api/chat/engines" })).json()).toMatchObject({ adapters: ["freehand", "pi"], engines: [{ id: "qwen38", state: "running" }, { id: "q4", state: "off" }] });
    expect((await app.inject({ method: "POST", url: "/api/chat/engines/q4/start" })).statusCode).toBe(202);
    const twice = await app.inject({ method: "POST", url: "/api/chat/engines/qwen38/start" });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error).toContain("startet gerade");
    expect((await app.inject({ method: "POST", url: "/api/chat/engines/nix/start" })).statusCode).toBe(404);
    expect(host.start).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it("die Config nimmt nur ganze Einträge: Dienst, Befehl als Liste, jede Kennung einmal", () => {
    const parse = (engines: unknown) => chatConfig.chat.safeParse({ enabled: true, engines }).success;
    expect(parse({ adapters: ["pi"], list: LIST })).toBe(true);
    expect(parse(null)).toBe(true);
    expect(parse({ adapters: ["pi"], list: [LIST[0], LIST[0]] })).toBe(false);
    expect(parse({ adapters: ["pi"], list: [{ ...LIST[0], unit: "--help" }] })).toBe(false);
    expect(parse({ adapters: ["pi"], list: [{ ...LIST[0], start: [] }] })).toBe(false);
    expect(parse({ adapters: ["pi"], list: [{ ...LIST[0], start: "llm-switch q4" }] })).toBe(false);
  });
});
