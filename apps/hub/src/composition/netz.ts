import { paketDienste } from "../features/netz/infrastructure/paket-dienste.ts";
/**
 * EPIC-P110 T110.3/T110.4/T110.7 — Composition-Bindung für netz (ADR-0154, ADR-0146, ADR-0173): hostmetrics hinter
 * den Messwert-Port, Soll aus der Datei im Paket, die Abzüge hinter Sammler und Abzug-Port, Restic hinter den
 * Stempel-Port.
 */
import { createPaketCheck } from "../features/netz/infrastructure/paket-check.ts";
import { readFileSync } from "node:fs";
import type { NotificationDraft } from "@ancientvoid/contracts";
import { createSqliteGemeldet } from "../features/netz/infrastructure/gemeldet-store.ts";
import { fileURLToPath } from "node:url";
import { homedir, hostname } from "node:os";
import { resolve } from "node:path";
import { toHostId, type NetzDatenorte } from "@ancientvoid/contracts";
import { createJsonLogger } from "../shared/logging/index.ts";
import type { HubConfig } from "./config.ts";
import type { HubDatabase } from "./db.ts";
import { createNetzAbzugSammler, type NetzAbzugSammler } from "../features/netz/application/sammler.ts";
import { createNetzAbzugSicht } from "../features/netz/application/sicht.ts";
import { createNetzStempelPort } from "../features/netz/application/stempel.ts";
import type { NetzPeers, NetzResticPort, NetzSoll } from "../features/netz/application/ports.ts";
import { createNetzFeature, type NetzFeature } from "../features/netz/index.ts";
import { hostmetricsMesswertPort, type HostMetricsQuelle } from "../features/netz/infrastructure/hostmetrics-messwert.ts";
import { createResticPort } from "../features/netz/infrastructure/restic.ts";
import { liesDatenorte, packagedDatenorte, sollAusDatenorte } from "../features/netz/infrastructure/datenorte.ts";
import { createNetzPeerAbzug } from "../features/netz/infrastructure/peer-abzug.ts";
import { wireHostMetrics } from "./hostmetrics.ts";
import { peerMesswertQuelle } from "./netz-peer-messwerte.ts";
import { createSqliteTraumStore } from "../features/netz/infrastructure/traum-store.ts";
import { createTraumAusfuehrer, createTraumNotiz } from "../features/netz/infrastructure/traum-fix.ts";
import { traumFreigaben, type TraumWarteschlange } from "./netz-freigaben.ts";
import { createSqliteNetzStore } from "../features/netz/infrastructure/sqlite-netz-store.ts";
import { lokaleNetzQuelle, sshNetzQuelle } from "../features/netz/infrastructure/sonde.ts";
import { leseraten } from "../features/netz/infrastructure/abzug.ts";

/** Die Sonde liegt im Repo neben dem Server-Code, der keinen Build-Schritt hat (ADR-0173). */
const SONDE = fileURLToPath(new URL("../../../../scripts/netz-probe.sh", import.meta.url));

/** Die Skripte der Fixes liegen wie die Sonde im Repo. */
const FIX_SKRIPTE = fileURLToPath(new URL("../../../../scripts/dream/", import.meta.url));

type NetzLogger = ReturnType<typeof createJsonLogger>;

/** Was im Takt läuft: der Sammler der Abzüge und — ohne Restic-Quellen null — der Leser der Repos. */
export interface NetzSammler {
  abzug: NetzAbzugSammler;
  restic: NetzResticPort | null;
}

/** Für HubAppDeps: Feature-Typen holt die App nur über die Composition (D3). */
export type { NetzFeature };

/** Die Soll-Datei dieses Hubs: die eigene aus `netz.sollDatei`, sonst die mitgelieferte. Eine kaputte bricht laut. */
export function netzSollDatei(sollDatei: string | undefined) {
  return sollDatei ? liesDatenorte(readFileSync(resolve(sollDatei.replace(/^~(?=\/)/, homedir())), "utf8")) : packagedDatenorte();
}

/**
 * Der Sammler (ADR-0117 §7, ADR-0173): eigener Host plus Hosts ohne Hub, dazu Restic aus festen Kommandos.
 * Ohne `netz.enabled` sammelt niemand.
 */
export function wireNetzSammler(config: HubConfig, io: { db: HubDatabase; keyFile(file: string | undefined): string | undefined; logger: NetzLogger }): NetzSammler | undefined {
  if (!config.netz.enabled) return undefined;
  return {
    abzug: createNetzAbzugSammler({
      store: createSqliteNetzStore(io.db),
      soll: sollAusDatenorte(netzSollDatei(config.netz.sollDatei)),
      quellen: [
        lokaleNetzQuelle({ id: config.hostId ?? toHostId(hostname()), label: config.hostLabel ?? hostname(), skript: SONDE, intervalSec: config.netz.intervalSec }),
        ...config.netz.sshHosts.map((h) => sshNetzQuelle({ id: h.id, label: h.label ?? h.id, target: h.target, identityFile: io.keyFile(h.identityFile), intervalSec: h.intervalSec })),
      ],
      now: Date.now,
      leseraten,
      logger: io.logger,
    }),
    restic: createResticPort(config.netz.restic, io.logger),
  };
}

/** Composition Root: Port → Implementierung. Ohne hostmetrics bleibt der Bericht ohne Messwerte. */
export function wireNetz(input: {
  dataDir?: string;
  config: HubConfig;
  hostMetrics: HostMetricsQuelle | null;
  db: HubDatabase;
  sammler: NetzSammler | undefined;
  /** Die Peers des Fleet; null oder `mergePeers` aus lässt Hosts mit eigenem Hub „noch kein Abzug“. */
  peers: NetzPeers | null;
  soll?: NetzSoll | undefined;
  datei?: NetzDatenorte | undefined;
  /** Die Freigabe-Warteschlange; ohne sie gibt es keinen Traumzyklus. */
  warteschlange?: (TraumWarteschlange & { logger: NetzLogger }) | undefined;
  /** Legt eine Hub-Meldung an (Glocke und Push). */
  melden?: (draft: NotificationDraft) => void;
}): NetzFeature {
  const { config } = input;
  const lokal = createNetzAbzugSicht(createSqliteNetzStore(input.db), Date.now);
  // Der Home-Hub liest den Abzug der Hosts mit eigenem Hub beim Lesen bei ihnen und bewertet ihn nach eigenem Soll.
  const peerAbzug = input.peers && config.netz.mergePeers ? createNetzPeerAbzug(lokal, input.peers, { intervalSec: config.netz.peersIntervalSec }) : null;
  // Platten und Swap der Peers über ihre Messwerte (gibt es seit EPIC-P81, auch bei älteren Hubs).
  const messwerte =
    input.peers && config.netz.mergePeers
      ? peerMesswertQuelle(input.hostMetrics, wireHostMetrics({ service: undefined, mergePeers: true, peers: input.peers }).reader, { intervalSec: config.netz.peersIntervalSec })
      : null;
  const peerWerk = peerAbzug && messwerte ? { abzug: peerAbzug.abzug, abrufen: () => Promise.all([peerAbzug.abrufen(), messwerte.abrufen()]).then(() => undefined) } : peerAbzug;
  const abzug = peerWerk?.abzug ?? lokal;
  const datei = input.datei ?? netzSollDatei(config.netz.sollDatei);
  return createNetzFeature({
    hostId: config.hostId ?? toHostId(hostname()),
    hostLabel: config.hostLabel ?? hostname(),
    peers: peerWerk,
    messwert: hostmetricsMesswertPort(messwerte ?? input.hostMetrics, { mitPeers: messwerte !== null }),
    soll: input.soll ?? sollAusDatenorte(datei),
    datei,
    abzug,
    // Ohne Sammler gibt es auch keinen Restic-Leser; der Speicher hält, was der letzte Abzug an Stempeln sah.
    stempel: createNetzStempelPort({ abzug, restic: input.sammler?.restic ?? null }),
    sammelt: input.sammler !== undefined,
    now: () => new Date(),
    push:
      input.sammler !== undefined && input.melden
        ? { gemeldet: createSqliteGemeldet(input.db), melden: input.melden, logger: createJsonLogger({ fields: { service: "netz" } }) }
        : null,
    traum:
      config.netz.traum.enabled && input.sammler !== undefined && input.warteschlange
        ? {
            store: createSqliteTraumStore(input.db),
            pakete: createPaketCheck({
              ...paketDienste(config.broker.socket),
              dir: input.dataDir ?? config.dataDir,
              lock: () => JSON.parse(readFileSync(new URL("../../../../package-lock.json", import.meta.url), "utf8")),
              fragen: body => fetch("https://api.osv.dev/v1/querybatch", {
                method: "POST", headers: { "content-type": "application/json" }, body, redirect: "error", signal: AbortSignal.timeout(15000),
              }),
              melden: draft => input.melden?.(draft),
            }),
            freigaben: traumFreigaben(input.warteschlange),
            ausfuehrer: createTraumAusfuehrer(FIX_SKRIPTE),
            notiz: config.netz.traum.berichtOrdner ? createTraumNotiz(resolve(config.netz.traum.berichtOrdner.replace(/^~(?=\/)/, homedir()))) : null,
            autofix: config.netz.traum.autofix,
            stunde: config.netz.traum.stunde,
            logger: input.warteschlange.logger,
          }
        : null,
  });
}
