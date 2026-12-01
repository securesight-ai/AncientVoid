/** Which account is on the other end of a loopback connection (Linux). */
import { readFile } from "node:fs/promises";
import type { Socket } from "node:net";

/** 127.0.0.0/8 as /proc writes it, plain or mapped into IPv6. */
function loopback(address: string): boolean {
  return address.endsWith("7F") && (address.length === 8 || address.startsWith("0000000000000000FFFF0000"));
}

export function uidFromTable(table: string, clientPort: number, serverPort: number): number | null {
  for (const line of table.split("\n").slice(1)) {
    const columns = line.trim().split(/\s+/);
    const [local, remote] = [columns[1]?.split(":"), columns[2]?.split(":")];
    if (!local || !remote || columns[7] === undefined) continue;
    if (parseInt(local[1]!, 16) !== clientPort || parseInt(remote[1]!, 16) !== serverPort) continue;
    if (loopback(local[0]!) && loopback(remote[0]!)) return Number(columns[7]);
  }
  return null;
}

/** null: not found — the caller must refuse. */
export async function peerUid(socket: Socket): Promise<number | null> {
  const { remotePort, localPort } = socket;
  if (remotePort === undefined || localPort === undefined) return null;
  for (const path of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    const uid = uidFromTable(await readFile(path, "utf8").catch(() => ""), remotePort, localPort);
    if (uid !== null) return uid;
  }
  return null;
}
