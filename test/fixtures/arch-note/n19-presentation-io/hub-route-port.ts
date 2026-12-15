// Beispiel N19 (T112.118): sauber — presentation übersetzt nur, das I/O liegt hinter einem Port.
interface PeerJson {
  getJson(url: string): Promise<unknown>;
}

export function peerAntwort(peer: PeerJson, url: string): Promise<unknown> {
  return peer.getJson(url);
}
