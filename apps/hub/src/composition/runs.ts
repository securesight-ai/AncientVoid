/**
 * EPIC-P106 T106.47: verdrahtet `runs`. Die eine Messwerte-Ablage des Laufs entsteht hier —
 * sessions bekommt sie durch seine `runs`-Hafen, die Routen lesen Serien über dieselbe API
 * (Weg B1: Instanz-Identität zählt, nicht eine Ablage pro Aufruf).
 * EPIC-P112 T112.35: I/O hinter RunsIo; Production: defaultRunsIo().
 */
import type { RunsApi, RunsDb, RunsIo } from "../features/runs/index.ts";
import { createRunsFeature, defaultRunsIo } from "../features/runs/index.ts";

export function wireRuns(db: RunsDb, io: RunsIo = defaultRunsIo()): RunsApi {
  return createRunsFeature({ db, io });
}
