import { z } from "zod";

/**
 * EPIC-P124 T124.1 / ADR-0166: Vorschlag für einen neuen API-Zugang beim Vermittler. Er ist Daten, nie
 * ein Befehl: Name und Grund sind Text aus einer Quelle, der nicht zu vertrauen ist — nur rendern
 * (PRD §8.5). Nie enthält ein Vorschlag einen Wert. Bestätigt wird nur am Gerät mit Zertifikat; der
 * Eingabedienst legt Wert und Regel nur neu an. Die Form folgt den Regeln, die `apps/broker/src/config.ts`
 * prüft, damit ein Vorschlag dieselben Prüfungen besteht wie eine Regel aus `rules.json`.
 */
export const ACCESS_PROPOSAL_EVENT = "access.proposal";
/** Die Karte reist als Ereignis durch die Session und bleibt unter einem Kilobyte (K5). */
export const ACCESS_PROPOSAL_CARD_MAX_BYTES = 1024;

const RULE_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
const SECRET_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER = /^[A-Za-z0-9-]{1,64}$/;
/** Kopfzeilen, die die Verbindung steuern und darum keinen Zugang tragen. */
const FRAMING_HEADERS = new Set(["host", "connection", "content-length", "transfer-encoding", "upgrade", "te", "trailer", "expect"]);
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Schema, Host und Port — der eine Ort, an den der Wert je geht. HTTPS überall, HTTP nur zu diesem Rechner. */
const target = z.string().max(253).refine((text) => {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  if (url.origin !== text || url.username !== "" || url.password !== "") return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
}, "Ziel ist Schema, Host und Port; HTTPS überall, HTTP nur zu 127.0.0.1, localhost oder [::1]");

/** Anfang eines Pfads: beginnt mit einem Schrägstrich, ohne Leerzeichen, Abfrage und Anker. */
const pathStart = z.string().min(1).max(120).regex(/^\/(?![/\\])/).refine((path) => !/[\s?#]/.test(path), "Pfadanfang ohne Leerzeichen, ? und #");

export const AccessProposal = z
  .object({
    id: z.uuid(),
    /** Name der Regel beim Vermittler. */
    name: z.string().regex(RULE_NAME),
    /** Name, unter dem der Wert abgelegt wird. */
    secret: z.string().regex(SECRET_NAME),
    target,
    /** Erlaubte Pfadanfänge; die Regel fällt weg, wenn keiner übrig bleibt. */
    paths: z.array(pathStart).min(1).max(20),
    /** Kopfzeile, an die der Wert geht; kleingeschrieben. */
    header: z.string().regex(HEADER).refine((header) => header === header.toLowerCase() && !FRAMING_HEADERS.has(header), "Kopfzeile klein geschrieben und keine, die die Verbindung steuert"),
    /** Schablone der Kopfzeile; `{secret}` steht genau einmal für den Wert. */
    template: z.string().max(128).regex(/^[\x20-\x7e]*\{secret\}[\x20-\x7e]*$/).refine((template) => template.split("{secret}").length === 2, "{secret} genau einmal"),
    /** Pfad der Probe (`av-zugang check`). */
    check: pathStart,
    /** Warum der Zugang gebraucht wird — Text, nie Anweisung. */
    reason: z.string().min(1).max(200),
    origin: z.enum(["hub", "agent"]),
    createdAt: z.string().min(1),
  })
  .strict();
export type AccessProposal = z.infer<typeof AccessProposal>;

export const AccessProposalState = z.enum(["open", "stored", "rejected"]);
export type AccessProposalState = z.infer<typeof AccessProposalState>;

/** Was `av-zugang check NAME` fand: `ok` null heißt, die Regel hat keinen Pfad für die Probe. */
export const AccessProposalProbe = z.object({ ok: z.boolean().nullable(), detail: z.string().max(200) }).strict();
export type AccessProposalProbe = z.infer<typeof AccessProposalProbe>;

/** Der Vorschlag, wie der Hub ihn führt: Zustand übersteht einen Neustart (K7). */
export const AccessProposalRecord = AccessProposal.extend({
  state: AccessProposalState,
  /** Wie oft derselbe Zugang gemeldet wurde — eine Karte je Name und Ziel (AC-P124-9). */
  repeats: z.number().int().positive(),
  updatedAt: z.string().min(1),
  /** Warum Ablage oder Probe scheiterten; nie ein Wert. */
  detail: z.string().max(300).nullable(),
  /** Die Sessions, die ihn gemeldet haben: dort landet das Ergebnis (AC-P124-9). */
  sessions: z.array(z.string().min(1)).min(1),
  /** Ergebnis der Probe nach der Ablage; null, solange nicht geprüft ist. */
  probe: AccessProposalProbe.nullable(),
}).strict();
export type AccessProposalRecord = z.infer<typeof AccessProposalRecord>;

/**
 * Was ein Agent vorschlägt (`hubctl zugang vorschlagen`): Name, Ziel, Pfade und Grund muss er nennen,
 * den Rest füllt `ACCESS_PROPOSAL_DEFAULTS` auf. Kennung, Herkunft und Zeitpunkt setzt der Hub.
 */
export const AccessProposalInput = z
  .object({
    name: AccessProposal.shape.name,
    target,
    paths: AccessProposal.shape.paths,
    reason: AccessProposal.shape.reason,
    secret: z.string().regex(SECRET_NAME).optional(),
    header: AccessProposal.shape.header.optional(),
    template: AccessProposal.shape.template.optional(),
    check: pathStart.optional(),
  })
  .strict();
export type AccessProposalInput = z.infer<typeof AccessProposalInput>;

/** `POST /api/access/proposals`: was ein Agent für eine Session vorschlägt. */
export const AccessProposalCreate = z.object({ sessionId: z.string().min(1), proposal: AccessProposalInput }).strict();
export type AccessProposalCreate = z.infer<typeof AccessProposalCreate>;

/** Die Antwort: der Datensatz, wie der Hub ihn führt. `created` false — derselbe Name mit demselben Ziel war schon da. */
export const AccessProposalCreateResult = z.object({ ok: z.literal(true), created: z.boolean(), record: AccessProposalRecord }).strict();
export type AccessProposalCreateResult = z.infer<typeof AccessProposalCreateResult>;

/** Der Standard eines Vorschlags: Kopfzeile und Schablone wie bei den meisten APIs, Probe auf dem ersten Pfad. */
export const ACCESS_PROPOSAL_DEFAULTS = {
  header: "authorization",
  template: "Bearer {secret}",
  /** Name des Werts aus dem Namen der Regel: `github-api` → `GITHUB_API_TOKEN`. */
  secret: (name: string): string => `${name.toUpperCase().replaceAll("-", "_")}_TOKEN`,
  check: (paths: readonly string[]): string => paths[0] ?? "/",
} as const;

export const ACCESS_PROPOSAL_RESULT_EVENT = "access.proposal.result";

/**
 * Das Ergebnis eines Vorschlags an die Session: `system`-Ereignis mit `payload.kind === "access.proposal.result"`.
 * Erst es beendet die Karte (Regel 8); wie die Karte führt es keinen Wert.
 */
export const AccessProposalResult = z
  .object({
    kind: z.literal(ACCESS_PROPOSAL_RESULT_EVENT),
    proposalId: z.uuid(),
    name: AccessProposal.shape.name,
    state: z.enum(["stored", "rejected"]),
    probe: AccessProposalProbe.nullable(),
  })
  .strict();
export type AccessProposalResult = z.infer<typeof AccessProposalResult>;

export const AccessProposalResultEvent = z.object({
  type: z.literal("system"),
  summary: z.string().min(1).max(200),
  payload: AccessProposalResult,
});
export type AccessProposalResultEvent = z.infer<typeof AccessProposalResultEvent>;

export const ACCESS_PROPOSAL_OPEN_EVENT = "access.proposal.open";

/**
 * Die Meldung an eine Session, die einen Zugang meldet, für den die Karte schon da ist (AC-P124-9):
 * `system`-Ereignis mit `payload.kind === "access.proposal.open"`. Es trägt die Kennung des Vorschlags —
 * die Meldung führt zur selben Karte — und nie einen Wert.
 */
export const AccessProposalRepeat = z
  .object({
    kind: z.literal(ACCESS_PROPOSAL_OPEN_EVENT),
    proposalId: z.uuid(),
    name: AccessProposal.shape.name,
    target,
    repeats: AccessProposalRecord.shape.repeats,
  })
  .strict();
export type AccessProposalRepeat = z.infer<typeof AccessProposalRepeat>;

/**
 * Die Karte an die Session: ein `system`-Ereignis mit `payload.kind === "access.proposal"` und genau
 * diesen Feldern. Streng: ein Feld `value`, `token` oder Ähnliches ist kein Zustand der Karte.
 */
export const AccessProposalCard = z
  .object({
    kind: z.literal(ACCESS_PROPOSAL_EVENT),
    proposalId: z.uuid(),
    name: AccessProposal.shape.name,
    target: AccessProposal.shape.target,
    paths: AccessProposal.shape.paths,
    header: AccessProposal.shape.header,
    template: AccessProposal.shape.template,
    reason: AccessProposal.shape.reason,
  })
  .strict()
  .refine((card) => new TextEncoder().encode(JSON.stringify(card)).length < ACCESS_PROPOSAL_CARD_MAX_BYTES, `Karte größer als ${ACCESS_PROPOSAL_CARD_MAX_BYTES} Byte`);
export type AccessProposalCard = z.infer<typeof AccessProposalCard>;

/** Das Ereignis einer Karte: Typ `system`, Zusammenfassung unter 200 Zeichen, Nutzerfelder nur als Text. */
export const AccessProposalEvent = z.object({
  type: z.literal("system"),
  summary: z.string().min(1).max(200),
  payload: AccessProposalCard,
});
export type AccessProposalEvent = z.infer<typeof AccessProposalEvent>;
