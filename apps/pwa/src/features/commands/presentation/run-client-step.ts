import type { CommandsListPage } from "../domain/list-page.ts";
import type { CommandsShell } from "../application/ports.ts";
import { deviceSession } from "../../../shared/session/device.ts";
import { tCommands } from "../i18n.ts";

/** Client-Schritt — Navigation und Felder leben in der App, nicht auf dem Hub. */
export function runClientStep(shell: CommandsShell, c: Record<string, string | number | boolean | null>): string {
  const op = String(c.op);
  if (op === "nav.open") {
    location.hash = shell.pageHash(String(c.page ?? "dashboard") as CommandsListPage);
    return tCommands("commands.opened");
  }
  if (op === "sessions.show") {
    // EPIC-P128 T128.14: „alle Sessions“ ist das Kartenraster, nicht die ungefilterte Liste.
    if (String(c.filter ?? "all") === "all") {
      shell.setOverviewFilter("all");
      deviceSession.set("ancientvoid.overviewFilter", "all");
      return act(() => shell.runAction("sessions.open"));
    }
    deviceSession.set("ancientvoid.overviewFilter", String(c.filter ?? "all"));
    shell.setOverviewFilter(String(c.filter ?? "all"));
    location.hash = shell.pageHash("dashboard");
    return tCommands("commands.filtered");
  }
  if (op === "session.open") {
    location.hash = shell.sessionHash(String(c.sessionId), shell.remoteHost(String(c.hostId ?? "")));
    return tCommands("commands.opened");
  }
  if (op === "code.search") {
    deviceSession.set(
      "ancientvoid.pendingCodeSearch",
      JSON.stringify({ sessionId: c.sessionId, text: c.text }),
    );
    location.hash = shell.sessionHash(String(c.sessionId), shell.remoteHost(String(c.hostId ?? "")));
    shell.requestCodeSearch();
    return tCommands("commands.searched");
  }
  if (op === "tile.focus") return act(() => shell.runAction(`workspace.tile-${Number(c.tile)}`));
  if (op === "layout.next") return act(() => shell.runAction("app.layout"));
  if (op === "list.show") return act(() => shell.showList(c.on !== false));
  if (op === "question.next") return act(() => shell.runAction("approvals.next"));
  if (op === "desk.open") return act(() => shell.canOpenDesk() && shell.runAction("desk.open"));
  return "";
}

/** Was hier nicht geht, wird gesagt: der Fehler hält die Leiste offen und zeigt den Grund. */
function act(run: () => boolean): string {
  if (!run()) throw new Error(tCommands("commands.not_here"));
  return tCommands("commands.opened");
}
