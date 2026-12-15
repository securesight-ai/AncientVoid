import { execTmux } from "./tmux-io.ts";

export async function readPaneId(full: string): Promise<string | undefined> {
  const res = await execTmux(["display-message", "-p", "-t", full, "#{pane_id}"]).catch(() => null);
  const id = res && res.code === 0 ? res.stdout.trim().replace(/^%/, "") : "";
  return id ? id : undefined;
}

export async function readPanePid(target: string): Promise<number | undefined> {
  const res = await execTmux(["display-message", "-p", "-t", target, "#{pane_pid}"]).catch(() => null);
  const pid = res && res.code === 0 ? Number(res.stdout.trim()) : NaN;
  return Number.isFinite(pid) && pid > 0 ? pid : undefined;
}

export async function isPaneDead(target: string): Promise<boolean> {
  // BUG-0157: exakte Pane-Adresse ("%<id>") statt Sessionname — der Name
  // kann schon einem Nachfolger gehören, die Pane-ID nie. Ein nicht mehr
  // existierendes Ziel (tmux-Fehler/leere Antwort) heißt: unsere Pane ist
  // weg, also tot — auch wenn unter dem alten Namen längst ein Nachfolger
  // läuft (BUG-0025s Präfix-Problem betrifft keine Pane-IDs).
  const res = await execTmux(["display-message", "-p", "-t", target, "#{pane_dead}"]).catch(
    () => null,
  );
  if (!res) return true; // tmux itself failed to run
  if (res.code !== 0) return true;
  const state = res.stdout.trim();
  return state === "" || state === "1";
}

/** BUG-0157 (+ tmux 3.5a): Eine Pane gilt als unsere, wenn ID UND PID
 * zusammenpassen — tmux recycled Pane-IDs, sobald der Server leer war.
 * Eine tote Pane (remain-on-exit-Husk) liefert keine PID mehr, ist aber
 * nachweislich tot: eine unter derselben ID recyclede Nachfolger-Pane
 * wäre lebendig. Ohne Pane-ID (Legacy) bleibt der Namenspfad. */
export async function isPaneMine(target: string, paneId: string | undefined, pid: number | undefined): Promise<boolean> {
  if (paneId === undefined) return true;
  const res = await execTmux(["display-message", "-p", "-t", target, "#{pane_pid}|#{pane_dead}"]).catch(() => null);
  if (!res || res.code !== 0 || !res.stdout.trim()) return false; // Ziel existiert nicht (mehr)
  const [panePid, dead] = res.stdout.trim().split("|");
  if (dead === "1") return true; // unsere tote Husk — PID-Bestätigung unmöglich und unnötig
  return pid === undefined || panePid === String(pid);
}

/** BUG-0157: kill-session nur, wenn die Session noch UNSERE Pane enthält —
 * einer Nachfolger-Generation unter demselben Namen gehört der Name dann,
 * sie bleibt unbehelligt. */
export async function killSessionIfOurs(full: string, paneId: string | undefined, pid?: number): Promise<void> {
  if (paneId === undefined) {
    await execTmux(["kill-session", "-t", full]).catch(() => undefined);
    return;
  }
  if (!(await isPaneMine(`%${paneId}`, paneId, pid))) return; // fremd oder weg — nichts anfassen
  await execTmux(["kill-session", "-t", full]).catch(() => undefined);
}
