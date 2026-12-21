import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FABRIC_SCHEMA_VERSION, FabricProjectIntent } from "@ancientvoid/contracts";
import { FabricService } from "../../../src/features/fabric/application/service.ts";
import type { FabricCreateGate } from "../../../src/features/fabric/application/ports.ts";
import { FabricTicker } from "../../../src/features/fabric/application/ticker.ts";
import { FabricControlFileStore } from "../../../src/features/fabric/infrastructure/control-store.ts";
import { FabricProjectStore } from "../../../src/features/fabric/infrastructure/store.ts";

/** EPIC-P96 T96.14 S3/S4: Root-Grant beim Anlegen, Wiederherstellung nach Neustart, Tick. */
const dirs: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const hash = { digest: (v: unknown) => `sha256:${createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex")}` as `sha256:${string}` };
const budget = { maxActiveAgents: 2, maxRepairAttempts: 3, maxReplans: 1, maxRuntimeMinutes: 60, completionReserveMinutes: 10 };
const intent = FabricProjectIntent.parse({
  schemaVersion: FABRIC_SCHEMA_VERSION,
  rootIntent: "Auth-App",
  requirements: ["REQ-AUTH-001"],
  target: { project: "/srv/demo", targetRef: "main" },
  budget,
  acceptanceProfile: "default-e2e",
});
const at = "2026-12-21T10:00:00.000Z";
function make(root: string, enabled: () => boolean = () => true) {
  const gate: FabricCreateGate = { enabled, policyRef: () => "fabric-v1", tickSeconds: () => 5, resolveTarget: async () => ({ ok: true, repo: "/srv/demo", baseSha: "a".repeat(40) }) };
  return new FabricService(new FabricProjectStore(root), { control: new FabricControlFileStore(root), hash, createGate: gate });
}
const root = () => {
  const d = mkdtempSync(join(tmpdir(), "fabric-rt-"));
  dirs.push(d);
  return d;
};

describe("S3: Root-Grant und Wiederherstellung", () => {
  it("Anlegen schreibt den Root-Grant ins Steuerjournal; nach dem Neustart ist er da und gebucht", async () => {
    const dir = root();
    const service = make(dir);
    const created = await service.create({ intent, idempotencyKey: "key-000001", at });
    if (!created.ok) throw new Error("create");
    const id = created.view.projectId;
    expect(service.runtimeOf(id)!.admission.rootGrant()).toMatchObject({ projectId: id, role: "root", revokedAt: null });

    const restarted = make(dir);
    const rt = restarted.runtimeOf(id)!;
    expect(rt.admission.rootGrant().id).toBe(service.runtimeOf(id)!.admission.rootGrant().id);
    expect(rt.admission.mayAct(rt.admission.rootGrant().id, true)).toEqual({ ok: true });
    expect(rt.admission.mayAct(rt.admission.rootGrant().id, false)).toMatchObject({ ok: false });
  });

  it("ein Projekt ohne Root-Grant (Altbestand) liefert null statt eines erfundenen Grants", () => {
    expect(make(root()).runtimeOf("project-unbekannt")).toBeNull();
  });
});

describe("S4: Tick", () => {
  it("reconciled ein neues Projekt: Task wird bereit, Outbox-Eintrag entsteht, zweiter Tick ist idempotent", async () => {
    const dir = root();
    const service = make(dir);
    const created = await service.create({ intent, idempotencyKey: "key-000001", at });
    if (!created.ok) throw new Error("create");
    const first = service.tick(created.view.projectId, at);
    expect(first).toMatchObject({ ok: true, persisted: true });
    const view = service.view(created.view.projectId)!;
    expect(view.readyTaskIds).toEqual(["task-main"]);
    expect(new FabricProjectStore(dir).load(created.view.projectId)!.tasks.map((t) => t.status)).toEqual(["ready"]);
    const outbox = new FabricProjectStore(dir).load(created.view.projectId)!.outbox;
    expect(outbox.filter((e) => e.kind === "task.dispatch")).toHaveLength(1);
    expect(service.tick(created.view.projectId, at)).toMatchObject({ ok: true, persisted: false });
    expect(new FabricProjectStore(dir).load(created.view.projectId)!.outbox).toHaveLength(outbox.length);
  });

  it("Not-Aus: kein Tick, nichts wird geschrieben; Stop pausiert den Tick", async () => {
    const dir = root();
    let on = true;
    const service = make(dir, () => on);
    const created = await service.create({ intent, idempotencyKey: "key-000001", at });
    if (!created.ok) throw new Error("create");
    on = false;
    expect(service.tickAll(at)).toEqual({ projects: 1, promoted: 0, errors: 0 });
    expect(new FabricProjectStore(dir).load(created.view.projectId)!.outbox).toEqual([]);
    on = true;
    service.stop(created.view.projectId, at);
    expect(service.tick(created.view.projectId, at)).toMatchObject({ ok: true, persisted: false });
    expect(new FabricProjectStore(dir).load(created.view.projectId)!.tasks.map((t) => t.status)).toEqual(["pending"]);
  });

  it("ein kaputtes Projekt hält die anderen nicht auf", async () => {
    const dir = root();
    const service = make(dir);
    const a = await service.create({ intent, idempotencyKey: "key-000001", at });
    const b = await service.create({ intent: FabricProjectIntent.parse({ ...intent, rootIntent: "Zweites" }), idempotencyKey: "key-000002", at });
    if (!a.ok || !b.ok) throw new Error("create");
    const store = (service as unknown as { store: FabricProjectStore }).store;
    const real = store.load.bind(store);
    vi.spyOn(store, "load").mockImplementation((id: string) => {
      if (id === a.view.projectId) throw new Error("kaputt");
      return real(id);
    });
    expect(service.tickAll(at)).toMatchObject({ projects: 2, errors: 1, promoted: 2 });
  });
});

describe("FabricTicker", () => {
  it("läuft sofort, dann im Takt, nie überlappend; stop hält an; ein Wurf beendet ihn nicht", async () => {
    vi.useFakeTimers();
    const run = vi.fn<(at: string) => Promise<{ projects: number; promoted: number; errors: number }>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({ projects: 0, promoted: 0, errors: 0 });
    const lines: string[] = [];
    const ticker = new FabricTicker({ run, seconds: () => 5, log: (l) => lines.push(l) });
    ticker.start();
    ticker.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(run).toHaveBeenCalledTimes(2);
    ticker.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(lines.join("\n")).toContain("gescheitert: boom");
  });
});
