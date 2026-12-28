/**
 * EPIC-P110 T110.3/T110.7 — Composition-Bindung für netz (ADR-0154, ADR-0146, ADR-0173): hostmetrics hinter
 * den Messwert-Port, Soll aus der Datei im Paket, die Abzüge hinter Sammler und Abzug-Port.
 */
import { fileURLToPath } from "node:url";
import { hostname } from "node:os";
import { toHostId } from "@ancientvoid/contracts";
import type { createJsonLogger } from "../shared/logging/index.ts";
import type { HubConfig } from "./config.ts";
import type { HubDatabase } from "./db.ts";
import { createNetzSammler, type NetzSammler } from "../features/netz/application/sammler.ts";
import { createNetzAbzugSicht } from "../features/netz/application/sicht.ts";
import { createNetzFeature, type NetzFeature } from "../features/netz/index.ts";
import { hostmetricsMesswertPort, type HostMetricsQuelle } from "../features/netz/infrastructure/hostmetrics-messwert.ts";
import { createSqliteNetzStore } from "../features/netz/infrastructure/sqlite-netz-store.ts";
import { lokaleNetzQuelle, sshNetzQuelle } from "../features/netz/infrastructure/sonde.ts";
import { packagedSoll } from "../features/netz/infrastructure/soll.ts";

/** Die Sonde liegt im Repo neben dem Server-Code, der keinen Build-Schritt hat (ADR-0173). */
const SONDE = fileURLToPath(new URL("../../../../scripts/netz-probe.sh", import.meta.url));

type NetzLogger = ReturnType<typeof createJsonLogger>;

/** Für HubAppDeps: Feature-Typen holt die App nur über die Composition (D3). */
export type { NetzFeature, NetzSammler };

/** Der Sammler der Abzüge (ADR-0117 §7): eigener Host plus Hosts ohne Hub. Ohne `netz.enabled` sammelt niemand. */
export function wireNetzSammler(config: HubConfig, io: { db: HubDatabase; keyFile(file: string | undefined): string | undefined; logger: NetzLogger }): NetzSammler | undefined {
  if (!config.netz.enabled) return undefined;
  return createNetzSammler({
    store: createSqliteNetzStore(io.db),
    soll: packagedSoll(),
    quellen: [
      lokaleNetzQuelle({ id: config.hostId ?? toHostId(hostname()), label: config.hostLabel ?? hostname(), skript: SONDE, intervalSec: config.netz.intervalSec }),
      ...config.netz.sshHosts.map((h) => sshNetzQuelle({ id: h.id, label: h.label ?? h.id, target: h.target, identityFile: io.keyFile(h.identityFile), intervalSec: h.intervalSec })),
    ],
    now: Date.now,
    logger: io.logger,
  });
}

/** Composition Root: Port → Implementierung. Ohne hostmetrics bleibt der Bericht ohne Messwerte. */
export function wireNetz(input: { hostMetrics: HostMetricsQuelle | null; db: HubDatabase; sammelt: boolean }): NetzFeature {
  return createNetzFeature({
    messwert: hostmetricsMesswertPort(input.hostMetrics),
    // T110.4 liefert den Stempel-Sammler; bis dahin ist kein Stempel gemeldet.
    stempel: null,
    soll: packagedSoll(),
    abzug: createNetzAbzugSicht(createSqliteNetzStore(input.db), Date.now),
    sammelt: input.sammelt,
    now: () => new Date(),
  });
}
