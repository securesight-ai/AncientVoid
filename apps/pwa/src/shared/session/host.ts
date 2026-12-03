let selfHostId: string | null = null;

/** Learned once from /api/fleet/hello: which host id is this hub. */
export function setSelfHostId(hostId: string | null): void {
  selfHostId = hostId;
}

/** The host id if it is another hub of the fleet, else null (this hub). */
export function remoteHost(hostId: string | null | undefined): string | null {
  return hostId && hostId !== selfHostId ? hostId : null;
}
