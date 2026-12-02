import { z } from "zod";

/**
 * EPIC-P96 / ADR-0143: gemeinsame Bausteine der Dark-Fabric-Verträge.
 * Schema-Owner ist `@ancientvoid/contracts`; unbekannte Versionen failen laut.
 */

export const FABRIC_SCHEMA_VERSION = 1;

/** Kurze, stabile IDs (Projekt, Factory, Task, Attempt, Orakel, …). */
export const FabricId = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,63}$/, "Fabric-ID: slug [a-z][a-z0-9-]{0,63}");
export type FabricId = z.infer<typeof FabricId>;

/** Beliebige Pflicht-ID (REQ / AC / NFR). */
export const RequirementId = z
  .string()
  .regex(/^(REQ|AC|NFR)-[A-Z0-9][A-Z0-9_-]{0,62}$/, "Requirement-ID: REQ-|AC-|NFR-…");
export type RequirementId = z.infer<typeof RequirementId>;

export const ReqId = z.string().regex(/^REQ-[A-Z0-9][A-Z0-9_-]{0,62}$/, "REQ-ID");
export type ReqId = z.infer<typeof ReqId>;
export const AcId = z.string().regex(/^AC-[A-Z0-9][A-Z0-9_-]{0,62}$/, "AC-ID");
export type AcId = z.infer<typeof AcId>;
export const NfrId = z.string().regex(/^NFR-[A-Z0-9][A-Z0-9_-]{0,62}$/, "NFR-ID");
export type NfrId = z.infer<typeof NfrId>;

/** Voller Git-SHA (40 Hex). Kurzformen aus Konzeptbeispielen sind nicht zulässig. */
export const GitSha = z.string().regex(/^[0-9a-f]{40}$/, "Git-SHA: 40 Hex-Zeichen");
export type GitSha = z.infer<typeof GitSha>;

/** Content-Addressed Digest mit Algorithmus-Präfix (K5-tauglicher Anker). */
export const ContentDigest = z
  .string()
  .regex(/^sha256:[0-9a-f]{64}$/, "Digest: sha256:<64 hex>");
export type ContentDigest = z.infer<typeof ContentDigest>;

/** Glob-Pfad für Ownership (write/read); kein Traversal. Letztes Segment: Name, `*`, `**` oder `*.ext`. */
export const OwnershipPath = z
  .string()
  .min(1)
  .max(260)
  .refine(isOwnershipPath, { message: "Ownership-Pfad: relativ, mit /** erlaubt, ohne Traversal" });
export type OwnershipPath = z.infer<typeof OwnershipPath>;

function isOwnershipPath(p: string): boolean {
  if (p.startsWith("/") || p.includes("\\") || p.includes("\0")) return false;
  const segments = p.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return false;
  for (let i = 0; i < segments.length - 1; i++) {
    if (/[*?]/.test(segments[i]!)) return false;
  }
  const last = segments[segments.length - 1]!;
  return last === "*" || last === "**" || /^\*?[A-Za-z0-9._-]+$/.test(last);
}

/** Budget-Deckel einer Factory / eines Projekts (Abschlussreserve geschützt). */
export const FabricBudget = z
  .object({
    maxActiveAgents: z.number().int().min(1).max(32),
    maxRepairAttempts: z.number().int().min(0).max(32),
    maxReplans: z.number().int().min(0).max(32),
    maxRuntimeMinutes: z.number().int().min(1).max(10_080),
    /** Minuten, die für Abschluss/Integration reserviert bleiben (T96.3). */
    completionReserveMinutes: z.number().int().min(0).max(1_440).default(0),
  })
  .strict();
export type FabricBudget = z.infer<typeof FabricBudget>;

/** Ownership-Schnitt: schreiben / lesen / benannte Ressourcen. */
export const FabricOwnership = z
  .object({
    write: z.array(OwnershipPath).max(64).default([]),
    read: z.array(OwnershipPath).max(128).default([]),
    resources: z.array(z.string().min(1).max(120)).max(64).default([]),
  })
  .strict();
export type FabricOwnership = z.infer<typeof FabricOwnership>;

export const FabricRiskProfile = z.enum(["low", "medium", "high"]);
export type FabricRiskProfile = z.infer<typeof FabricRiskProfile>;

/** Promotion-Modus (Shadow merged nie — T96.9). */
export const FabricPromotion = z.enum(["auto", "shadowed", "ask"]);
export type FabricPromotion = z.infer<typeof FabricPromotion>;

/**
 * Qualifikationsmodus (T96.9 / Konzept §6): `none` schaltet nur zusätzliche
 * Qualifikationsprüfungen ab, nie Pflicht-Abnahme. `automated` braucht keinen
 * Human-Shadow (AC-P96-9).
 */
export const FabricQualification = z.enum(["automated", "human-shadow", "both", "none"]);
export type FabricQualification = z.infer<typeof FabricQualification>;

/** Entire-/Capture-Profil neuer autonomer Projekte (T96.13a). */
export const FabricProvenanceProfile = z.enum(["required", "best-effort"]);
export type FabricProvenanceProfile = z.infer<typeof FabricProvenanceProfile>;

/**
 * Remote-Sync-Policy (T96.13a / Konzept §11.7).
 * `local-only`: kein Remote-Sync; `private-required`: nur autorisiertes privates Backup.
 * Nie Cloud-Zwang; Quarantäne umgeht keine Policy.
 */
export const FabricSyncPolicy = z.enum(["local-only", "private-required"]);
export type FabricSyncPolicy = z.infer<typeof FabricSyncPolicy>;

export const FabricBlueprint = z.enum([
  "general-purpose",
  "architecture",
  "backend",
  "frontend",
  "data",
  "infrastructure",
  "migration",
  "integration",
  "recovery",
  "verification",
  "security",
  "documentation",
]);
export type FabricBlueprint = z.infer<typeof FabricBlueprint>;
