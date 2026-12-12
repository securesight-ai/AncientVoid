/**
 * EPIC-P106 T106.45 — Composition-Bindung für `desktop` (Weg B1, ADR-0146): die Datenbank gehört der
 * Composition; das Feature bekommt nur seinen schmalen Hafen (`DesktopDb`). So bleibt das offene
 * Zustandsthema des Begleiters (long-pollende Wartende, „unsicher" nach Hub-Neustart) innerhalb des
 * Features und die Instanz-Identität trotzdem eindeutig.
 * EPIC-P112 T112.43a: DesktopIo (node:crypto) über die Feature-Tür.
 */
import { createDesktopFeature, defaultDesktopIo } from "../features/desktop/index.ts";
import type { DesktopFacade, DesktopOptions } from "../features/desktop/application/api.ts";
import type { DesktopDb, DesktopIo } from "../features/desktop/application/ports.ts";

export function wireDesktop(
  db: DesktopDb,
  options: DesktopOptions = {},
  io: DesktopIo = defaultDesktopIo(),
): DesktopFacade {
  return createDesktopFeature({ db, options, io });
}
