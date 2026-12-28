import { NETZ_KLASSEN, type NetzKlasse } from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { NetzDatenorteReader } from "../application/datenorte.ts";
import type { NetzDiensteReader } from "../application/dienste.ts";
import type { NetzReader } from "../application/state.ts";

/** Die Leser der Routen: ein Zustandsbericht und drei Listen in eigenen Routen. */
export interface NetzLeser {
  reader: NetzReader;
  dienste: NetzDiensteReader;
  datenorte: NetzDatenorteReader;
}

/** `?klasse=`: fehlt die Klasse, gelten alle. `undefined` heißt, die Anfrage war fehlerhaft und ist beantwortet. */
function klasseAus(req: FastifyRequest, reply: FastifyReply): NetzKlasse | null | undefined {
  const query: unknown = req.query;
  const roh = typeof query === "object" && query !== null && "klasse" in query ? query.klasse : undefined;
  if (roh === undefined) return null;
  const klasse = NETZ_KLASSEN.find((k) => k === roh);
  if (klasse !== undefined) return klasse;
  reply.code(400).send({ error: `klasse muss eine von ${NETZ_KLASSEN.join(", ")} sein` });
  return undefined;
}

/**
 * EPIC-P110 (ADR-0154, ADR-0173): Les-Routen des Netz-Cockpits. Die Bewertung liegt in der application;
 * hier nur der Weg dorthin. Policy: Lesen ist `read`; die Datenorte sind Menschenfläche (`settings.manage`).
 */
export function registerNetzRoutes(app: FastifyInstance, leser: NetzLeser): void {
  app.get("/api/netz/state", async () => leser.reader.report());
  app.get("/api/netz/dienste", async () => leser.dienste.report());
  app.get("/api/netz/datenorte", async (req, reply) => {
    const klasse = klasseAus(req, reply);
    return klasse === undefined ? reply : leser.datenorte.report(klasse);
  });
}
