import { describe, expect, it } from "vitest";
import { FabricProjectView, Swarm } from "@ancientvoid/contracts";
import type { Recording } from "../../../src/features/demo/domain/recording.ts";
import { createDemoState } from "../../../src/features/demo/domain/state.ts";
import type { DemoEvent } from "../../../src/features/demo/domain/tour.ts";

/** EPIC-P109 T109.4: schreibende Demo-Aktionen für die Touren M02 (Swarm-Gate) und M03 (Fabric-Nachweis). */
const NOW = Date.parse("2026-12-07T12:00:00.000Z");
const recording: Recording = {
  version: 1,
  recordedAt: new Date(NOW).toISOString(),
  source: "test",
  responses: [{ method: "GET", path: "/api/sessions", query: "", status: 200, type: "application/json", body: JSON.stringify([{ id: "s-1" }, { id: "s-2" }, { id: "s-3" }]), base64: false }],
  sockets: {},
};
const setup = () => {
  const events: DemoEvent[] = [];
  const state = createDemoState(recording, () => NOW, (e) => events.push(e));
  const call = (method: string, path: string, body?: unknown) => state.handle(method, path, new URLSearchParams(), body === undefined ? undefined : JSON.stringify(body));
  return { events, call };
};

describe("Demo-Swarm (M02): Plan als DAG mit Gate", () => {
  it("liefert einen vertragsgültigen Swarm mit Abhängigkeiten und offenem Gate, verlinkt auf Seed-Sessions", () => {
    const { call } = setup();
    const list = Swarm.array().parse(call("GET", "/api/swarms")?.body);
    expect(list).toHaveLength(1);
    const s = list[0]!;
    expect(s.status).toBe("awaiting_gate");
    expect(s.tasks.map((t) => [t.id, t.dependsOn])).toEqual([["L", []], ["U", ["L"]], ["T", ["L"]]]);
    expect(s.gates.filter((g) => !g.answeredAt)).toHaveLength(1);
    expect(s.tasks[0]!.dispatches[0]!.sessionId).toBe("s-1");
    expect(Swarm.parse(call("GET", `/api/swarms/${s.id}`)?.body).id).toBe(s.id);
  });

  it("Gate beantworten: Zustand läuft weiter, neuer Versuch sichtbar, Ereignis genau einmal", () => {
    const { call, events } = setup();
    const s = Swarm.array().parse(call("GET", "/api/swarms")?.body)[0]!;
    const gate = s.gates[0]!;
    const r = call("POST", `/api/swarms/${s.id}/answer`, { gateId: gate.id, label: "Retry with the fix" });
    expect(r?.status).toBe(200);
    const after = Swarm.parse(r?.body);
    expect(after.status).toBe("running");
    expect(after.gates[0]!.answer).toBe("Retry with the fix");
    const t = after.tasks.find((x) => x.id === "T")!;
    expect(t.dispatches.map((d) => [d.generation, d.status])).toEqual([[1, "stale"], [2, "active"]]);
    expect(call("POST", `/api/swarms/${s.id}/answer`, { gateId: gate.id, label: "Retry with the fix" })?.status).toBe(409);
    expect(events).toEqual(["swarm.gate.answered"]);
  });

  it("weist unbekannte Gates, Optionen, Swarms und kaputtes JSON ab", () => {
    const { call, events } = setup();
    const id = "demo-swarm-telemetry";
    expect(call("POST", `/api/swarms/${id}/answer`, { gateId: "x", label: "Retry with the fix" })?.status).toBe(404);
    expect(call("POST", `/api/swarms/${id}/answer`, { gateId: "demo-gate-1", label: "rm -rf" })?.status).toBe(400);
    expect(call("GET", "/api/swarms/nope")?.status).toBe(404);
    expect(createDemoState(recording, () => NOW).handle("POST", `/api/swarms/${id}/answer`, new URLSearchParams(), "{")?.status).toBe(400);
    expect(events).toEqual([]);
  });

  it("Stoppen beendet den Swarm ohne Tour-Ereignis", () => {
    const { call, events } = setup();
    const r = Swarm.parse(call("POST", "/api/swarms/demo-swarm-telemetry/cancel", { reason: "x" })?.body);
    expect(r.status).toBe("cancelled");
    expect(call("POST", "/api/swarms/demo-swarm-telemetry/cancel", {})?.status).toBe(409);
    expect(events).toEqual([]);
  });
});

describe("Demo-Fabric (M03): kein Abschluss ohne Nachweis", () => {
  it("liefert ein vertragsgültiges Projekt mit fehlgeschlagenem Nachweis als Blocker", () => {
    const { call } = setup();
    const list = call("GET", "/api/fabric/projects")?.body as { projects: { projectId: string; blockerCount: number }[] };
    expect(list.projects).toEqual([expect.objectContaining({ projectId: "telemetry-repair", blockerCount: 2 })]);
    const v = FabricProjectView.parse(call("GET", "/api/fabric/projects/telemetry-repair")?.body);
    expect(v.evidence.counts).toMatchObject({ total: 6, pass: 5, fail: 1 });
    expect(v.blockers.map((b) => b.code)).toEqual(["evidence", "paused"]);
    expect(v.completion.status).toBe("blocked");
  });

  it("Fortsetzen hebt nur die Pause auf — der Nachweis-Blocker bleibt; Stop pausiert wieder", () => {
    const { call, events } = setup();
    const v = FabricProjectView.parse(call("POST", "/api/fabric/projects/telemetry-repair/resume")?.body);
    expect(v.paused).toBe(false);
    expect(v.blockers.map((b) => b.code)).toEqual(["evidence"]);
    expect(v.completion.status).toBe("blocked");
    expect(call("POST", "/api/fabric/projects/telemetry-repair/resume")?.status).toBe(409);
    const p = FabricProjectView.parse(call("POST", "/api/fabric/projects/telemetry-repair/stop")?.body);
    expect(p.paused).toBe(true);
    expect(events).toEqual(["fabric.resumed", "fabric.stopped"]);
  });

  it("unbekanntes Projekt 404, nach Abbruch keine Steuerung mehr", () => {
    const { call } = setup();
    expect(call("GET", "/api/fabric/projects/other")?.status).toBe(404);
    expect(call("POST", "/api/fabric/projects/telemetry-repair/cancel")?.status).toBe(200);
    expect(call("POST", "/api/fabric/projects/telemetry-repair/resume")?.status).toBe(409);
  });
});
