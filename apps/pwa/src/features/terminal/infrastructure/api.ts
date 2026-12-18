import type { TerminalList, TerminalTicket } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { TerminalApiPort } from "../application/ports.ts";

/** ADR-0087: Allowlist-Terminals des Hubs (T112.96 aus shared/api.ts). */
export function createTerminalHttpClient({ api }: Http): TerminalApiPort {
  return {
    terminals: () => api<TerminalList>("/api/terminals"),
    terminalTicket: (id) => api<TerminalTicket>(`/api/terminals/${encodeURIComponent(id)}/ticket`, { method: "POST", body: "{}" }),
    openStream: (id, ticket, cols, rows, session) => {
      const resume = session ? `&session=${encodeURIComponent(session)}` : "";
      const url = new URL(`/api/terminals/${encodeURIComponent(id)}/stream?ticket=${encodeURIComponent(ticket)}&cols=${cols}&rows=${rows}${resume}`, window.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      return new WebSocket(url.href);
    },
  };
}
