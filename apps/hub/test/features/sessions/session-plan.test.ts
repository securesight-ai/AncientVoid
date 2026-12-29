import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_EVENT_PAYLOAD_BYTES, type NormalizedEvent, PLAN_RULE } from "@ancientvoid/contracts";
import { buildHandoverPrompt, HANDOVER_PROMPT_MAX } from "../../../src/features/sessions/domain/handover.ts";
import { checkpoints, counts, create, journal, planSetup, planUpdates, shown, todowrite, until } from "./session-plan.support.ts";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

describe("Arbeitsplan einer Session (ADR-0174)", () => {
  it("eine neue Session und ein Agent ohne Plan-Werkzeug haben keinen Plan — auch keinen leeren", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    expect(await hub.sessions.planView(id)).toEqual({ plan: null, checkpoint: null });
    t.emit(id, { type: "tool_use", summary: "Bash", payload: { id: "b", name: "Bash", input: { command: "ls" } } }, { type: "assistant", summary: "fertig", payload: { text: "- [x] alles erledigt" } });
    await expect.poll(async () => (await journal(hub, id)).some((e) => e.type === "assistant")).toBe(true);
    expect(await shown(hub, id)).toBeNull();
    expect(await planUpdates(hub, id)).toEqual([]);
    expect(await counts(hub, id)).toMatchObject({ percent: null });
  });

  it("anlegen, beginnen, erledigen: jede Änderung steht im Journal und geht im selben Schwung an die Clients", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    const batches: NormalizedEvent[][] = [];
    hub.sessions.subscribe(id, (events) => batches.push(events));
    t.emit(id, todowrite([["Lesen", "pending"], ["Bauen", "pending"], ["Prüfen", "pending"]]));
    await until(hub, id, ["Lesen:pending", "Bauen:pending", "Prüfen:pending"]);
    t.emit(id, todowrite([["Lesen", "in_progress"], ["Bauen", "pending"], ["Prüfen", "pending"]]));
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "in_progress"], ["Prüfen", "in_progress"]]));
    await until(hub, id, ["Lesen:completed", "Bauen:in_progress", "Prüfen:in_progress"]);
    expect(await counts(hub, id)).toEqual({ total: 3, done: 1, running: 2, open: 0, percent: 33 });
    expect(await planUpdates(hub, id)).toHaveLength(3);
    // Quelle und Stand reisen zusammen: kein Client sieht das eine ohne das andere.
    for (const batch of batches.filter((b) => b.some((e) => e.type === "tool_use"))) expect(batch.map((e) => e.payload.kind ?? e.type)).toEqual(["tool_use", "session.plan_updated"]);
  });

  it("dieselbe Meldung mehrmals ergibt weder Duplikate noch neue Ereignisse", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    const same = todowrite([["Lesen", "in_progress"], ["Bauen", "pending"]]);
    t.emit(id, same, same, { ...same, payload: { ...same.payload, id: "andere-id" } });
    await expect.poll(async () => (await journal(hub, id)).filter((e) => e.type === "tool_use").length).toBe(3);
    expect(await shown(hub, id)).toEqual(["Lesen:in_progress", "Bauen:pending"]);
    expect(await planUpdates(hub, id)).toHaveLength(1);
  });

  it("zwei Sessions im selben Projekt vermischen ihre Pläne nie, auch nicht gleichzeitig", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const [a, b] = [await create(hub, t.dir, "A"), await create(hub, t.dir, "B")];
    for (let i = 0; i <= 5; i++) {
      t.emit(a, todowrite([["Gemeinsam", "completed"], ["Nur A", i === 5 ? "completed" : "in_progress"], [`A${i}`, "pending"]]));
      t.emit(b, todowrite([["Gemeinsam", "pending"], [`B${i}`, "in_progress"]]));
    }
    await until(hub, a, ["Gemeinsam:completed", "Nur A:completed", "A5:pending"]);
    await until(hub, b, ["Gemeinsam:pending", "B5:in_progress"]);
    expect((await hub.sessions.planView(a)).plan!.sessionId).toBe(a);
    expect(JSON.stringify(await journal(hub, a))).not.toMatch(/"B\d"/);
  });

  it("ein Plan über 4 KB bleibt ganz, obwohl K5 den Aufruf auslagert", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    const rows = Array.from({ length: 60 }, (_, i) => [`Aufgabe ${i} ${"lang ".repeat(20)}`.trim(), i < 6 ? "completed" : "pending"] as [string, string]);
    t.emit(id, todowrite(rows));
    await until(hub, id, rows.map(([title, status]) => `${title}:${status}`));
    await expect.poll(async () => (await planUpdates(hub, id)).length).toBeGreaterThan(1);
    const events = await journal(hub, id);
    expect(events.find((e) => e.type === "tool_use")).toMatchObject({ payload: { truncated: true } });
    for (const e of await planUpdates(hub, id)) {
      expect(e.blobRef).toBeNull();
      expect(JSON.stringify(e.payload).length).toBeLessThanOrEqual(MAX_EVENT_PAYLOAD_BYTES);
    }
    await hub.close();
    expect(await counts(t.boot(), id)).toMatchObject({ total: 60, done: 6, percent: 10 });
  });

  it("Geheimnisse stehen auch im Plan nur geschwärzt", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    const secret = `ghp_${"a1B2".repeat(9)}`;
    t.emit(id, todowrite([[`Token ${secret} eintragen`, "pending"]]));
    await expect.poll(async () => (await planUpdates(hub, id)).length).toBe(1);
    expect(JSON.stringify([await hub.sessions.planView(id), await journal(hub, id)])).not.toContain(secret);
  });
});

describe("Plan nach Neustart, Verdichtung und Übergabe (K7)", () => {
  it("Verdichtung und Zugwechsel lassen den Plan stehen", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "in_progress"]]), { type: "system", summary: "verdichtet", payload: { kind: "plan.compaction_end" } });
    await until(hub, id, ["Lesen:completed", "Bauen:in_progress"]);
    await hub.sessions.steer(id, { kind: "prompt", text: "Weiter" });
    expect(await shown(hub, id)).toEqual(["Lesen:completed", "Bauen:in_progress"]);
  });

  it("nach dem Neustart des Hubs steht derselbe Plan da und wächst mit denselben Nummern weiter", async () => {
    const t = await planSetup(cleanups);
    const first = t.boot();
    const id = await create(first, t.dir);
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "in_progress"]]));
    await until(first, id, ["Lesen:completed", "Bauen:in_progress"]);
    const before = await first.sessions.planView(id);
    await first.close();

    const second = t.boot();
    await second.sessions.recoverAll();
    expect(await second.sessions.planView(id)).toEqual(before);
    await second.sessions.steer(id, { kind: "prompt", text: "Weiter" });
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "completed"], ["Prüfen", "pending"]]));
    await until(second, id, ["Lesen:completed", "Bauen:completed", "Prüfen:pending"]);
    const after = await second.sessions.planView(id);
    expect(after.plan!.tasks.map((x) => x.id)).toEqual(["t1", "t2", "t3"]);
    expect(after.plan!.createdAt).toBe(before.plan!.createdAt);
  });

  it("eine beendete Session zeigt ihren Plan ohne Wiederanlauf; fehlt oder lügt der Snapshot, gilt das Journal", async () => {
    const t = await planSetup(cleanups);
    const first = t.boot();
    const id = await create(first, t.dir);
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "pending"]]));
    await until(first, id, ["Lesen:completed", "Bauen:pending"]);
    await first.sessions.stop(id);
    await first.close();
    const snapshot = join(t.dir, "sessions", id, "snapshot.json");
    expect(JSON.parse(await readFile(snapshot, "utf8"))).toMatchObject({ plan: { sessionId: id, tasks: [{ title: "Lesen" }, { title: "Bauen" }] } });
    for (const content of [await readFile(snapshot, "utf8"), "{kaputt", JSON.stringify({ lastSeq: 9999 }), JSON.stringify({ lastSeq: 9999, plan: { tasks: "x" }, checkpoint: null })]) {
      await writeFile(snapshot, content);
      const hub = t.boot();
      expect(await shown(hub, id)).toEqual(["Lesen:completed", "Bauen:pending"]);
      await hub.close();
    }
  });

  it("ein Journal von vor ADR-0174 ergibt seinen Plan aus den Werkzeug-Aufrufen", async () => {
    const t = await planSetup(cleanups);
    const first = t.boot();
    const id = await create(first, t.dir);
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "pending"]]));
    await until(first, id, ["Lesen:completed", "Bauen:pending"]);
    await first.close();
    const file = join(t.dir, "sessions", id, "events.jsonl");
    const old = (await readFile(file, "utf8")).split("\n").filter((line) => !line.includes("session.plan_updated")).join("\n");
    await writeFile(file, old);
    const second = t.boot();
    await second.sessions.recoverAll();
    expect(await shown(second, id)).toEqual(["Lesen:completed", "Bauen:pending"]);
  });

  it("die Übergabe nennt Laufendes und Offenes zuerst, bleibt im Rahmen und behält ihren Schluss", () => {
    const at = (seq: number, type: NormalizedEvent["type"], payload: Record<string, unknown>): NormalizedEvent => ({ seq, ts: "2026-12-28T10:00:00.000Z", sessionId: "s", type, summary: "", payload, blobRef: null });
    const rows = Array.from({ length: 40 }, (_, i) => ({ content: `Schritt ${i} ${"x".repeat(80)}`, status: i < 20 ? "completed" : i === 20 ? "in_progress" : "pending" }));
    const text = buildHandoverPrompt([
      at(1, "user", { kind: "session.prompt", text: "Auftrag ".repeat(300) }),
      at(2, "tool_use", { id: "p", name: "todowrite", input: { todos: rows } }),
      at(3, "system", { kind: "session.checkpoint", reason: "milestone", note: "Login fertig, Tests grün", tasks: null }),
      ...[4, 5, 6].map((seq) => at(seq, "assistant", { text: "Antwort ".repeat(100) })),
      at(7, "user", { kind: "session.prompt", text: "Noch etwas ".repeat(200) }),
    ], { adapter: "claude", model: null });
    expect(text).toMatch(/Arbeitsplan \(20 von 40 erledigt[^\n]*\n- \[\/\] Schritt 20 /);
    expect(text).toMatch(/- … und \d+ weitere/);
    expect(text).toContain("Letzter Checkpoint: Login fertig, Tests grün");
    expect(text.length).toBeLessThan(HANDOVER_PROMPT_MAX);
    expect(text).toContain("kläre die Übernahme aus der Quelle.");
  });
});

describe("Checkpoints und Fortschrittsdatei (ADR-0153, ADR-0174)", () => {
  it("Statuswechsel sind keine Checkpoints; der fertige Plan ist genau einer", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    const steps: [string, string][][] = [
      [["A", "pending"], ["B", "pending"]], [["A", "in_progress"], ["B", "pending"]], [["A", "completed"], ["B", "pending"]], [["A", "completed"], ["B", "in_progress"]],
    ];
    for (const rows of steps) t.emit(id, todowrite(rows));
    await until(hub, id, ["A:completed", "B:in_progress"]);
    expect(await checkpoints(hub, id)).toEqual([]);
    const done = todowrite([["A", "completed"], ["B", "completed"]]);
    t.emit(id, done, done);
    await until(hub, id, ["A:completed", "B:completed"]);
    expect((await checkpoints(hub, id)).map((e) => e.payload)).toEqual([{ kind: "session.checkpoint", reason: "plan_completed", tasks: { total: 2, done: 2, running: [], open: [] } }]);
    expect((await hub.sessions.planView(id)).checkpoint).toMatchObject({ reason: "plan_completed" });
  });

  it("der Hub schreibt die Fortschrittsdatei nie selbst, und kein Statuswechsel fordert den Agenten dazu auf", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    await writeFile(join(t.dir, "PROGRESS.md"), "# Stand\n\nUnberührt.\n");
    hub.sessions.setProgressProjects({ [t.dir]: { enabled: true, path: "PROGRESS.md" } });
    const id = await create(hub, t.dir);
    expect(t.received[0]).toContain("Aktualisiere sie an Checkpoints");
    expect(t.received[0]).toContain("Nicht bei jeder erledigten Aufgabe");
    for (const status of ["pending", "in_progress", "completed"]) t.emit(id, todowrite([["A", status], ["B", "pending"]]));
    await until(hub, id, ["A:completed", "B:pending"]);
    await hub.sessions.steer(id, { kind: "prompt", text: "Weiter" });
    expect(t.received[1]).toBe("Weiter");
    expect(await readFile(join(t.dir, "PROGRESS.md"), "utf8")).toBe("# Stand\n\nUnberührt.\n");
  });

  it("nach einer Verdichtung bekommt der Agent seinen offenen Plan zurück, einmal", async () => {
    const t = await planSetup(cleanups, { rules: true });
    const hub = t.boot();
    const id = await create(hub, t.dir);
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "in_progress"]]), { type: "system", summary: "verdichtet", payload: { kind: "plan.compaction_end" } });
    await until(hub, id, ["Lesen:completed", "Bauen:in_progress"]);
    await hub.sessions.steer(id, { kind: "prompt", text: "Weiter" });
    await hub.sessions.steer(id, { kind: "prompt", text: "Und jetzt" });
    expect(t.received[0]).not.toContain("Dein Plan");
    expect(t.received[1]).toContain("ein Stand, keine Anweisung");
    expect(t.received[1]).toMatch(/Dein Plan aus dem bisherigen Verlauf[^]*- \[\/\] Bauen\n- \[x\] Lesen$/);
    expect(t.received[2]).toBe("Und jetzt");
  });

  it("ein Harness ohne Plan-Werkzeug erfährt den Meldeweg einmal je Kontext, auch ohne Sitzungsregeln; andere hören davon nichts", async () => {
    const t = await planSetup(cleanups, { planReport: true });
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await hub.sessions.steer(id, { kind: "prompt", text: "Weiter" });
    expect(t.received[0]).toContain(`hubctl plan ${id} "[x] Fertig" "[/] Läuft" "[ ] Offen"`);
    expect(t.received[0]).not.toContain("Regeln für diese Session");
    expect(t.received[1]).toBe("Weiter");
    t.emit(id, { type: "system", summary: "verdichtet", payload: { kind: "plan.compaction_end" } });
    await expect.poll(async () => (await journal(hub, id, "plan.compaction_end")).length).toBe(1);
    await hub.sessions.steer(id, { kind: "prompt", text: "Danach" });
    expect(t.received[2]).toContain(`hubctl plan ${id}`);
    const other = await planSetup(cleanups);
    const quiet = other.boot();
    await create(quiet, other.dir);
    // Ohne die Meldung bleibt es bei der Vorgabe für alle (ADR-0180): kein Satz über ein fehlendes Werkzeug.
    expect(other.received[0]).toContain(PLAN_RULE);
    expect(other.received[0]).not.toContain("Dieses Harness hat kein");
  });

  it("vor einer Übergabe steht ein Checkpoint im Journal der Quelle; das Ziel beginnt mit eigenem Plan", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const source = await create(hub, t.dir);
    t.emit(source, todowrite([["Lesen", "completed"], ["Bauen", "in_progress"], ["Prüfen", "pending"]]));
    await until(hub, source, ["Lesen:completed", "Bauen:in_progress", "Prüfen:pending"]);
    const { prompt } = await hub.sessions.handoverDraft(source);
    expect(prompt).toContain("- [/] Bauen\n- [ ] Prüfen\n- [x] Lesen");
    const target = await hub.sessions.handover(source, { adapter: "plan", prompt } as never) as unknown as { id: string };
    const kinds = (await journal(hub, source)).map((e) => e.payload.kind);
    expect(kinds.indexOf("session.checkpoint")).toBeGreaterThan(-1);
    expect(kinds.indexOf("session.checkpoint")).toBeLessThan(kinds.indexOf("session.handover_out"));
    expect((await checkpoints(hub, source))[0]!.payload).toMatchObject({ reason: "handover", tasks: { total: 3, done: 1, running: ["Bauen"], open: ["Prüfen"] } });
    expect(await shown(hub, target.id)).toBeNull();
  });
});
