import { createHash, randomBytes } from "node:crypto";
import type { PreviewTicketCodec } from "../presentation/route-deps.ts";

/** Preview-Tickets: 32 Zufallsbytes (base64url); abgelegt wird nur der SHA-256-Hash. */
export const createPreviewTicketCodec = (): PreviewTicketCodec => ({
  issue: () => randomBytes(32).toString("base64url"),
  hash: (ticket) => createHash("sha256").update(ticket).digest("hex"),
});
