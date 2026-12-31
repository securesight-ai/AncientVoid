import type { ChatEnginesView } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ChatMachinePort } from "../application/ports.ts";

/** ADR-0199: die lokalen Modelle des Hub-Rechners. Ein Hub ohne diese Route hat nichts zu wählen. */
export function createChatMachinePort(http: Http): ChatMachinePort {
  return {
    load: () => http.api<ChatEnginesView>("/api/chat/engines").catch(() => null),
    async start(id) {
      try {
        await http.api<unknown>(`/api/chat/engines/${encodeURIComponent(id)}/start`, { method: "POST", body: "{}" });
        return { ok: true };
      } catch (err) {
        return { ok: false, detail: err instanceof Error ? err.message : String(err) };
      }
    },
  };
}
