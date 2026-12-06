/**
 * EPIC-P106 T106.71 — Composition-Bindung für `connections` (Weg B1, ADR-0146): die Einstellungs-
 * Tabelle gehört der Composition; das Verbindungs-Feature bekommt nur ihren schmalen Hafen
 * (`SettingsStore`). Route-Dependenzregeln (D1): `features/connections` und `features/harness`
 * greifen nicht mehr auf Klassen des anderen zu, sondern erhalten Registry und Modellregister hier.
 */
import { createConnectionsFeature } from "../features/connections/index.ts";
import type { ConnectionsApi } from "../features/connections/application/api.ts";
import type { SettingsStore } from "../features/connections/application/ports.ts";

export interface ConnectionsWiring {
  settings: SettingsStore;
}

export function wireConnections(wiring: ConnectionsWiring): ConnectionsApi {
  return createConnectionsFeature({ settings: wiring.settings });
}
