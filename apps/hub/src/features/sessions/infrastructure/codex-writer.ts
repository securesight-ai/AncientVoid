import { readdirSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export function staleGeneration(dir: string, id: string, fifo: string, current: string, age: number): boolean {
  const prefix = "ancientvoid-" + id + ".";
  const valid = (file: string) => file.startsWith(prefix) && /^[a-f0-9]{8}\.log$/.test(file.slice(prefix.length));
  const log = basename(fifo).slice(0, -3);
  return age >= 120_000 && valid(current) && valid(log) && current !== log && fifo === join(dir, log + ".in");
}

// Never unlink a lock. A second inode would allow two writers.
export async function releaseCodexWriter(dataDir: string, id: string, native: string, cwd: string): Promise<string | null> {
  const blocked = "Writer nicht eindeutig verwaist oder noch aktiv. Bitte laufende Arbeit prüfen.";
  if (process.platform !== "linux" || ![id, native].every(s => /^[a-f0-9-]{36}$/.test(s))) return blocked;
  const dir = join(dataDir, "workers");
  const lock = join(homedir(), ".codex/thread-writer-locks", native + ".lock");
  try {
    let inode;
    try { inode = statSync(lock).ino; }
    catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
    const holders = async () => (await readFile("/proc/locks", "utf8")).split("\n")
      .map(line => line.trim().split(/\s+/))
      .filter(parts => parts[1] === "FLOCK" && parts[3] === "WRITE" && parts[5]?.endsWith(":" + inode));
    const owners = await holders();
    if (!owners.length) return null;
    const pid = Number(owners[0]?.[4]);
    if (owners.length !== 1 || !Number.isSafeInteger(pid) || pid <= 1) return blocked;
    const proc = "/proc/" + pid;
    const fifo = readlinkSync(proc + "/fd/0");
    const current = readlinkSync(join(dir, "ancientvoid-" + id + ".log"));
    if (!staleGeneration(dir, id, fifo, current, Date.now() - statSync(fifo.slice(0, -3)).mtimeMs)
      || !statSync(proc + "/fd/0").isFIFO() || readlinkSync(proc + "/cwd") !== cwd
      || readFileSync(proc + "/comm", "utf8").trim() !== "codex"
      || statSync(proc).uid !== process.getuid?.()
      || !ownsLock(proc, lock, pid)) return blocked;
    process.kill(pid, "SIGTERM");
    for (let n = 0; n < 20; n++) {
      await delay(100);
      if (!(await holders()).length) return null;
    }
    return blocked;
  } catch {
    return "Writer-Prüfung fehlgeschlagen. Sperre und Worker bitte prüfen.";
  }
}

function ownsLock(proc: string, lock: string, pid: number): boolean {
  for (const fd of readdirSync(proc + "/fd")) {
    try {
      if (readlinkSync(proc + "/fd/" + fd) === lock &&
          readFileSync(proc + "/fdinfo/" + fd, "utf8").split("\n").some(line =>
            line.startsWith("lock:") && line.includes("WRITE " + pid + " "))) return true;
    } catch { /* descriptor closed during enumeration */ }
  }
  return false;
}
