import type { SessionTailTicket } from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import { StreamTickets } from "../../../shared/session/stream-tickets.ts";

/**
 * EPIC-P106 T106.42 (D1): kein Feature-Import — der Terminal-Zugang prüft nur, ob ein Token-Hash
 * noch gültig ist.
 */
interface TokenNachweis {
  hasHash(hash: string): boolean;
}

const TICKET_TTL_MS = 30_000;
const MAX_PENDING_TICKETS = 512;
/** ADR-0017: an open stream stops within this time after its token is revoked. */
const TOKEN_RECHECK_MS = 2_000;

interface PendingTicket {
  target: string;
  tokenHash: string;
}

function requestPath(req: FastifyRequest): string {
  return req.url.split("?", 1)[0]!;
}

export class TailAccess {
  private readonly tokens: TokenNachweis;
  private readonly tickets = new StreamTickets<PendingTicket>(TICKET_TTL_MS, MAX_PENDING_TICKETS);
  /** Widerrufs-Checks der offenen Sockets — sie enden mit dem Socket oder mit der App. */
  private readonly rechecks = new Set<NodeJS.Timeout>();

  constructor(app: FastifyInstance, tokens: TokenNachweis) {
    this.tokens = tokens;
    app.addHook("preClose", async () => {
      // BUG-0374: Die App schließt vor der Datenbank; der Close-Handshake eines Sockets endet
      // erst später oder nie (stummer Peer). Ohne dieses Ende fragte der Check eine geschlossene DB.
      for (const recheck of this.rechecks) clearInterval(recheck);
      this.rechecks.clear();
      this.tickets.clear();
    });
  }

  registerTicket(app: FastifyInstance, streamPath: string, missingTarget: (req: FastifyRequest) => string | null): void {
    app.post(`${streamPath}-ticket`, { config: { sessionTail: "ticket" } }, async (req, reply) => {
      const tokenHash = req.authenticatedTokenHash;
      if (!tokenHash) return reply.code(401).send({ error: "device bearer token required" });
      const missing = missingTarget(req);
      if (missing) return reply.code(404).send({ error: missing });
      const target = requestPath(req).slice(0, -"-ticket".length);
      const result: SessionTailTicket | undefined = this.tickets.issue({ target, tokenHash });
      if (!result) return reply.code(503).send({ error: "too many pending tail tickets" });
      return reply.header("cache-control", "no-store").code(201).send(result);
    });
  }

  authorize(socket: WebSocket, req: FastifyRequest): boolean {
    const query = req.query as { token?: unknown; ticket?: unknown };
    const tokenHash = query.token === undefined
      ? req.authenticatedTokenHash ?? this.tickets.consume(query.ticket, (entry) => entry.target === requestPath(req))?.tokenHash
      : undefined;
    if (!tokenHash || !this.tokens.hasHash(tokenHash)) {
      socket.close(4401, "invalid or expired tail ticket");
      return false;
    }
    const recheck = setInterval(() => {
      if (!this.tokens.hasHash(tokenHash)) socket.close(4401, "token revoked");
    }, TOKEN_RECHECK_MS);
    recheck.unref();
    this.rechecks.add(recheck);
    socket.once("close", () => {
      clearInterval(recheck);
      this.rechecks.delete(recheck);
    });
    return true;
  }
}
