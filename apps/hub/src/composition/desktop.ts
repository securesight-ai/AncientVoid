/**
 * EPIC-P106 T106.45 — Composition-Bindung für `desktop` (Weg B1, ADR-0146): die Datenbank gehört der
 * Composition; das Feature bekommt nur seinen schmalen Hafen (`DesktopDb`). So bleibt das offene
 * Zustandsthema des Begleiters (long-pollende Wartende, „unsicher" nach Hub-Neustart) innerhalb des
 * Features und die Instanz-Identität trotzdem eindeutig.
 */
import { createDesktopFeature } from "../features/desktop/index.ts";
import type { DesktopFacade, DesktopOptions } from "../features/desktop/application/api.ts";
import type { DesktopDb } from "../features/desktop/application/ports.ts";

export function wireDesktop(db: DesktopDb, options: DesktopOptions = {}): DesktopFacade {
  return createDesktopFeature({ db, options });
}
