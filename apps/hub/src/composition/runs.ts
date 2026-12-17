/**
 * EPIC-P106 T106.47: verdrahtet `runs`. Die eine Messwerte-Ablage des Laufs entsteht hier —
 * sessions bekommt sie durch seine `runs`-Hafen, die Routen lesen Serien über dieselbe API
 * (Weg B1: Instanz-Identität zählt, nicht eine Ablage pro Aufruf).
 * EPIC-P112 T112.124: das I/O hängt am Launcher der Routen (`registerRunsRoutes`), nicht an dieser API.
 */
import type { RunsApi, RunsDb } from "../features/runs/index.ts";
import { createRunsFeature } from "../features/runs/index.ts";

export function wireRuns(db: RunsDb): RunsApi {
  return createRunsFeature({ db });
}
