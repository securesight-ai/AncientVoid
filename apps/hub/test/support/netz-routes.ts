/**
 * EPIC-P110 (ADR-0154, ADR-0173): ein Hub mit den Netz-Routen für IntegrationsTests — Token, Sammler und
 * Peers gestellt, alles im Speicher. `aufraeumen` schließt nach dem Test, was er aufgemacht hat.
 */
import { leseraten } from "../../src/features/netz/infrastructure/abzug.ts";
import { mkdtemp, rm } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { ProcessRunner } from "@ancientvoid/workers";
import { toHostId, type NetzDatenorte } from "@ancientvoid/contracts";
import { createNetzAbzugSammler, type NetzAbzugSammler } from "../../src/features/netz/application/sammler.ts";
import type { NetzPeers, NetzQuelle, NetzResticPort, NetzSoll } from "../../src/features/netz/application/ports.ts";
import { liesAbzug } from "../../src/features/netz/infrastructure/abzug.ts";
import { createSqliteNetzStore } from "../../src/features/netz/infrastructure/sqlite-netz-store.ts";
import { AdapterRegistry } from "../../src/composition/adapter-registry.ts";
import { createHubApp } from "../../src/composition/app.ts";
import { HubConfig } from "../../src/composition/config.ts";
import { HubDatabase } from "../../src/composition/db.ts";
import { wireNetz } from "../../src/composition/netz.ts";
import type { NetzFeature } from "../../src/features/netz/index.ts";
import { TokenService } from "../../src/features/identity/infrastructure/tokens.ts";
import { packagedSoll } from "../../src/features/netz/infrastructure/datenorte.ts";
import { EventStore } from "../../src/features/sessions/infrastructure/eventstore.ts";
import { createSessionManager } from "./session-manager.ts";
import { hubAppDeps } from "./hub-app-deps.ts";

export interface NetzLager {
  db: HubDatabase;
  sammler: NetzAbzugSammler;
  netz: NetzFeature;
}

export function netzRoutenWerkzeug() {
  const cleanup: (() => unknown)[] = [];

  /** Nach dem Test: schließen, in umgekehrter Reihenfolge. */
  async function aufraeumen(): Promise<void> {
    for (const fn of cleanup.splice(0).reverse()) await fn();
  }

  /** Der Hub mit dem Netz-Feature; je Leser ein Token (`mensch`, `agent:…`). */
  async function hub(opts: { netz?: NetzFeature }) {
    const dir = await mkdtemp(join(tmpdir(), "netz-routes-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const tokens = new TokenService(db);
    const sessions = createSessionManager({ db, events: new EventStore(dir), adapters: registry, workers: new ProcessRunner() });
    const app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, ...(opts.netz ? { netz: opts.netz } : {}) }));
    cleanup.push(async () => {
      await sessions.shutdown();
      await app.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    });
    const token = (label: string) => ({ authorization: `Bearer ${tokens.issue(label).token}` });
    return {
      get: (label = "mensch") => app.inject({ method: "GET", url: "/api/netz/state", headers: token(label) }),
      dienste: (label = "mensch") => app.inject({ method: "GET", url: "/api/netz/dienste", headers: token(label) }),
      anonyms: (url = "/api/netz/state", label?: string) => app.inject({ method: "GET", url, ...(label ? { headers: token(label) } : {}) }),
      datenorte: (label = "mensch", suffix = "") => app.inject({ method: "GET", url: `/api/netz/datenorte${suffix}`, headers: token(label) }),
    };
  }

  /** Ein Netz-Lager mit Sammler für die Routen: die Quellen sind gestellt; die Uhr ist die echte, wie im laufenden Hub. */
  async function lager(quellen: readonly NetzQuelle[], soll: NetzSoll = packagedSoll(), restic: NetzResticPort | null = null, datei?: NetzDatenorte, peers: NetzPeers | null = null): Promise<NetzLager> {
    const db = new HubDatabase(":memory:");
    cleanup.push(() => db.close());
    const sammler: NetzAbzugSammler = createNetzAbzugSammler({ store: createSqliteNetzStore(db), quellen, soll, now: Date.now, leseraten, logger: { warn: () => undefined } });
    cleanup.push(() => sammler.stop());
    return { db, sammler, netz: wireNetz({ config: HubConfig.parse({}), hostMetrics: null, db, sammler: { abzug: sammler, restic }, peers, soll, datei }) };
  }

  return { cleanup, aufraeumen, hub, lager };
}

/** Die Kennung, unter der dieser Hub seinen eigenen Host meldet — so wie die Composition sie bildet. */
export const configuredHostId = (): string => HubConfig.parse({}).hostId ?? toHostId(hostname());

/** Eine Quelle über gestellte Antworten: je Abruf der nächste Text, oder wirft die Meldung. */
export const quelle = (id: string, antworten: ({ text: string } | { fehler: string })[]): NetzQuelle => {
  let abruf = 0;
  return {
    id,
    label: id,
    art: "ssh",
    intervalSec: 60,
    async abrufen() {
      const antwort = antworten[Math.min(abruf++, antworten.length - 1)]!;
      if ("fehler" in antwort) throw new Error(antwort.fehler);
      return liesAbzug(antwort.text);
    },
  };
};
