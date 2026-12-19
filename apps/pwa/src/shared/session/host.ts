let selfHostId: string | null = null;

/** Learned once from /api/fleet/hello: which host id is this hub. */
export function setSelfHostId(hostId: string | null): void {
  selfHostId = hostId;
}

/** The host id if it is another hub of the fleet, else null (this hub). */
export function remoteHost(hostId: string | null | undefined): string | null {
  return hostId && hostId !== selfHostId ? hostId : null;
}

/** Der Hub kennt sich selbst: setzt die eigene Host-Id aus `/api/fleet/hello` (Fehler: unbekannt).
 * Jedes Fenster ruft das vor dem ersten Laden einer Session — auch das Popout (BUG-0420). */
export async function learnSelfHostId(hello: () => Promise<{ hostId: string }>): Promise<void> {
  try {
    setSelfHostId((await hello()).hostId);
  } catch {
    setSelfHostId(null);
  }
}
