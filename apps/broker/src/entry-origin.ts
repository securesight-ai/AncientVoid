// EPIC-P124 T124.3: what the broker knows about the entry origin — the two lines of `entry.conf` and
// whether something accepts connections there. The certificates stay closed to this account.
import { readFile } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { connect, isIP } from "node:net";
import { join } from "node:path";

export interface EntryPair {
  origin: string;
  hubOrigin: string;
}

export interface EntryOrigin extends EntryPair {
  /** Something accepts a TCP connection at the origin; the certificates are not examined. */
  ready: boolean;
  /** Further ways to the same machine (a second private network), each with its own hub address. */
  also?: (EntryPair & { ready: boolean })[];
}

/**
 * null: the entry origin is not set up. Both lines may name several origins, comma-separated and
 * paired by position: the first entry origin belongs to the first hub origin, and so on.
 */
export async function readEntryOrigin(dir: string): Promise<(EntryPair & { also?: EntryPair[] }) | { problem: string } | null> {
  let text: string;
  try {
    text = await readFile(join(dir, "entry.conf"), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    return { problem: "entry.conf nicht lesbar" };
  }
  const values = new Map(text.split(/\r?\n/).filter((line) => line.includes("=")).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]));
  const pairs = entryPairs(values.get("AV_ENTRY_ORIGIN"), values.get("AV_HUB_ORIGIN"));
  if (typeof pairs === "string") return { problem: `entry.conf: ${pairs}` };
  const [first, ...also] = pairs;
  return also.length === 0 ? first! : { ...first!, also };
}

/** The pairs behind the two comma-separated values, or what is wrong with them. */
export function entryPairs(entries: string | undefined, hubs: string | undefined): EntryPair[] | string {
  const wrong = "AV_ENTRY_ORIGIN und AV_HUB_ORIGIN müssen HTTPS-Originen ohne Pfad sein, gleich viele";
  const entry = (entries ?? "").split(",");
  const hub = (hubs ?? "").split(",");
  if (entry.length !== hub.length || ![...entry, ...hub].every((value) => httpsOrigin(value) !== null)) return wrong;
  if (entry.some((value) => hub.includes(value))) return "die Eingabe-Origin muss eine eigene Origin sein";
  return entry.map((origin, i) => ({ origin, hubOrigin: hub[i]! }));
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
  const check = async (pair: EntryPair) => ({ origin: pair.origin, hubOrigin: pair.hubOrigin, ready: await entryReachable(pair.origin) });
  const { also, ...first } = read;
  return { ...(await check(first)), ...(also ? { also: await Promise.all(also.map(check)) } : {}) };
}
