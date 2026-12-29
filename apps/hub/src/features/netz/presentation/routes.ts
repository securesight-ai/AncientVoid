import type { TraumLaufDeps } from "../application/traum-lauf.ts";
import { paketCheckPath, PaketCheckUpdate, NETZ_KLASSEN, type NetzKlasse, type NetzTraeumeReport } from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { NetzAbzugReader } from "../application/abzug.ts";
import type { NetzDatenorteReader } from "../application/datenorte.ts";
import type { NetzDiensteReader } from "../application/dienste.ts";
import type { NetzPeerWerk } from "../application/ports.ts";
import type { NetzReader } from "../application/state.ts";
import type { NetzTraumReader } from "../application/traum.ts";

/** Die Leser der Routen: ein Zustandsbericht, drei Listen in eigenen Routen und der eigene Abzug für Peers. */
export interface NetzLeser {
  pakete?: TraumLaufDeps["pakete"];
  reader: NetzReader;
  dienste: NetzDiensteReader;
  datenorte: NetzDatenorteReader;
  abzug: NetzAbzugReader;
  traum: NetzTraumReader;
  traeume(): NetzTraeumeReport;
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
 * hier nur der Weg dorthin. Policy: Lesen ist `read`; Datenorte und Traumbericht (Dateipfade) sind Menschenfläche (`settings.manage`).
 */
export function registerNetzRoutes(app: FastifyInstance, leser: NetzLeser, peers: NetzPeerWerk | null): void {
  // Die Berichte über das Netz lesen zuerst den Abzug der Peers nach (ADR-0173 §4).
  const bericht = <T>(lesen: () => T) => async (): Promise<T> => {
    await peers?.abrufen();
    return lesen();
  };
  app.get("/api/netz/state", bericht(() => leser.reader.report()));
  app.get("/api/netz/dienste", bericht(() => leser.dienste.report()));
  // Der eigene Abzug für den Home-Hub — Ist ohne Bewertung; Fleet-Token dürfen ihn lesen (ADR-0173 §4).
  // Ohne die Peers: sonst warteten zwei Hubs im Kreis aufeinander.
  app.get("/api/netz/abzug", async () => leser.abzug.report());
  app.get<{ Querystring: { modelle?: string } }>(paketCheckPath, async req =>
    req.query.modelle === "1" ? await leser.pakete?.modelle() ?? [] : leser.pakete?.read() ?? null);
  app.put(paketCheckPath, async (req, reply) => {
    const update = PaketCheckUpdate.safeParse(req.body);
    if (!update.success) return reply.code(400).send({ error: "invalid_package_settings" });
    if (!leser.pakete) return reply.code(409).send({ error: "Traumzyklus inaktiv" });
    return leser.pakete.save(update.data);
  });
  app.get("/api/netz/traum", async () => leser.traum.report());
  app.get("/api/netz/traeume", async () => leser.traeume());
  app.get("/api/netz/datenorte", async (req, reply) => {
    const klasse = klasseAus(req, reply);
    if (klasse === undefined) return reply;
    await peers?.abrufen();
    return leser.datenorte.report(klasse);
  });
}
