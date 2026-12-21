/** Rechnername aus der Peer-URL (`kaisgamingdesk.tail…ts.net`), weil die Zahl
 * `hostId` niemandem etwas sagt. */
export function peerLabel(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
