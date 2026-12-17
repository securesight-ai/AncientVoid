import { z } from "zod";

/**
 * EPIC-P117 T117.7 / ADR-0155 §1 und §3: der Auftrag einer Zweitmeinung und die
 * Ereignisse, die ihn an Quelle und Ziel verknüpfen. Ereignisart ist `system`,
 * die Unterscheidung steht in `payload.kind`. Alles hier wächst nur additiv:
 * Unbekannte Zusatzfelder werden geduldet, nicht gesetzte Felder fehlen.
 */

/** Bezug des Auftrags: eine Nachricht im Verlauf der Quelle oder ein Diff-Stand. */
export const SECOND_OPINION_KINDS = ["message", "diff"] as const;
export const SecondOpinionKind = z.enum(SECOND_OPINION_KINDS);
export type SecondOpinionKind = (typeof SECOND_OPINION_KINDS)[number];

/** `seq` der Nachricht bzw. `{ baseRef, headSha }` des Diffs (ADR-0155 §1). */
export const SecondOpinionSubject = z.union([
  z.object({ seq: z.number().int().nonnegative() }),
  z.object({ baseRef: z.string().min(1), headSha: z.string().min(1) }),
]);
export type SecondOpinionSubject = z.infer<typeof SecondOpinionSubject>;

/** Zustände der Projektion (ADR-0155, Zustandsübergänge): vorbereitet → gestartet → fertig, fehlgeschlagen oder abgebrochen. */
export const SECOND_OPINION_STATES = ["vorbereitet", "gestartet", "fertig", "fehlgeschlagen", "abgebrochen"] as const;
export const SecondOpinionState = z.enum(SECOND_OPINION_STATES);
export type SecondOpinionState = (typeof SECOND_OPINION_STATES)[number];

/** Endzustände sind stabil: nach ihnen ändert kein Ereignis den Auftrag mehr (PM117-6). */
export const SECOND_OPINION_FINAL = ["fertig", "fehlgeschlagen", "abgebrochen"] as const satisfies readonly SecondOpinionState[];

/**
 * Die Absicht eines Auftrags: eine vom Client einmal erzeugte `requestId`, gebunden
 * an Quelle, Bezug, Ziel und Modell. Gleiche ID und gleicher Hash liefern den
 * bekannten Stand, andere Daten unter derselben ID sind ein Konflikt (ADR-0155 §1).
 * Sie steht am `vorbereitet`-Ereignis, weil das Journal die einzige Wahrheit ist (K7).
 */
export const SecondOpinionRequest = z
  .object({
    requestId: z.uuid(),
    sourceSessionId: z.string().min(1),
    kind: SecondOpinionKind,
    subject: SecondOpinionSubject,
    adapter: z.string().min(1).max(200),
    /** Gewünschtes Modell; null = das Standardmodell des Adapters. */
    model: z.string().min(1).max(200).nullable(),
    /** Blind: Antwort und die daraus abgeleitete Zusammenfassung bleiben draußen (ADR-0155 §3). */
    blind: z.boolean(),
    /** sha256 des genau freigegebenen Inhalts: 64 Hex-Zeichen, Kleinbuchstaben. */
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    actor: z.string(),
    createdAt: z.iso.datetime(),
  })
  .superRefine((request, ctx) => {
    // Die Art muss zum Bezug passen, sonst stünde im Entwurf eine Nachricht, obwohl ein Diff gemeint war.
    if ((request.kind === "message") !== ("seq" in request.subject)) {
      ctx.addIssue({ code: "custom", message: `Bezug passt nicht zur Art ${request.kind}`, path: ["subject"] });
    }
  });
export type SecondOpinionRequest = z.infer<typeof SecondOpinionRequest>;

/** Rückverweis auf das Ergebnis am Ziel — nie eine zweite Kopie (ADR-0155 §6). */
export const SecondOpinionResult = z.object({
  /** Blob am Ziel (`sha256:…`), wenn das Ergebnis zu groß für ein Ereignis war. */
  blobRef: z.string().min(1).optional(),
  /** Seq des Ergebnis-Ereignisses am Ziel. */
  seq: z.number().int().nonnegative().optional(),
  bytes: z.number().int().nonnegative(),
});
export type SecondOpinionResult = z.infer<typeof SecondOpinionResult>;

/**
 * Stand eines Auftrags an der Quelle, je nach Zustand mit `targetSessionId`
 * (sobald ein Ziel existiert), `result` (fertig) und `reason` (fehlgeschlagen,
 * abgebrochen — ADR-0155 nennt `isolation_unconfirmed`, `target_interrupted`,
 * `hub_restart_before_target`). Das vorbereitete Ereignis trägt `request`.
 */
export const SecondOpinionEvent = z
  .object({
    kind: z.literal("session.second_opinion"),
    requestId: z.uuid(),
    state: SecondOpinionState,
    request: SecondOpinionRequest.optional(),
    targetSessionId: z.string().min(1).optional(),
    result: SecondOpinionResult.optional(),
    reason: z.string().min(1).optional(),
  })
  .superRefine((event, ctx) => {
    if (event.request && event.request.requestId !== event.requestId) {
      ctx.addIssue({ code: "custom", message: "Absicht gehört zu einer anderen requestId", path: ["request", "requestId"] });
    }
  });
export type SecondOpinionEvent = z.infer<typeof SecondOpinionEvent>;

/** Ergebnis nach dem Endzustand: bleibt wirkungslos, wird aber festgehalten. */
export const SecondOpinionLateEvent = z.object({
  kind: z.literal("session.second_opinion_late"),
  requestId: z.uuid(),
  seq: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
});
export type SecondOpinionLateEvent = z.infer<typeof SecondOpinionLateEvent>;

/** Ankunft am Ziel: führt dort keinen Auftrag herbei — der gehört zur Quelle. */
export const SecondOpinionInEvent = z.object({
  kind: z.literal("session.second_opinion_in"),
  requestId: z.uuid(),
  fromSessionId: z.string().min(1),
});
export type SecondOpinionInEvent = z.infer<typeof SecondOpinionInEvent>;

/**
 * Die Bestätigung eines Adapters, dass ein technisches Ziel isoliert läuft (ADR-0155 §3
 * „Isolation“): `type: "system"`, die Art steht in `payload.kind` (`<adapter>.isolated_review`).
 * Sie meldet, was der Lauf selbst zeigt (Claude: seine Init-Zeile), nicht, dass Schalter übergeben
 * wurden. `confirmed: false` nennt immer den Grund — fehlt oder verneint sie die Form, ist sie
 * nicht belegt und der Auftrag scheitert (`isolation_unconfirmed`, T117.11).
 */
export const IsolatedReviewEvent = z
  .object({
    // `<adapter>.isolated_review` — nie ein `session.*`: die Bestätigung kommt aus dem Lauf des Adapters, der Hub erfindet sie nicht.
    kind: z.string().regex(/^(?!session\.)[a-z][a-z0-9-]*\.isolated_review$/),
    requestId: z.uuid(),
    confirmed: z.boolean(),
    /** Warum die Form nicht belegt ist, z. B. `tools_present`, `mcp_present`, `hook_ran`, `plugin_installed`, `permission_mode`. */
    reason: z.string().min(1).optional(),
    /** Was der Lauf meldet: Zahl der Werkzeuge und der MCP-Server. */
    tools: z.number().int().nonnegative().optional(),
    mcpServers: z.number().int().nonnegative().optional(),
  })
  .superRefine((event, ctx) => {
    // Eine Verneinung ohne Grund wäre ein stiller Fall: der Auftrag scheitert, und niemand erfährt, warum.
    if (!event.confirmed && event.reason === undefined) {
      ctx.addIssue({ code: "custom", message: "eine verneinte Bestätigung braucht einen Grund", path: ["reason"] });
    }
  });
export type IsolatedReviewEvent = z.infer<typeof IsolatedReviewEvent>;

/** Alles, was eine Zweitmeinung im Journal verknüpft — im Strom erkennbar am Präfix `session.second_opinion`. */
export const SecondOpinionLinkEvent = z.discriminatedUnion("kind", [SecondOpinionEvent, SecondOpinionLateEvent, SecondOpinionInEvent]);
export type SecondOpinionLinkEvent = z.infer<typeof SecondOpinionLinkEvent>;
