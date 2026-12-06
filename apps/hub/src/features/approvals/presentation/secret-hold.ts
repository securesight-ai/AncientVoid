import type { FastifyReply, FastifyRequest } from "fastify";
import { ALLOW_SECRETS_HEADER } from "@ancientvoid/contracts";
import type { GeheimnisGehalten } from "@ancientvoid/core";

/** EPIC-P97 T97.3: the person chose "send anyway" for this one request. */
export function allowsSecrets(req: FastifyRequest): boolean {
  return req.headers[ALLOW_SECRETS_HEADER] === "1";
}

/** 428: nothing was stored; the answer names the file and the entry, never the value. */
export function sendHold(reply: FastifyReply, held: GeheimnisGehalten): FastifyReply {
  return reply.code(428).send({ ok: false, code: held.code, error: held.message, detail: held.message, path: held.path, names: held.names });
}
