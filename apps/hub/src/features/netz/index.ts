/**
 * EPIC-P110 T110.7 — Feature netz (ADR-0154, ADR-0146, ADR-0173): D4, genau ein Parameter, Felder Pflicht.
 * Messwerte, Stempel, die Soll-Datei, die Abzüge und die Peers kommen über Ports aus der Composition.
 */
import type { NetzDatenorte } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";
import { createNetzAbzugReader } from "./application/abzug.ts";
import { createNetzDatenorteReader } from "./application/datenorte.ts";
import { createNetzDiensteReader } from "./application/dienste.ts";
import type { NetzAbzugPort, NetzMesswertPort, NetzPeerWerk, NetzSoll, NetzStempelPort } from "./application/ports.ts";
import { createNetzReader } from "./application/state.ts";
import { createNetzPush, type NetzPushDeps } from "./application/push.ts";
import { createTraumLauf, type TraumLauf, type TraumLaufDeps } from "./application/traum-lauf.ts";
import { createNetzTraumReader } from "./application/traum.ts";
import { registerNetzRoutes } from "./presentation/routes.ts";

export interface NetzDeps {
  messwert: NetzMesswertPort;
  /** null = keine Stempel-Quelle; Backups stehen mit `lastOk: null` im Bericht, ohne Alarm. */
  stempel: NetzStempelPort | null;
  /** Die Soll-Liste des Zustandsberichts — der Auszug der Soll-Datei. */
  soll: NetzSoll;
  /** Die Soll-Datei mit ihren Datenorten. */
  datei: NetzDatenorte;
  abzug: NetzAbzugPort;
  /** false = kein Sammler läuft; die Berichte nennen `abzug` als fehlende Quelle. */
  sammelt: boolean;
  /** Kennung und Name des eigenen Hosts — für `GET /api/netz/abzug`, den die Peers lesen. */
  hostId: string;
  hostLabel: string;
  /** Der Abzug der Hosts mit eigenem Hub; null = keine (ADR-0173 §4). */
  peers: NetzPeerWerk | null;
  now(): Date;
  /** null = kein Traumzyklus (abgeschaltet, kein Sammler oder keine Freigabe-Warteschlange). */
  traum: Pick<TraumLaufDeps, "pakete" | "store" | "freigaben" | "ausfuehrer" | "notiz" | "autofix" | "stunde" | "logger"> | null;
  /** Push bei `crit`; null, solange niemand sammelt. */
  push: Pick<NetzPushDeps, "gemeldet" | "melden" | "logger"> | null;
}

export interface NetzFeature {
  registerRoutes(app: FastifyInstance): void;
  /** Der tägliche Lauf; null = keiner. Er startet und endet mit der App. */
  traumLauf: TraumLauf | null;
}

export function createNetzFeature(deps: NetzDeps): NetzFeature {
  const reader = createNetzReader({ messwert: deps.messwert, stempel: deps.stempel, soll: deps.soll, abzug: deps.abzug, sammelt: deps.sammelt, now: deps.now });
  const traum = createNetzTraumReader({ state: reader, abzug: deps.abzug, datei: deps.datei, now: deps.now });
  const push = deps.push ? createNetzPush({ ...deps.push, reader, now: deps.now }) : null;
  const traumLauf = deps.traum
    ? createTraumLauf({
        ...deps.traum,
        hostId: deps.hostId,
        sollUnits: new Set(deps.soll.dienste.flatMap((d) => d.host === deps.hostId && d.pruefung.userUnit ? [d.pruefung.userUnit] : [])),
        reader: traum,
        abzug: deps.abzug,
        alarme: (host) => reader.report().hosts.find((h) => h.id === host)?.alarms ?? [],
        now: deps.now,
      })
    : null;
  return {
    traumLauf,
    registerRoutes(app) {
      if (push) {
        app.addHook("onReady", async () => push.start());
        app.addHook("onClose", async () => push.stop());
      }
      if (traumLauf) {
        app.addHook("onReady", async () => traumLauf.start());
        app.addHook("onClose", async () => traumLauf.stop());
      }
      registerNetzRoutes(app, {
        reader,
        pakete: deps.traum?.pakete,
        traeume: () => traumLauf?.traeume() ?? { laeufe: [], aktionen: [] },
        traum: traum,
        dienste: createNetzDiensteReader({ abzug: deps.abzug, soll: deps.soll, sammelt: deps.sammelt }),
        datenorte: createNetzDatenorteReader({ datei: deps.datei, abzug: deps.abzug, stempel: deps.stempel ?? { fehlendeQuellen: [], lastOk: () => null }, sammelt: deps.sammelt }),
        abzug: createNetzAbzugReader({ abzug: deps.abzug, soll: deps.soll, id: deps.hostId, label: deps.hostLabel }),
      }, deps.peers);
    },
  };
}
