/**
 * EPIC-P110 T110.12: die Freigabe-Warteschlange des Hubs hinter dem Port des Traumzyklus. Aktion und
 * Operationsart sind `netz.fix`; der Fix steht in der Nutzlast der Operation und wird beim Ausführen neu geprüft.
 */
import { z } from "zod";
import type { ApprovalsApi, OperationsApi } from "../features/approvals/application/api.ts";
import type { TraumFreigaben } from "../features/netz/application/traum-lauf.ts";

export interface TraumWarteschlange {
  approvals: Pick<ApprovalsApi, "create" | "get">;
  operations: Pick<OperationsApi, "create" | "get" | "transition" | "intact">;
}

const pfad = z.string().startsWith("/").max(4096);
const Fix = z.discriminatedUnion("art", [
  z.object({ art: z.literal("datei-neu-schreiben"), pfad }),
  z.object({ art: z.literal("unit-neustart"), unit: z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.@:-]{0,200}\.service$/) }),
  z.object({ art: z.literal("datei-loeschen"), pfad, bytes: z.number().int().nonnegative(), mtimeSec: z.number().int().nonnegative() }),
]);

export function traumFreigaben({ approvals, operations }: TraumWarteschlange): TraumFreigaben {
  return {
    anlegen(sessionId, klasse, plan, fristMs, fix) {
      const req = approvals.create(sessionId, klasse, "netz.fix", plan, false, fristMs);
      operations.create(req.id, sessionId, "netz.fix", fix, 0, null);
      return req.id;
    },
    status: (id) => approvals.get(id)?.status ?? null,
    uebernehmen(id) {
      const op = operations.get(id);
      if (!op || op.kind !== "netz.fix" || approvals.get(id)?.status !== "approved" || !operations.intact(op)) return null;
      const fix = Fix.safeParse(op.payload);
      return fix.success && operations.transition(id, ["pending"], "dispatching") ? fix.data : null;
    },
    abschliessen: (id, gelungen, ergebnis) => void operations.transition(id, ["dispatching"], gelungen ? "done" : "failed", ergebnis),
  };
}
