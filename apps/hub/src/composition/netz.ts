/**
 * EPIC-P110 T110.7 — Composition-Bindung für netz (ADR-0154, ADR-0146): hostmetrics hinter den
 * Messwert-Port, Soll aus der Datei im Paket.
 */
import { createNetzFeature, type NetzFeature } from "../features/netz/index.ts";
import { hostmetricsMesswertPort, type HostMetricsQuelle } from "../features/netz/infrastructure/hostmetrics-messwert.ts";
import { packagedSoll } from "../features/netz/infrastructure/soll.ts";

/** Für HubAppDeps: Feature-Typen holt die App nur über die Composition (D3). */
export type { NetzFeature };

/** Composition Root: Port → Implementierung. Ohne hostmetrics bleibt der Bericht ohne Messwerte. */
export function wireNetz(input: { hostMetrics: HostMetricsQuelle | null }): NetzFeature {
  return createNetzFeature({
    messwert: hostmetricsMesswertPort(input.hostMetrics),
    // T110.4 liefert den Stempel-Sammler; bis dahin ist kein Stempel gemeldet.
    stempel: null,
    soll: packagedSoll(),
    now: () => new Date(),
  });
}
