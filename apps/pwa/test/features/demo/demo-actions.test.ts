import { describe, expect, it } from "vitest";
import { CreateReviewNoteInput, FabricProjectView, ReviewNote, SessionRecord, Swarm } from "@ancientvoid/contracts";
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

describe("Demo-Aktionen (T109.4): neue Session, Nachricht, Notiz", () => {
  const noteBody = {
    basis: { baseRef: "main", scope: { kind: "uncommitted" } },
    anchor: { path: "src/demo.ts", side: "new", startLine: 1, endLine: 3, excerpt: "demo" },
    text: "Bitte hier nachschauen.",
  };

  it("legt eine vertragsgültige Session an, die in Liste und Detail erscheint, und meldet das Ereignis genau einmal", () => {
    const { call, events } = setup();
    const r = call("POST", "/api/sessions", { project: "/demo/data/demo-website", prompt: "Demo-Session anlegen" });
    expect(r?.status).toBe(201);
    const record = SessionRecord.parse(r?.body);
    expect(record).toMatchObject({ id: "demo-session-1", project: "/demo/data/demo-website", status: "working" });
    expect(SessionRecord.parse(call("GET", "/api/sessions/demo-session-1")?.body).id).toBe("demo-session-1");
    expect(events).toEqual(["session.created"]);
  });

  it("weist leeres Projekt, zu langen Prompt und kaputtes JSON ab, ohne Ereignis", () => {
    const { call, events } = setup();
    expect(call("POST", "/api/sessions", { project: "  " })?.status).toBe(400);
    expect(call("POST", "/api/sessions", { project: "/demo", prompt: "x".repeat(2001) })?.status).toBe(400);
    expect(createDemoState(recording, () => NOW).handle("POST", "/api/sessions", new URLSearchParams(), "{")?.status).toBe(400);
    expect(events).toEqual([]);
  });

  it("begrenzt neue Sessions auf fünf je Seitenaufruf mit 429 demo_limit", () => {
    const { call } = setup();
    for (let i = 0; i < 5; i++) expect(call("POST", "/api/sessions", { project: "/demo" })?.status).toBe(201);
    const over = call("POST", "/api/sessions", { project: "/demo" });
    expect(over?.status).toBe(429);
    expect(over?.body).toEqual({ error: "demo_limit" });
  });

  it("sendet eine Nachricht an eine bekannte Session und meldet message.sent genau einmal", () => {
    const { call, events } = setup();
    expect(call("POST", "/api/sessions/s-1/steer", { text: "Weiter so." })?.body).toEqual({ ok: true });
    expect(call("POST", "/api/sessions/s-1/steer", { text: "" })?.status).toBe(400);
    expect(call("POST", "/api/sessions/s-1/steer", { text: "x".repeat(2001) })?.status).toBe(400);
    expect(call("POST", "/api/sessions/unbekannt/steer", { text: "Hallo" })?.status).toBe(404);
    expect(events).toEqual(["message.sent"]);
  });

  it("legt eine vertragsgültige Notiz an und listet sie danach; ungültige Eingaben werden abgewiesen", () => {
    const { call, events } = setup();
    expect(CreateReviewNoteInput.safeParse(noteBody).success).toBe(true);
    const r = call("POST", "/api/sessions/s-1/reviews", noteBody);
    expect(r?.status).toBe(201);
    const note = (r?.body as { note: Record<string, unknown> }).note;
    expect(ReviewNote.parse(note).text).toBe("Bitte hier nachschauen.");
    expect(note.anchorState).toBe("valid");
    expect(note).toMatchObject({ sessionId: "s-1", text: "Bitte hier nachschauen.", status: "open", anchorState: "valid" });
    const list = call("GET", "/api/sessions/s-1/reviews")?.body as { items: unknown[] };
    expect(list.items).toHaveLength(1);
    expect(call("POST", "/api/sessions/s-1/reviews", { ...noteBody, text: "" })?.status).toBe(400);
    expect(call("POST", "/api/sessions/unbekannt/reviews", noteBody)?.status).toBe(404);
    expect(events).toEqual(["review.noted"]);
  });

  it("begrenzt Notizen auf fünf je Session mit 429 demo_limit", () => {
    const { call } = setup();
    for (let i = 0; i < 5; i++) expect(call("POST", "/api/sessions/s-2/reviews", noteBody)?.status).toBe(201);
    expect(call("POST", "/api/sessions/s-2/reviews", noteBody)?.status).toBe(429);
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
