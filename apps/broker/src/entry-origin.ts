// EPIC-P124 T124.3: what the broker knows about the entry origin — the two lines of `entry.conf` and
// whether something accepts connections there. The certificates stay closed to this account.
import { readFile } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { connect, isIP } from "node:net";
import { join } from "node:path";

export interface EntryOrigin {
  origin: string;
  hubOrigin: string;
  /** Something accepts a TCP connection at the origin; the certificates are not examined. */
  ready: boolean;
}

/** null: the entry origin is not set up. */
export async function readEntryOrigin(dir: string): Promise<{ origin: string; hubOrigin: string } | { problem: string } | null> {
  let text: string;
  try {
    text = await readFile(join(dir, "entry.conf"), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    return { problem: "entry.conf nicht lesbar" };
  }
  const values = new Map(text.split(/\r?\n/).filter((line) => line.includes("=")).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]));
  const entry = httpsOrigin(values.get("AV_ENTRY_ORIGIN"));
  const hub = httpsOrigin(values.get("AV_HUB_ORIGIN"));
  if (entry === null || hub === null) return { problem: "entry.conf: AV_ENTRY_ORIGIN und AV_HUB_ORIGIN müssen HTTPS-Originen ohne Pfad sein" };
  return entry === hub ? { problem: "entry.conf: die Eingabe-Origin muss eine eigene Origin sein" } : { origin: entry, hubOrigin: hub };
}

function httpsOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value ? value : null;
  } catch {
    return null;
  }
}

/** Every address a host name of the entry origin resolves to, as `enrollment-server.ts` listens on them. */
export async function entryHosts(host: string): Promise<string[]> {
  const name = host.replace(/^\[|\]$/g, "");
  if (isIP(name)) return [name];
  return (await lookup(name, { all: true }).catch(() => [])).map((found) => found.address);
}

export async function entryReachable(origin: string, timeoutMs = 700): Promise<boolean> {
  const url = new URL(origin);
  const port = Number(url.port || 443);
  // A name with several addresses is served on each of them; one that answers is enough.
  const hosts = await entryHosts(url.hostname);
  if (hosts.length === 0) return false;
  return Promise.any(hosts.map((host) => accepts(port, host, timeoutMs))).catch(
    () => false,
  );
}

function accepts(port: number, host: string, timeoutMs: number): Promise<boolean> {
  // Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert.
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (reachable: boolean) => {
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

export async function entryState(dir: string): Promise<EntryOrigin | { problem: string } | null> {
  const read = await readEntryOrigin(dir);
  if (read === null || "problem" in read) return read;
  return { ...read, ready: await entryReachable(read.origin) };
}
