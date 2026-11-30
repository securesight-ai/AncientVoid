import { z } from "zod";
import { SCAN_FINDINGS_MAX } from "./scan.ts";

/**
 * EPIC-P93 (ADR-0118 Nachtrag 30.11.2026): die ARTEX-Kante. ARTEX ist ein
 * Separatdienst mit eigener Konsole — der Hub spricht seine HTTP-API an und
 * übernimmt nichts davon. Eine OpenAPI-Datei gibt es dort nicht; diese Formen
 * sind an ARTEX-Stand `16d3a3f5` festgemacht und in
 * `test/scan/artex.test.ts` gegen festgemachten Fixtures geprüft. Formfremde
 * Antwort = Protocol-Fehler, nie geraten (PRD §8.5).
 *
 * Zugang: `POST /api/auth/login` (Nutzer fest `ARTEX`, Passwort aus der
 * Datei — ADR-0011), danach Bearer-Token. Die Login-Stufe ist pro IP begrenzt,
 * deshalb loggt sich der Adapter einmal ein und behält das Token.
 */

/** POST /api/auth/login. */
export const ArtexLoginResponse = z.object({ token: z.string().min(1) });
export type ArtexLoginResponse = z.infer<typeof ArtexLoginResponse>;

/** GET /api/health — ohne gültiges Token antwortet ARTEX nur mit `ok`; erst mit ihm kommt `service`. */
export const ArtexHealth = z.object({
  ok: z.boolean(),
  service: z.string().max(40).nullish(),
  version: z.string().max(60).nullish(),
});
export type ArtexHealth = z.infer<typeof ArtexHealth>;

/** GET /api/llm/profiles — der Mensch pflegt Namen, ARTEX nimmt IDs (AC-P93-7). */
export const ArtexLlmProfile = z.object({
  /** ARTEX serialisiert die int64-IDs als String (`server/dto.go: i64s`, BUG-0319) —
   *  der Adapter braucht die Zahl, weil der Task-Payload `[]int64` erwartet. */
  id: z.coerce.number().int().positive(),
  name: z.string().max(200),
  model: z.string().max(300).nullish(),
});
export type ArtexLlmProfile = z.infer<typeof ArtexLlmProfile>;

export const ArtexLlmProfilesResponse = z.object({ profiles: z.array(ArtexLlmProfile).max(100) });
export type ArtexLlmProfilesResponse = z.infer<typeof ArtexLlmProfilesResponse>;

/**
 * Lebensweg eines ARTEX-Auftrags; `done`, `failed` und `timeout` sind abschließend.
 * `timeout` ist kein Fehler sondern der reguläre Endzustand eines Auftrags, der im
 * Zeit- oder Budget-Limit endete (ARTEX `db/tasks.go`, `server/engine_timeout.go`) —
 * live gemessen am 30.11.2026, BUG-0314.
 */
export const ARTEX_TASK_STATUSES = ["created", "queued", "running", "paused", "done", "failed", "timeout"] as const;
export const ArtexTaskStatus = z.enum(ARTEX_TASK_STATUSES);
export type ArtexTaskStatus = z.infer<typeof ArtexTaskStatus>;

/** GET /api/tasks/{id} — TaskDTO, nur was der Hub liest. */
export const ArtexTask = z.object({
  id: z.string().max(60),
  status: ArtexTaskStatus,
  description: z.string().max(4_000).nullish(),
  goal: z.string().max(4_000).nullish(),
});
export type ArtexTask = z.infer<typeof ArtexTask>;

/** POST /api/tasks — der Payload, den der Hub schickt (Ziel-Scope + Goal-Text). */
export const ArtexCreateTask = z.object({
  name: z.string().max(120).optional(),
  description: z.string().max(2_000),
  goal: z.string().min(1).max(2_000),
  llm_profile_ids: z.array(z.number().int().positive()).max(20).optional(),
  timeout_seconds: z.number().int().min(1).max(86_400).optional(),
  seed_first_intent: z.boolean().optional(),
});
export type ArtexCreateTask = z.infer<typeof ArtexCreateTask>;

/** Ziel-Scope ans Backend (`POST /api/tasks/{id}/assets`): ARTEX kennt domain/ip/cidr. */
export const ArtexScopeInput = z.object({
  kind: z.enum(["domain", "ip", "cidr"]).optional(),
  value: z.string().max(300),
});
export type ArtexScopeInput = z.infer<typeof ArtexScopeInput>;

/** Die abschließenden Zustände, auf die der Adapter wartet (BUG-0314: auch `timeout`). */
export function artexTaskDone(status: ArtexTaskStatus): boolean {
  return status === "done" || status === "failed" || status === "timeout";
}

/** Schweregrade wie ARTEX sie schreibt (`db/findings.go`). */
export const ARTEX_SEVERITIES = ["critical", "high", "medium", "low"] as const;
export const ArtexSeverity = z.enum(ARTEX_SEVERITIES);
export type ArtexSeverity = z.infer<typeof ArtexSeverity>;

/** Ein Fund, wie ARTEX ihn listet (`FindingDTO`) — gepinnt auf 16d3a3f5, nur die gelesenen Felder. */
export const ArtexFinding = z.object({
  id: z.string().max(120),
  /** Derstand der Findings-Tabelle — der Griff für Statusänderungen (nur Anzeige hier). */
  finding_id: z.string().max(120).nullish(),
  vulnclass: z.string().max(300),
  severity: ArtexSeverity,
  status: z.string().max(40),
  /** ARTEXs Konfidenzweg: `verified | unverified | blocked | not_assessed | false_positive`. */
  verification_status: z.string().max(40).nullish(),
  summary: z.string().max(8_000).nullish(),
  assets: z.array(z.object({ id: z.string().max(120), type: z.string().max(60).nullish(), label: z.string().max(300).nullish() })).max(50).nullish(),
});
export type ArtexFinding = z.infer<typeof ArtexFinding>;

/**
 * Die Funde eines Auftrags: der Task-Zweig (`?task=<id>`) antwortet mit dem nackten
 * Array, Cap 200 — die paginierte Form `{items,total,…}` gibt es nur ohne
 * `task`-Parameter (`server.go`, live gemessen am 30.11.2026, BUG-0319). Wir fragen
 * je Auftrag ab, also ist das Array die Form, die uns interessiert.
 */
export const ArtexFindingsList = z.array(ArtexFinding).max(SCAN_FINDINGS_MAX);
export type ArtexFindingsList = z.infer<typeof ArtexFindingsList>;
