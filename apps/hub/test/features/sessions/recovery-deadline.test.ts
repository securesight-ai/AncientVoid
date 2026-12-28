import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type HubLogger } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { RECOVERING_DETAIL } from "../../../src/features/sessions/application/session-lifecycle-shared.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createSessionManager } from "../../support/session-manager.ts";

/** Merkt, welche Worker der Start als zugehörig behält. */
class ZaehlRunner extends ProcessRunner {
  behalten: string[] = [];
  override async reapOrphans(keep?: readonly string[]): Promise<string[]> {
    this.behalten = [...(keep ?? [])];
    return [];
  }
}

type Zeile = { level: string; msg: string; fields?: Record<string, unknown> };

/** Ein Adapter, dessen recover() für eine Session nicht antwortet, bis `freigeben()` sie freigibt. */
function adapterMitHänger(hängtAn: string | null): { adapters: AdapterRegistry; freigeben: () => void } {
  const wartend: (() => void)[] = [];
  const adapter: Adapter = {
    id: "slowrec",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
    async start(_s, ctx) {
      return { sessionId: ctx.sessionId };
    },
    async recover(sessionId) {
      if (sessionId === hängtAn) await new Promise<void>((r) => wartend.push(r));
      return { sessionId };
    },
    async steer() {
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
  const adapters = new AdapterRegistry();
  adapters.register("slowrec", () => adapter);
  return { adapters, freigeben: () => void wartend.splice(0).forEach((r) => r()) };
}

function protokoll(): { logger: HubLogger; zeilen: Zeile[] } {
  const zeilen: Zeile[] = [];
  const schreibe = (level: string) => (msg: string, fields?: Record<string, unknown>) => void zeilen.push({ level, msg, ...(fields ? { fields } : {}) });
  const logger: HubLogger = { debug: schreibe("debug"), info: schreibe("info"), warn: schreibe("warn"), error: schreibe("error"), child: () => logger };
  return { logger, zeilen };
}

/** Wartet, bis der im Hintergrund nachgereichte Schritt gelaufen ist — er gibt kein Versprechen zurück. */
async function bis(erdigt: () => boolean): Promise<void> {
  const frist = Date.now() + 3000;
  while (!erdigt()) {
    if (Date.now() > frist) throw new Error("nachgereichte Wiederherstellung blieb aus");
    await new Promise((r) => setTimeout(r, 10));
  }
}

/**
 * BUG-0487: Der Hub lauschte erst, wenn jede Session wiederhergestellt war — hing eine, stand der
 * Start minutenlang still, ohne Fehlerzeile. Jetzt gilt: Das Journal nennt die Session, der Hub
 * startet ohne sie, sie bleibt für Prompts gesperrt, bis ihre Wiederherstellung endet.
 */
describe("recoverAll wartet nicht unbegrenzt (BUG-0487)", () => {
  const WAIT_MS = 200;

  it("eine Session, deren Wiederherstellung nie antwortet, hält den Start nicht auf", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-recfrist-"));
    const file = join(dir, "hub.db");
    const erste = createSessionManager({
      db: new HubDatabase(file),
      events: new EventStore(dir),
      adapters: adapterMitHänger(null).adapters,
      workers: new ProcessRunner(),
    });
    const ids: string[] = [];
    for (let i = 0; i < 8; i++) ids.push((await erste.create({ adapter: "slowrec", project: dir })).id);
    await erste.shutdown({ keepWorkers: true });

    const { logger, zeilen } = protokoll();
    const runner = new ZaehlRunner();
    const hänger = adapterMitHänger(ids[1]!);
    const zweite = createSessionManager({
      db: new HubDatabase(file),
      events: new EventStore(dir),
      adapters: hänger.adapters,
      workers: runner,
      observability: { logger, recoveryWaitMs: WAIT_MS },
    });
    try {
      const ergebnis = await Promise.race([zweite.recoverAll(), new Promise<string>((r) => setTimeout(() => r("hängt"), 2500))]);
      expect(ergebnis).not.toBe("hängt");
      expect(ergebnis).toMatchObject({ pending: 1, failed: 0, recovered: 7, uncontrolled: 0 });

      // Das Journal nennt die Session, ihr Worker ist keine Waise.
      const meldung = zeilen.find((z) => z.level === "error" && z.msg === "recovery pending — the hub starts without waiting");
      expect(meldung?.fields).toMatchObject({ waitedMs: WAIT_MS, pending: [{ sessionId: ids[1]!, adapter: "slowrec" }] });
      expect(runner.behalten).toContain(ids[1]!);

      // Prompt und Resume warten auf ihre Wiederherstellung — die übrigen sind benutzbar.
      expect(await zweite.steer(ids[1]!, { kind: "prompt", text: "später" }, "tester")).toEqual({ ok: false, detail: RECOVERING_DETAIL });
      expect((await zweite.steer(ids[2]!, { kind: "prompt", text: "los" }, "tester")).ok).toBe(true);
    } finally {
      hänger.freigeben();
      await zweite.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("endet die hängende Wiederherstellung später, wird die Session frei und ihr Worker bleibt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-recfrist-spaet-"));
    const file = join(dir, "hub.db");
    const erste = createSessionManager({
      db: new HubDatabase(file),
      events: new EventStore(dir),
      adapters: adapterMitHänger(null).adapters,
      workers: new ProcessRunner(),
    });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await erste.create({ adapter: "slowrec", project: dir })).id);
    await erste.shutdown({ keepWorkers: true });

    const { logger, zeilen } = protokoll();
    const runner = new ZaehlRunner();
    const hänger = adapterMitHänger(ids[0]!);
    const zweite = createSessionManager({
      db: new HubDatabase(file),
      events: new EventStore(dir),
      adapters: hänger.adapters,
      workers: runner,
      observability: { logger, recoveryWaitMs: WAIT_MS },
    });
    try {
      await zweite.recoverAll();
      expect(await zweite.steer(ids[0]!, { kind: "prompt", text: "noch zu früh" }, "tester")).toEqual({ ok: false, detail: RECOVERING_DETAIL });

      hänger.freigeben();
      // Nach Session gesucht: unter Last reißen auch andere die Frist und melden dasselbe (BUG-0441).
      const fertig = () => zeilen.find((z) => z.msg === "recovery finished after the hub started" && z.fields?.sessionId === ids[0]);
      await bis(() => fertig() !== undefined);
      expect(fertig()?.fields).toMatchObject({ adapter: "slowrec" });
      expect((await zweite.steer(ids[0]!, { kind: "prompt", text: "jetzt" }, "tester")).ok).toBe(true);
      expect(runner.behalten).toContain(ids[0]!);
    } finally {
      hänger.freigeben();
      await zweite.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
