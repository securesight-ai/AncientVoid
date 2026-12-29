import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type SwarmPlan } from "@ancientvoid/contracts";
import { openGate, answerGate } from "../../../src/features/swarm/application/engine.ts";
import { SwarmStore, defaultSwarmIo } from "./swarm-app.ts";
import { SwarmCoordinator, parsePlan } from "./swarm-app.ts";
import { frame, taskPlan, mkRun, fakePort, startInput, setup } from "./swarm.support.ts";

describe("EPIC-P40 Orchestrierung — SwarmCoordinator", () => {
  it("T60.7: N unabhängige Tasks mit maxParallel ≥ N laufen gleichzeitig; der Rahmen bleibt serverseitig erzwingt (K8)", async () => {
    // Drei unabhängige Tasks, Rahmen maxParallel 3 — der Fake-Port hält alle
    // Sessions in „working", sodass die Überlappung sichtbar bleibt.
    const dir = mkdtempSync(join(tmpdir(), "av-p60-par-"));
    const store = new SwarmStore(dir, defaultSwarmIo());
    await store.init();
    const fake = fakePort();
    const orch = new SwarmCoordinator(store, fake.port, { pollMs: 3_600_000, io: defaultSwarmIo() });
    const plan: SwarmPlan = {
      tasks: [taskPlan("T1"), taskPlan("T2"), taskPlan("T3"), taskPlan("T4")],
    };
    const run = await orch.start({ ...startInput(plan), frame: frame({ maxParallel: 3 }) }, "tester");
    await orch.tick();
    const stored = store.get(run.id)!;
    // Drei Sessions wurden GLEICHZEITIG erzeugt (nicht nacheinander abgeschlossen):
    expect(fake.created).toHaveLength(3);
    expect(stored.tasks.filter((t) => t.status === "running")).toHaveLength(3);
    expect(stored.tasks.filter((t) => t.dispatches.some((d) => d.status === "active"))).toHaveLength(3);
    // T4 wartet — der Rahmen wird bei jedem Dispatch geprüft.
    expect(stored.tasks.find((t) => t.id === "T4")?.status).toBe("ready");
    // Ein Worker-Ende rückt T4 nach.
    fake.statuses.set(fake.created[0]!, "idle");
    fake.texts.set(fake.created[0]!, "Ergebnis T1");
    await orch.tick();
    await orch.tick();
    const after = store.get(run.id)!;
    expect(after.tasks.find((t) => t.id === "T4")?.status).toBe("running");
    expect(fake.created).toHaveLength(4);
  });

  it("T60.8: Koordinator-Plan mit unzulässigem Modell ⇒ genau eine Rückfrage mit Erneut-Planen (ADR-0077)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "av-p60-mod-"));
    const store = new SwarmStore(dir, defaultSwarmIo());
    await store.init();
    const fake = fakePort();
    const orch = new SwarmCoordinator(store, fake.port, { pollMs: 3_600_000, io: defaultSwarmIo() });
    const run = await orch.start({ ...startInput(null), frame: frame({ models: ["erlaubt-1"] }) }, "tester");
    expect(run.coordinatorSessionId).toBe(fake.created[0]);
    fake.statuses.set(run.coordinatorSessionId!, "idle");
    fake.texts.set(run.coordinatorSessionId!, "```team\n" + JSON.stringify({ tasks: [taskPlan("T1", { model: "verboten-9" })] }) + "\n```");
    await orch.tick();
    const stored = store.get(run.id)!;
    expect(stored.status).toBe("awaiting_gate");
    expect(stored.tasks).toHaveLength(0); // nie Tasks mit ungeprüftem Modell
    const gate = stored.gates[0]!;
    expect(gate.question).toContain("verboten-9");
    expect(gate.options.map((o) => o.action)).toEqual(["retry_plan", "cancel"]);
    expect(gate.options).toHaveLength(2); // eine Rückfrage, nicht pro Task eines
  });

  it("Start mit given plan: dispatcht Ready-Tasks, working→idle ⇒ Delivery, Run done", async () => {
    const { store, fake, orch, run } = await setup({ tasks: [taskPlan("T1")] });
    expect(run.tasks[0]?.status).toBe("running");
    expect(fake.created).toHaveLength(1);
    const sessionId = fake.created[0]!;
    fake.statuses.set(sessionId, "working");
    await orch.tick(); // Dispatch als working gesehen.
    fake.statuses.set(sessionId, "idle");
    fake.texts.set(sessionId, "Fertiges Ergebnis");
    await orch.tick(); // Erstes idle ⇒ Ergebnisübernahme.
    const stored = store.get(run.id)!;
    expect(stored.tasks[0]?.status).toBe("done");
    expect(stored.tasks[0]?.result?.text).toBe("Fertiges Ergebnis");
    expect(stored.deliveries).toHaveLength(1);
    expect(stored.status).toBe("done");
  });

  it("Koordinator-Pfad: Plan-Session liefert ```swarm {…}``` ⇒ Tasks entstehen (ADR-0123)", async () => {
    const { store, fake, orch, run } = await setup(null);
    expect(run.status).toBe("planning");
    expect(run.coordinatorSessionId).toBe(fake.created[0]);
    fake.statuses.set(run.coordinatorSessionId!, "idle");
    fake.texts.set(run.coordinatorSessionId!, "```swarm\n" + JSON.stringify({ tasks: [taskPlan("T1")] }) + "\n```");
    await orch.tick();
    const stored = store.get(run.id)!;
    expect(stored.status).toBe("running");
    expect(stored.tasks.map((t) => t.id)).toEqual(["T1"]);
    expect(stored.planSource).toBe("coordinator");
    // Alt-Fence ```team bleibt lesbar (ADR-0123 §3).
    const run2 = await orch.start(startInput(null), "tester");
    fake.statuses.set(run2.coordinatorSessionId!, "idle");
    fake.texts.set(run2.coordinatorSessionId!, "```team\n" + JSON.stringify({ tasks: [taskPlan("T2")] }) + "\n```");
    await orch.tick();
    expect(store.get(run2.id)?.tasks.map((t) => t.id)).toEqual(["T2"]);
  });

  it("AC-P102-17: genau eine Rückfrage, dann Gate mit der Rohantwort — auch bei wortgleicher Wiederholung", async () => {
    const { store, fake, orch, run } = await setup(null);
    fake.statuses.set(run.coordinatorSessionId!, "idle");
    fake.texts.set(run.coordinatorSessionId!, "Ich habe leider keinen Plan.");
    await orch.tick();
    await orch.tick(); // dieselbe Antwort: keine zweite Rückfrage, noch kein Gate
    expect(store.get(run.id)!.status).toBe("planning");
    expect(store.get(run.id)!.gates).toHaveLength(0);
    fake.texts.set(run.coordinatorSessionId!, "Ich habe leider keinen Plan.");
    await orch.tick();
    const stored = store.get(run.id)!;
    expect(stored.status).toBe("awaiting_gate");
    expect(stored.gates).toHaveLength(1);
    expect(stored.gates[0]?.reason).toBe("plan_unreadable");
    expect(stored.gates[0]?.question).toContain("Ich habe leider keinen Plan.");
    expect(stored.tasks).toHaveLength(0);
  });

  it("recover(): aktive Dispatches → unknown, Task/Run failed, kein neuer Dispatch beim tick", async () => {
    const { dir, run, fake } = await setup({ tasks: [taskPlan("T1")] });
    expect(run.tasks[0]?.dispatches).toHaveLength(1);
    // „Crash“: neuer Store+SwarmCoordinator ohne seen-Set auf gleichem dataDir.
    const store2 = new SwarmStore(dir, defaultSwarmIo());
    await store2.init();
    const orch2 = new SwarmCoordinator(store2, fake.port, { pollMs: 3_600_000, io: defaultSwarmIo() });
    await orch2.recover();
    const rec = store2.get(run.id)!;
    expect(rec.tasks[0]?.dispatches[0]?.status).toBe("unknown");
    expect(rec.tasks[0]?.status).toBe("unknown");
    expect(rec.status).toBe("failed");
    const before = fake.created.length;
    await orch2.tick();
    expect(fake.created.length).toBe(before); // kein blindes Retry
    expect(store2.get(run.id)?.tasks[0]?.dispatches).toHaveLength(1);
  });
});

describe("Swarm — Erneut planen, Neustart, Journal-Leerlauf", () => {
  const plan = (id: string) => "```swarm\n" + JSON.stringify({ tasks: [taskPlan(id)] }) + "\n```";

  it("answerGate retry_plan ohne Aufgaben → planning statt done", () => {
    const run = { ...mkRun({ tasks: [] }), tasks: [], status: "planning" as const };
    const g = openGate(run, { id: "G1", reason: "plan_unreadable", taskId: null, question: "Plan?", options: [{ label: "Erneut", action: "retry_plan" }] });
    expect(answerGate(run, g.id, "Erneut").ok).toBe(true);
    expect(run.status).toBe("planning");
  });

  /** Bis zum Gate: unlesbare Antwort, automatische Rückfrage, wieder unlesbar (AC-P102-17). */
  async function bisZumGate(env: Pick<Awaited<ReturnType<typeof setup>>, "fake" | "orch" | "run">) {
    const sid = env.run.coordinatorSessionId!;
    env.fake.statuses.set(sid, "idle");
    for (const antwort of ["Ich habe leider keinen Plan.", "kein Plan"]) {
      env.fake.texts.set(sid, antwort);
      await env.orch.tick();
    }
  }

  it("Erneut versuchen: fragt nach, wertet die alte Antwort nicht erneut und liest den neuen Plan", async () => {
    const { store, fake, orch, run } = await setup(null);
    const steered: string[] = [];
    fake.port.steer = async (id) => (steered.push(id), null);
    const sid = run.coordinatorSessionId!;
    await bisZumGate({ fake, orch, run });
    steered.length = 0;
    const gate = store.get(run.id)!.gates[0]!;
    const retry = gate.options.find((o) => o.action === "retry_plan")!;
    await orch.answer(run.id, gate.id, retry.label, "tester");
    expect(steered).toEqual([sid]);
    let stored = store.get(run.id)!;
    expect(stored.status).toBe("planning");
    expect(stored.gates).toHaveLength(1); // alte Antwort öffnet keine zweite Rückfrage
    fake.texts.set(sid, plan("T1"));
    await orch.tick();
    stored = store.get(run.id)!;
    expect(stored.status).toBe("running");
    expect(stored.tasks.map((t) => t.id)).toEqual(["T1"]);
  });

  it("Erneut versuchen: inzwischen lesbare Antwort gilt sofort, ohne Nachfrage", async () => {
    const { store, fake, orch, run } = await setup(null);
    const steered: string[] = [];
    fake.port.steer = async (id) => (steered.push(id), null);
    const sid = run.coordinatorSessionId!;
    await bisZumGate({ fake, orch, run });
    steered.length = 0;
    const gate = store.get(run.id)!.gates[0]!;
    fake.texts.set(sid, plan("T1")); // z. B. nach einem Hub-Fix korrekt lesbar
    await orch.answer(run.id, gate.id, gate.options.find((o) => o.action === "retry_plan")!.label, "tester");
    expect(steered).toEqual([]);
    expect(store.get(run.id)!.tasks.map((t) => t.id)).toEqual(["T1"]);
  });

  it("recover(): offene Rückfrage bleibt offen, Planung ohne Aufgaben bleibt Planung", async () => {
    const a = await setup(null);
    await bisZumGate(a);
    const b = await a.orch.start(startInput(null), "tester");
    // Altzustand aus dem Feld: running ohne Aufgaben, Rückfrage noch offen.
    await a.store.update(a.run.id, (r) => {
      r.status = "running";
    });
    const store2 = new SwarmStore(a.dir, defaultSwarmIo());
    await store2.init();
    await new SwarmCoordinator(store2, a.fake.port, { pollMs: 3_600_000, io: defaultSwarmIo() }).recover();
    expect(store2.get(a.run.id)?.status).toBe("awaiting_gate");
    expect(store2.get(b.id)?.status).toBe("planning");
  });

  it("Store: unveränderter Swarm schreibt keine Journalzeile", async () => {
    const { dir, store, orch, run } = await setup(null);
    const lines = () => readFileSync(join(dir, "swarm", "swarms.jsonl"), "utf8").trim().split("\n").length;
    const before = lines();
    await orch.tick();
    await orch.tick();
    await store.update(run.id, () => undefined);
    expect(lines()).toBe(before);
    await store.update(run.id, (r) => {
      r.title = "Neu";
    });
    expect(lines()).toBe(before + 1);
  });
});

describe("Swarm — Archivieren und Löschen (wie Sessions)", () => {
  it("Archivieren stoppt einen aktiven Swarm samt Koordinator und überlebt den Neustart; Zurückholen setzt nur das Kennzeichen", async () => {
    const { dir, fake, orch, run } = await setup(null);
    const stopped: string[] = [];
    fake.port.stop = async (id) => (stopped.push(id), null);
    const archived = await orch.archive(run.id, true, "tester");
    expect(archived).toMatchObject({ archived: true, status: "cancelled" });
    expect(stopped).toEqual([run.coordinatorSessionId]);

    const store2 = new SwarmStore(dir, defaultSwarmIo());
    await store2.init();
    expect(store2.get(run.id)).toMatchObject({ archived: true, status: "cancelled" });

    const back = await orch.archive(run.id, false, "tester");
    expect(back).toMatchObject({ archived: false, status: "cancelled" });
    expect(await orch.archive("gibt-es-nicht", true, "tester")).toBeNull();
  });

  it("Löschen: laufend abgelehnt, nach Stopp endgültig weg — auch nach dem Neustart", async () => {
    const { dir, store, orch, run } = await setup(null);
    expect(await orch.remove(run.id)).toEqual({ ok: false, detail: expect.stringContaining("erst stoppen") });
    expect(store.get(run.id)).toBeDefined();

    await orch.cancel(run.id, "Test", "tester");
    expect(await orch.remove(run.id)).toEqual({ ok: true });
    expect(store.get(run.id)).toBeUndefined();
    expect(await orch.remove(run.id)).toBeNull();

    const store2 = new SwarmStore(dir, defaultSwarmIo());
    await store2.init();
    expect(store2.get(run.id)).toBeUndefined();
    const journal = readFileSync(join(dir, "swarm", "swarms.jsonl"), "utf8");
    expect(journal).toContain(`"op":"delete","id":"${run.id}"`);
  });

  it("Löschen eines archivierten Swarms; ein Nachbar bleibt unberührt", async () => {
    const { store, orch, run } = await setup(null);
    const other = await orch.start(startInput(null), "tester");
    await orch.archive(run.id, true, "tester");
    expect(await orch.remove(run.id)).toEqual({ ok: true });
    expect(store.list().map((s) => s.id)).toEqual([other.id]);
  });
});

describe("EPIC-P40 Orchestrierung — parsePlan", () => {
  const plan = { tasks: [taskPlan("T1")] };

  it("Fence-Block — neu ```swarm, Alt ```team und ```orchestration bleiben lesbar (ADR-0123 §3)", () => {
    expect(parsePlan("Vorher\n```swarm\n" + JSON.stringify(plan) + "\n```\nNachher")).toEqual(plan);
    expect(parsePlan("Vorher\n```team\n" + JSON.stringify(plan) + "\n```\nNachher")).toEqual(plan);
    expect(parsePlan("Vorher\n```orchestration\n" + JSON.stringify(plan) + "\n```\nNachher")).toEqual(plan);
  });

  it("nacktes JSON", () => {
    expect(parsePlan(JSON.stringify(plan))).toEqual(plan);
  });

  it("Unsinn → null", () => {
    expect(parsePlan("kein Plan")).toBeNull();
    expect(parsePlan("```team\n{nicht json}\n```")).toBeNull();
  });
});

describe("Swarm — Plan tolerant lesen (EPIC-P102 T102.6)", () => {
  const task = JSON.stringify(taskPlan("T1", { prompt: "Lies http://x/y, /* kein Kommentar */ ,]" }));

  it("repariert Kommentare und überzählige Kommas, ohne Zeichenketten anzufassen", () => {
    const plan = parsePlan("```swarm\n{\n// Plan\n\"tasks\": [" + task + ", /* Ende */ ],\n}\n```");
    expect(plan?.tasks[0]?.prompt).toBe("Lies http://x/y, /* kein Kommentar */ ,]");
  });

  it("schließt abgeschnittenes JSON nicht", () => {
    expect(parsePlan('```swarm\n{"tasks": [' + task + ', {"id": "T2", "tit')).toBeNull();
  });
});

it("Nur der vorgegebene Plan darf einen Skill binden", async () => {
  const task = { ...taskPlan("T1"), skill: "neon", phase: "review" as const };
  const { run } = await setup({ tasks: [task] });
  expect(run.tasks[0]).toMatchObject({ skill: "neon", phase: "review" });
  expect(parsePlan(JSON.stringify({ tasks: [task] }))).toBeNull();
});
