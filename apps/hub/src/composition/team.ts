/**
 * EPIC-P106 T106.23 — Composition-Bindung für team (ADR-0118, ADR-0146): baut
 * Identität, Listener und Kopplungsdienst aus der Hub-Konfiguration (vorher in
 * legacy.ts); core-Ports sind keine nötig.
 */
import { loadOrCreateTeamIdentity } from "../features/team/application/identity.ts";
import { teamListenBindAddress } from "../features/team/application/net.ts";
import { startTeamListener, type TeamListener } from "../features/team/presentation/team-listener.ts";
import { TeamPairingService } from "../features/team/presentation/team-pairing-service.ts";

export interface TeamWiring {
  listener: TeamListener | null;
  pairingService: TeamPairingService | undefined;
}

/** EPIC-P83: ohne `team.listen` wird kein Team-Socket geöffnet; die Identität
 * wird trotzdem geladen (Rechte/0600 sind Startfehler). */
export async function wireTeam(
  listen: { address: string; port: number; pairPort: number } | null | undefined,
  io: { dataDir: string; logger: { info(message: string, fields?: Record<string, unknown>): void } },
): Promise<TeamWiring> {
  const teamIdentity = await loadOrCreateTeamIdentity(io.dataDir);
  io.logger.info("team identity ready", { instanceId: teamIdentity.identity.instanceId });
  if (!listen) return { listener: null, pairingService: undefined };
  const { address, port, pairPort } = listen;
  const bindAddress = await teamListenBindAddress(address, port);
  const material = { identity: teamIdentity.identity, privateKey: teamIdentity.privateKey, publicKey: teamIdentity.publicKey };
  const listener = await startTeamListener({
    address: bindAddress,
    port,
    material,
    pins: [], // Pins entstehen mit der Kopplung (T83.3); bis dahin weist der Socket jeden ab.
    onLink: () => undefined, // Nachrichtenvektorisierung kommt mit dem Journal (T83.4).
    log: (line) => io.logger.info(`team: ${line}`),
  });
  io.logger.info("team listener bound", { address: bindAddress, port, pairPort });
  // Kopplungsdienst: Fenster + Kopplungsserver auf pairPort (nur mit team.listen).
  const pairingService = new TeamPairingService({ dataDir: io.dataDir, material, pairPort, inviteAddress: bindAddress });
  return { listener, pairingService };
}
