/** EPIC-P110 AC-P110-13: gemeldet wird nur `crit`, jeder Befund einmal. */
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { PUSH_KIND_CATEGORY, type NotificationDraft } from "@ancientvoid/contracts";
import { createNetzPush } from "../../../src/features/netz/application/push.ts";
import type { NetzReader } from "../../../src/features/netz/application/state.ts";
import { createSqliteGemeldet } from "../../../src/features/netz/infrastructure/gemeldet-store.ts";
import { netzMigrations } from "../../../src/features/netz/infrastructure/migrations.ts";

const platte = { kind: "disk_used", level: "crit", subject: "/", since: "2026-12-28T00:00:00.000Z" } as const;
const langsam = { kind: "read_slow", level: "warn", subject: "/m", since: "2026-12-28T00:00:00.000Z" } as const;

function aufbau() {
  const db = new DatabaseSync(":memory:");
  for (const m of netzMigrations) if (m.name === "netz-gemeldet") db.exec(m.sql);
  const gemeldet = createSqliteGemeldet(db);
  const meldungen: NotificationDraft[] = [];
  let host: { error: string | null; alarms: readonly (typeof platte | typeof langsam)[] } = { error: null, alarms: [platte, langsam] };
  const reader = { report: () => ({ hosts: [{ id: "h", label: "Host", ...host }] }) } as unknown as NetzReader;
  const neu = () => createNetzPush({ reader, gemeldet, melden: (d) => meldungen.push(d), now: () => new Date(), logger: { warn: () => {} } });
  return { meldungen, neu, setze: (naechster: typeof host) => (host = naechster) };
}

describe("Push bei crit", () => {
  it("nennt nur die kritische Regel, und nach einem Neustart nicht noch einmal", () => {
    const { meldungen, neu } = aufbau();
    neu().tick();
    neu().tick();
    expect(meldungen.map((m) => [m.kind, m.detail, m.params])).toEqual([["netz.crit", "Host: disk_used /", { count: 1 }]]);
    expect(PUSH_KIND_CATEGORY["netz.crit"]).toBe("error");
  });

  it("ein stummer Host behebt nichts; erst ein gemessen behobener Befund meldet sich wieder", () => {
    const { meldungen, neu, setze } = aufbau();
    const push = neu();
    push.tick();
    setze({ error: "nicht erreichbar", alarms: [] });
    push.tick();
    setze({ error: null, alarms: [platte] });
    push.tick();
    expect(meldungen).toHaveLength(1);
    setze({ error: null, alarms: [] });
    push.tick();
    setze({ error: null, alarms: [platte] });
    push.tick();
    expect(meldungen).toHaveLength(2);
  });

  it("ohne crit keine Meldung", () => {
    const { meldungen, neu, setze } = aufbau();
    setze({ error: null, alarms: [langsam] });
    neu().tick();
    expect(meldungen).toEqual([]);
  });
});
