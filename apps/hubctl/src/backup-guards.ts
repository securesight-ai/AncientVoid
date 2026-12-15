import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { t } from "./i18n/index.ts";

/** Eigene Fehlerklasse für sprachvariablen Text: die catch-Weiche prüft Instanzen
 * statt Katalogtexte (EPIC-P61 — Meldungen sind sprachvariabel). */
class BackupLogicError extends Error {}

export async function assertHubStopped(dataDir: string, ownsBackupLock = false): Promise<void> {
  const lock = join(dataDir, ".ancientvoid-hub.pid");
  let lockText: string | undefined;
  try {
    lockText = await readFile(lock, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  if (lockText !== undefined) {
    const text = lockText.trim();
    const match = /^(hub|backup):(\d+)$/.exec(text);
    const pid = /^\d+$/.test(text) ? Number(text) : match ? Number(match[2]) : 0;
    if (ownsBackupLock && match?.[1] === "backup" && pid === process.pid) {
      // This caller holds the shared lock so a new hub cannot start mid-backup.
    } else {
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          throw new BackupLogicError(t("still_running", { a: match?.[1] === "backup" ? t("running_backup") : t("running_hub"), pid }));
        } catch (err) {
          if (err instanceof BackupLogicError) throw err;
          if ((err as NodeJS.ErrnoException).code !== "ESRCH") throw new BackupLogicError(t("pid_lock_uncheckable", { err: String(err) }), { cause: err });
        }
      }
      throw new BackupLogicError(t("stale_pid_lock"));
    }
  }
  for (const suffix of ["-wal", "-shm"]) {
    try {
      await lstat(join(dataDir, `hub.db${suffix}`));
      throw new BackupLogicError(t("hub_db_exists", { suffix }));
    } catch (err) {
      if (err instanceof BackupLogicError) throw err;
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
}

export async function assertNoActiveWorkers(dataDir: string): Promise<void> {
  const owner = createHash("sha256").update(resolve(dataDir, "workers")).digest("hex").slice(0, 16);
  const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolvePromise, reject) => {
    const child = spawn("tmux", ["list-panes", "-a", "-F", "#{@ancientvoid_owner}|#{pane_dead}"], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
    child.once("error", (err) => {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") resolvePromise({ code: 0, stdout: "", stderr: "" });
      else reject(err);
    });
    child.once("close", (code) => resolvePromise({ code, stdout, stderr }));
  });
  // tmux 3.5, wenn das Socket-Verzeichnis noch nie angelegt wurde: „error connecting … (No such file or directory)“.
  if (result.code !== 0 && !/no server running|can't connect to server|no such file or directory/i.test(result.stderr)) {
    throw new Error(t("tmux_status_uncheckable", { x: result.stderr.trim() }));
  }
  if (result.stdout.split("\n").some((line) => {
    const [workerOwner, paneDead] = line.split("|");
    return workerOwner === owner && paneDead === "0";
  })) {
    throw new Error(t("tmux_still_running"));
  }
}
