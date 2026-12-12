import type { FastifyReply, FastifyRequest } from "fastify";
import { isKioskCompanion, kioskPlayerOperation, KioskPlayerCallRequestSchema, policyFor, type PolicyDecision } from "@ancientvoid/contracts";
import type { TokenServiceApi } from "../features/identity/application/api.ts";
import { extractToken } from "../shared/session/auth.ts";
import { operationOf } from "./policy-operations.ts";

/** Kiosk-Freigabeliste (früher `platform/kiosk-access.ts`; dieselbe Kopie steht in `shared/session/auth.ts`). */
function kioskOperation(method: string, url: string) {
  if (method === "POST" && url === "/api/commands/plan") return "commands.plan";
  if (method === "POST" && url === "/api/stt") return "voice.transcribe";
  return kioskPlayerOperation(method, url);
}

declare module "fastify" {
  interface FastifyRequest {
    /** T7.4: set when this actor may only request, not act. */
    kioskCompanion?: boolean;
    policy?: { decision: PolicyDecision; actor: string };
  }
}

export function policyHook(tokens: TokenServiceApi) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.url.startsWith("/api/")) return;
    const token = extractToken(req);
    const device = token ? tokens.identify(token) : null;
    const label = device?.label ?? null;
    // BUG-0108: a token that verifies but carries no label is no actor —
    // it must not silently inherit the human row (actorKind("") would).
    // Unattributable means fail closed, no route left.
    if (token && label === "") {
      await reply.code(403).send({ error: "Token ohne Label — nicht zuordenbar, fail closed" });
      return;
    }
    if (!label) return; // public routes (auth already let them through)
    if (device !== null && isKioskCompanion(label, device.capabilities)) {
      const operation = kioskOperation(req.method, req.url);
      const allowed = operation === "read" || operation === "voice.transcribe" || operation === "commands.plan" ||
        (operation === "player.control" && KioskPlayerCallRequestSchema.safeParse(req.body).success);
      if (!allowed) {
        await reply.code(403).send({ error: "Kiosk: Bedienung außerhalb der Freigabeliste" });
        return;
      }
      req.kioskCompanion = true;
      req.policy = { decision: "allow", actor: label };
      return;
    }
    const operation = req.routeOptions.config.sessionTail === "ticket" ? "read" : operationOf(req.method, req.url, req.body);

    const decision: PolicyDecision = operation ? policyFor(operation, label) : policyFor("tokens.manage", label) === "allow" ? "allow" : "deny";
    if (decision === "deny") {
      await reply.code(403).send({ error: `Nicht erlaubt für ${label}: ${operation ?? `${req.method} ${req.url.split("?")[0]}`}` });
      return;
    }
    req.policy = { decision, actor: label };
  };
}
