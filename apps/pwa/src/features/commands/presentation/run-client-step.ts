import type { CommandsListPage } from "../domain/list-page.ts";
import { commandsShell } from "../application/frame.ts";
import { tCommands } from "../i18n.ts";

/** Client-Schritt — Navigation und Felder leben in der App, nicht auf dem Hub. */
export function runClientStep(c: Record<string, string | number | boolean | null>): string {
  const shell = commandsShell();
  const op = String(c.op);
  if (op === "nav.open") {
    location.hash = shell.pageHash(String(c.page ?? "dashboard") as CommandsListPage);
    return tCommands("commands.opened");
  }
  if (op === "sessions.show") {
    sessionStorage.setItem("ancientvoid.overviewFilter", String(c.filter ?? "all"));
    shell.setOverviewFilter(String(c.filter ?? "all"));
    location.hash = shell.pageHash("dashboard");
    return tCommands("commands.filtered");
  }
  if (op === "session.open") {
    location.hash = shell.sessionHash(String(c.sessionId), shell.remoteHost(String(c.hostId ?? "")));
    return tCommands("commands.opened");
  }
  if (op === "code.search") {
    sessionStorage.setItem(
      "ancientvoid.pendingCodeSearch",
      JSON.stringify({ sessionId: c.sessionId, text: c.text }),
    );
    location.hash = shell.sessionHash(String(c.sessionId), shell.remoteHost(String(c.hostId ?? "")));
    shell.requestCodeSearch();
    return tCommands("commands.searched");
  }
  return "";
}
