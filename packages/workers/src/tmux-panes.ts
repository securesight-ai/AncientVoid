import { execTmux } from "./tmux-io.ts";

/** Pane-ID (ohne `%`) und PID der Pane in einem Aufruf — jeder tmux-Aufruf
 * kostet den Hub synchron (BUG-0487), adoption und Spawn fragen deshalb nicht zweimal. */
export async function readPaneIdentity(full: string): Promise<{ paneId: string | undefined; pid: number | undefined }> {
  const res = await execTmux(["display-message", "-p", "-t", full, "#{pane_id}|#{pane_pid}"]).catch(() => null);
  const raw = res && res.code === 0 ? res.stdout.trim().split("|") : [];
  const id = (raw[0] ?? "").replace(/^%/, "");
  const pid = Number(raw[1]);
  return {
    paneId: id ? id : undefined,
    pid: Number.isFinite(pid) && pid > 0 ? pid : undefined,
  };
}

/** Alle Panes des Servers (Schlüssel die Pane-ID mit `%`) mit PID und Zustand.
 * Null, wenn tmux selbst nicht antwortete. */
export async function listPaneStates(): Promise<Map<string, { pid: string; dead: boolean }> | null> {
  const res = await execTmux(["list-panes", "-a", "-F", "#{pane_id}|#{pane_pid}|#{pane_dead}"]).catch(() => null);
  if (!res || res.code !== 0) return null;
  const states = new Map<string, { pid: string; dead: boolean }>();
  for (const line of res.stdout.split("\n")) {
    const [id, pid, dead] = line.trim().split("|");
    if (id) states.set(id, { pid: pid ?? "", dead: dead === "1" });
  }
  return states;
}

/** Die eigene Pane hat sich beendet: sie ist tot, weg, oder ihre ID gehört
 * längst einer Nachfolger-Pane (tmux vergibt sie auf einem leeren Server wieder). */
export async function isPaneEnded(target: string, paneId: string | undefined, pid: number | undefined): Promise<boolean> {
  if (paneId === undefined) return isPaneDead(target);
  const res = await execTmux(["display-message", "-p", "-t", target, "#{pane_pid}|#{pane_dead}"]).catch(() => null);
  if (!res || res.code !== 0 || !res.stdout.trim()) return true; // Ziel existiert nicht (mehr)
  const [panePid, dead] = res.stdout.trim().split("|");
  return dead === "1" || (panePid !== "" && pid !== undefined && panePid !== String(pid));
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
