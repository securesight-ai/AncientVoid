import { describe, expect, it } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AutomationDefinition } from "@ancientvoid/contracts";
import { defaultAutomationsIo } from "../../../src/features/automations/index.ts";
import { AutomationService, type AutomationLauncher } from "../../../src/features/automations/index.ts";

/** EPIC-P91 T91.4: Ereignis-Automationen — Claim je Ereignis, Ziel und Auftrag aus dem Ereignis. */
const definition: AutomationDefinition = {
  id: "aut-dark",
  label: "Bugs nachts",
  generation: 1,
  enabled: false,
  hostId: "host-a",
  schedule: { kind: "event", event: "bug_created", timezone: "UTC" },
  target: { kind: "loop", loop: "ralph-hub", mode: "dark", project: "/srv/repo", command: "agent {prompt}" },
  grant: { maxParallel: 1, missedGraceMs: 0 },
  precheckDeadlineMs: 60_000,
  createdAtUtc: "2026-01-05T10:00:00.000Z",
};
const event = { target: "BUG-0007", goal: "Bug BUG-0007 beheben." };

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "av-automations-dark-"));
  const launched: Array<{ target: unknown; text: string | null; kind: string }> = [];
  const launcher: AutomationLauncher = {
    async launch(def, text, _claimKey, kind) {
      launched.push({ target: def.target, text, kind });
      return { ok: true, sessionId: `sess-${launched.length}` };
    },
    async inspect() {
      return { state: "settled", outcome: "succeeded" };
    },
  };
  const open = () => new AutomationService({ io: defaultAutomationsIo(), root, hostId: "host-a", launcher, prechecker: { run: async () => null } });
  return { open, service: open(), launched };
}

describe("Ereignis-Automationen (EPIC-P91 T91.4)", () => {
  it("nur aktive stehen als Abonnement bereit und feuern", async () => {
    const { service, launched } = await harness();
    service.create(definition);
    expect(service.eventSubscriptions()).toEqual([]);
    expect(await service.fireEvent("aut-dark", event)).toBeNull();
    service.setEnabled("aut-dark", true, 1);
    expect(service.eventSubscriptions()).toEqual([{ id: "aut-dark", generation: 1, event: "bug_created", project: "/srv/repo" }]);
    expect(await service.fireEvent("aut-dark", event)).toMatchObject({ state: "dispatched", kind: "event", claimKey: "aut-dark:1:event:BUG-0007", sessionId: "sess-1" });
    expect(launched).toEqual([{ target: { ...definition.target, target: "BUG-0007" }, text: event.goal, kind: "event" }]);
    // Die gespeicherte Definition behält kein Ziel.
    expect(service.list()[0]!.definition.target).toEqual(definition.target);
    expect(service.list()[0]!.nextOccurrences).toEqual([]);
  });

  it("dasselbe Ereignis claimt nie zweimal, auch nicht nach einem Neustart", async () => {
    const { service, open, launched } = await harness();
    service.create(definition);
    service.setEnabled("aut-dark", true, 1);
    await service.fireEvent("aut-dark", event);
    expect(await service.fireEvent("aut-dark", event)).toBeNull();
    expect(await open().fireEvent("aut-dark", event)).toBeNull();
    await service.tick();
    expect(launched).toHaveLength(1);
  });

  it("„Jetzt ausführen“ gibt es ohne Termin nicht", async () => {
    const { service } = await harness();
    service.create(definition);
    expect(() => service.requestRunNow("aut-dark", 1)).toThrow(/kein eigenes Ziel/);
    await expect(service.runNow("aut-dark", 1)).rejects.toThrow(/kein eigenes Ziel/);
  });
});
