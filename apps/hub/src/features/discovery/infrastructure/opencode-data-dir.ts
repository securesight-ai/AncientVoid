/**
 * EPIC-P112 T112.130 — hier und nur hier liest discovery HOME/USERPROFILE/
 * APPDATA/XDG_DATA_HOME und die Plattform für den opencode-Vorgabepfad.
 */
import { join } from "node:path";

/**
 * opencode keeps one SQLite store per user (~/.local/share/opencode/opencode.db,
 * verified on Linux 2026-08-31: tables `session`/`message`/`part`, ids `ses_*`,
 * `time_*` epoch-ms, `parent_id` for compacted/forked children).
 */
export function defaultOpencodeDataDir(): string {
  const home = process.env.HOME ?? process.env.USERPROFILE ?? "";
  if (process.platform === "darwin") return join(home, "Library", "Application Support", "opencode");
  if (process.platform === "win32") return join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), "opencode");
  const xdg = process.env.XDG_DATA_HOME;
  return xdg ? join(xdg, "opencode") : join(home, ".local", "share", "opencode");
}
