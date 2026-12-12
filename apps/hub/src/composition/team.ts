/**
 * EPIC-P112 T112.26 — Composition verdrahtet die team-Tür (D4).
 * Identität, Listener und Kopplungsdienst; I/O hinter TeamIo.
 */
import {
  createTeamFeature,
  defaultTeamIo,
  type TeamFeature,
  type TeamIo,
  type TeamListenConfig,
} from "../features/team/index.ts";

export type TeamWiring = TeamFeature;

/** EPIC-P83: ohne `team.listen` wird kein Team-Socket geöffnet; die Identität
 * wird trotzdem geladen (Rechte/0600 sind Startfehler). */
export async function wireTeam(
  listen: TeamListenConfig | null | undefined,
  io: { dataDir: string; logger: { info(message: string, fields?: Record<string, unknown>): void } },
  teamIo: TeamIo = defaultTeamIo(),
): Promise<TeamWiring> {
  return createTeamFeature({
    dataDir: io.dataDir,
    listen: listen ?? null,
    log: io.logger,
    io: teamIo,
  });
}
