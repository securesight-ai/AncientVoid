import { afterEach, describe, expect, it, vi } from "vitest";
import { SESSION_PLAN_REMINDER, type EmittedEvent } from "@ancientvoid/contracts";
import { PLAN_REMIND_AFTER } from "../../../src/features/sessions/application/plan-guard.ts";
import { create, journal, planSetup, shown, todowrite, until, type PlanHub } from "./session-plan.support.ts";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const werkzeuge = (n: number): EmittedEvent[] => Array.from({ length: n }, (_, i) => ({ type: "tool_use" as const, summary: "bash", payload: { id: `w${i}-${Math.random()}`, name: "bash", input: { command: "ls" } } }));
const antwort = (text: string): EmittedEvent => ({ type: "assistant", summary: text, payload: { text } });
const erinnerungen = async (hub: PlanHub, id: string) => (await journal(hub, id, SESSION_PLAN_REMINDER)).map((e) => e.payload.reason);
/** Der Adapter arbeitet: Zugbeginn melden, damit der Hub die Session als beschäftigt führt. */
async function arbeitet(t: Awaited<ReturnType<typeof planSetup>>, hub: PlanHub, id: string) {
  t.turn(id, "working");
  await vi.waitFor(async () => expect(hub.sessions.get(id)?.status).toBe("working"));
}
const status = (hub: PlanHub, id: string) => hub.sessions.get(id)?.status;

describe("Der Hub hält die To-do-Liste ehrlich (ADR-0181)", () => {
  it("steht die Liste still, erinnert er im laufenden Zug mit dem Stand; ignoriert der Agent das, wird der Abstand größer", async () => {
    const t = await planSetup(cleanups, { midTurn: true });
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, todowrite([["Lesen", "in_progress"], ["Bauen", "pending"]]));
    await until(hub, id, ["Lesen:in_progress", "Bauen:pending"]);
    t.emit(id, ...werkzeuge(PLAN_REMIND_AFTER - 1));
    await vi.waitFor(async () => expect((await journal(hub, id)).filter((e) => e.type === "tool_use")).toHaveLength(PLAN_REMIND_AFTER));
    expect(await erinnerungen(hub, id)).toEqual([]);
    t.emit(id, ...werkzeuge(1));
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["stale"]));
    expect(t.received.at(-1)).toContain(`steht seit ${PLAN_REMIND_AFTER} Werkzeugaufrufen still`);
    expect(t.received.at(-1)).toContain("1. [/] Lesen\n2. [ ] Bauen");
    t.emit(id, ...werkzeuge(PLAN_REMIND_AFTER));
    t.emit(id, ...werkzeuge(PLAN_REMIND_AFTER));
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["stale", "stale"]));
  });

  it("ohne Liste fragt er einmal nach; ohne Eingabe im laufenden Zug bleibt er still", async () => {
    const t = await planSetup(cleanups, { midTurn: true });
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, ...werkzeuge(PLAN_REMIND_AFTER));
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["missing"]));
    t.emit(id, ...werkzeuge(PLAN_REMIND_AFTER * 4));
    const still = await planSetup(cleanups);
    const other = still.boot();
    const quiet = await create(other, still.dir);
    await arbeitet(still, other, quiet);
    still.emit(quiet, ...werkzeuge(PLAN_REMIND_AFTER * 4));
    await vi.waitFor(async () => expect((await journal(other, quiet)).filter((e) => e.type === "tool_use")).toHaveLength(PLAN_REMIND_AFTER * 4));
    expect(await erinnerungen(other, quiet)).toEqual([]);
    expect(await erinnerungen(hub, id)).toEqual(["missing"]);
  });

  it("mit offenen Punkten endet der Zug erst nach der Prüfung; das OK ist keine Antwort", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "in_progress"]]), ...werkzeuge(2), antwort("Alles gebaut."));
    await until(hub, id, ["Lesen:completed", "Bauen:in_progress"]);
    t.turn(id, "idle");
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["turn_end"]));
    expect(status(hub, id)).toBe("working");
    expect(t.received.at(-1)).toContain("hat 1 offene Punkte");
    // Der Agent hakt ab und quittiert.
    t.turn(id, "working");
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "completed"]]), antwort("OK"));
    t.turn(id, "idle");
    await vi.waitFor(() => expect(status(hub, id)).toBe("idle"));
    expect(await shown(hub, id)).toEqual(["Lesen:completed", "Bauen:completed"]);
    expect((await journal(hub, id)).filter((e) => e.type === "assistant").map((e) => e.payload.text)).toEqual(["Alles gebaut."]);
    expect(await journal(hub, id, "session.plan_checked")).toHaveLength(1);
    expect(await erinnerungen(hub, id)).toEqual(["turn_end"]);
  });

  it("bewegt sich nichts, hält er den Zug nicht noch einmal an; eine echte Antwort nach der Prüfung bleibt stehen", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, todowrite([["Farbe wählen", "in_progress"], ["Malen", "pending"]]), ...werkzeuge(1));
    await until(hub, id, ["Farbe wählen:in_progress", "Malen:pending"]);
    t.turn(id, "idle");
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["turn_end"]));
    t.turn(id, "working");
    t.emit(id, antwort("Welche Farbe möchtest du?"));
    t.turn(id, "idle");
    await vi.waitFor(() => expect(status(hub, id)).toBe("idle"));
    expect((await journal(hub, id)).filter((e) => e.type === "assistant").map((e) => e.payload.text)).toEqual(["Welche Farbe möchtest du?"]);
  });

  it("verliert eine neu geschriebene Liste offene Punkte, nennt er sie einmal; Erledigtes darf verschwinden", async () => {
    const t = await planSetup(cleanups, { midTurn: true });
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, todowrite([["Lesen", "completed"], ["Bauen", "in_progress"], ["Testen", "pending"]]));
    await until(hub, id, ["Lesen:completed", "Bauen:in_progress", "Testen:pending"]);
    t.emit(id, todowrite([["Bauen", "completed"], ["Testen", "in_progress"]]));
    await until(hub, id, ["Bauen:completed", "Testen:in_progress"]);
    expect(await erinnerungen(hub, id)).toEqual([]);
    t.emit(id, todowrite([["Aufräumen", "completed"]]), ...werkzeuge(2));
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["lost"]));
    expect(t.received.at(-1)).toContain("verschwunden:\n- Testen\n");
  });

  it("eine Plauderei ohne Werkzeuge wird trotz alter offener Liste nicht aufgehalten", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, todowrite([["Alt", "pending"], ["Offen", "pending"]]), ...werkzeuge(1));
    await until(hub, id, ["Alt:pending", "Offen:pending"]);
    t.turn(id, "idle");
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["turn_end"]));
    t.turn(id, "idle");
    await vi.waitFor(() => expect(status(hub, id)).toBe("idle"));
    await hub.sessions.steer(id, { kind: "prompt", text: "Danke dir" });
    await arbeitet(t, hub, id);
    t.emit(id, antwort("Gern!"));
    t.turn(id, "idle");
    await vi.waitFor(() => expect(status(hub, id)).toBe("idle"));
    expect(await erinnerungen(hub, id)).toEqual(["turn_end"]);
  });
});

describe("Abhaken über den Meldeweg (ADR-0181)", () => {
  it("ein Schritt hakt ab und startet den nächsten; die Antwort zeigt die Liste mit Nummern", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await hub.sessions.reportPlan(id, { tasks: [{ title: "A", status: "in_progress" }, { title: "B", status: "pending" }, { title: "C", status: "pending" }] });
    await until(hub, id, ["A:in_progress", "B:pending", "C:pending"]);
    expect(await hub.sessions.reportPlan(id, { done: [1] })).toEqual({ ok: true, detail: "1. [x] A\n2. [/] B\n3. [ ] C" });
    await until(hub, id, ["A:completed", "B:in_progress", "C:pending"]);
    expect(await hub.sessions.reportPlan(id, { done: [2], start: 3 })).toMatchObject({ ok: true });
    await until(hub, id, ["A:completed", "B:completed", "C:in_progress"]);
    expect(hub.sessions.planProgress(id)).toEqual({ done: 2, total: 3, current: "C" });
  });

  it("lässt keinen offenen Punkt still verschwinden: Teilmeldung ergänzt, fehlende Punkte werden genannt, [-] streicht", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await hub.sessions.reportPlan(id, { tasks: [{ title: "Offen", status: "pending" }, { title: "Gruppe", status: "pending" }, { title: "Suche", status: "in_progress" }] });
    await until(hub, id, ["Offen:pending", "Gruppe:pending", "Suche:in_progress"]);
    // So geschehen am 29.12.2026: Der Agent meldete nur seinen letzten Punkt, der offene war weg.
    expect(await hub.sessions.reportPlan(id, { tasks: [{ title: "Suche", status: "completed" }] })).toEqual({ ok: true, detail: "1. [ ] Gruppe\n2. [x] Suche" });
    await until(hub, id, ["Gruppe:pending", "Suche:completed"]);
    expect(await hub.sessions.reportPlan(id, { tasks: [{ title: "Neues", status: "in_progress" }] })).toMatchObject({ ok: false, detail: expect.stringContaining("fehlen offene Punkte:\n[ ] Gruppe\n") });
    expect(await hub.sessions.reportPlan(id, { tasks: [] })).toMatchObject({ ok: false });
    expect(await shown(hub, id)).toEqual(["Gruppe:pending", "Suche:completed"]);
    expect(await hub.sessions.reportPlan(id, { tasks: [{ title: "Gruppe", status: "cancelled" }, { title: "Neues", status: "in_progress" }] })).toMatchObject({ ok: true });
    await until(hub, id, ["Gruppe:cancelled", "Neues:in_progress"]);
  });

  it("weist Platzhalter und falsche Nummern mit einem Satz ab und nennt mehrere laufende Punkte", async () => {
    const t = await planSetup(cleanups);
    const hub = t.boot();
    const id = await create(hub, t.dir);
    expect(await hub.sessions.reportPlan(id, { done: [1] })).toMatchObject({ ok: false, detail: expect.stringContaining("noch keine Liste") });
    expect(await hub.sessions.reportPlan(id, { tasks: [{ title: "<erster Punkt>", status: "in_progress" }] })).toMatchObject({ ok: false, detail: expect.stringContaining("Platzhalter") });
    expect(await hub.sessions.reportPlan(id, { tasks: [{ title: "A", status: "in_progress" }, { title: "B", status: "in_progress" }] })).toMatchObject({ ok: true, detail: expect.stringContaining("2 Punkte stehen auf „läuft“") });
    await until(hub, id, ["A:in_progress", "B:in_progress"]);
    expect(await hub.sessions.reportPlan(id, { done: [7] })).toMatchObject({ ok: false, detail: expect.stringContaining("Punkt 7 gibt es nicht") });
  });
});

describe("Ohne Plan kein Code (ADR-0201)", () => {
  const planGuide = "/hub/.claude/skills/plan-vor-code/SKILL.md";
  const edit = (path: string): EmittedEvent => ({ type: "tool_use", summary: "edit", payload: { id: `e${Math.random()}`, name: "edit", input: { path, edits: [] } } });
  const ruhig = async (hub: PlanHub, id: string, n: number) => vi.waitFor(async () => expect((await journal(hub, id)).filter((e) => e.type === "tool_use")).toHaveLength(n));

  it("erinnert beim ersten Code-Edit ohne Plan, einmal je Auftrag, und beim nächsten Auftrag wieder", async () => {
    const t = await planSetup(cleanups, { midTurn: true, planGuide });
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, ...werkzeuge(1), edit("/p/README.md"));
    await ruhig(hub, id, 2);
    expect(await erinnerungen(hub, id)).toEqual([]);
    t.emit(id, edit("/p/src/a.ts"), edit("/p/src/b.ts"));
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["no_plan"]));
    expect(t.received.at(-1)).toContain("steht noch kein Plan");
    expect(t.received.at(-1)).toContain(planGuide);
    expect(t.received.at(-1)).toContain("suche im Web");
    await hub.sessions.steer(id, { kind: "prompt", text: "Und jetzt das Nächste" });
    t.emit(id, edit("/p/src/c.ts"));
    await vi.waitFor(async () => expect(await erinnerungen(hub, id)).toEqual(["no_plan", "no_plan"]));
  });

  it("schweigt, wenn der Plan dasteht, auch in Alltagssprache, und ohne Anleitung", async () => {
    const t = await planSetup(cleanups, { midTurn: true, planGuide });
    const hub = t.boot();
    const id = await create(hub, t.dir);
    await arbeitet(t, hub, id);
    t.emit(id, antwort("**Plan**\n- **Ziel:** Die Frage wartet.\n- **Nachweis:** Eine Probe."), edit("/p/src/a.ts"));
    await ruhig(hub, id, 1);
    expect(await erinnerungen(hub, id)).toEqual([]);
    // Manche Anbieter liefern lange Zwischentexte nur gekürzt als Denk-Text (P0095). Der Plan in der Stand-Datei zählt deshalb auch.
    await hub.sessions.steer(id, { kind: "prompt", text: "Und weiter" });
    t.emit(id, { type: "tool_use", summary: "bash", payload: { id: "s", name: "Bash", input: { command: "cat >> /p/PROGRESS.md <<'E'\nPLAN\nZiel:      x\nNachweis:  y\nE" } } }, edit("/p/src/b.ts"));
    await ruhig(hub, id, 3);
    expect(await erinnerungen(hub, id)).toEqual([]);
    const ohne = await planSetup(cleanups, { midTurn: true });
    const other = ohne.boot();
    const quiet = await create(other, ohne.dir);
    await arbeitet(ohne, other, quiet);
    ohne.emit(quiet, edit("/p/src/a.ts"));
    await ruhig(other, quiet, 1);
    expect(await erinnerungen(other, quiet)).toEqual([]);
  });
});
