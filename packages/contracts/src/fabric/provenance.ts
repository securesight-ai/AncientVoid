import { z } from "zod";
import {
  ContentDigest,
  FABRIC_SCHEMA_VERSION,
  FabricId,
  GitSha,
} from "./common.ts";

/**
 * EPIC-P96 T96.2a / ADR-0143: Fabric-internes ProvenanceManifest (Konzept §11.4).
 * Kein Entire-API-Schema — Broker-validierte Zuordnung von Repo/SHA/Session/Attempt.
 */

export const CaptureStatus = z.enum(["captured", "pending", "unavailable", "not-applicable"]);
export type CaptureStatus = z.infer<typeof CaptureStatus>;

export const SyncStatus = z.enum(["local", "verified-remote", "pending", "quarantined", "not-required"]);
export type SyncStatus = z.infer<typeof SyncStatus>;

export const ProvenanceHarness = z
  .object({
    name: z.string().min(1).max(80),
    version: z.string().min(1).max(80),
  })
  .strict();
export type ProvenanceHarness = z.infer<typeof ProvenanceHarness>;

export const ProvenanceEntire = z
  .object({
    version: z.string().min(1).max(80),
    backend: z.string().min(1).max(80),
  })
  .strict();
export type ProvenanceEntire = z.infer<typeof ProvenanceEntire>;

export const ProvenanceManifest = z
  .object({
    schemaVersion: z.literal(FABRIC_SCHEMA_VERSION),
    repoId: FabricId,
    projectId: FabricId,
    factoryId: FabricId,
    taskId: FabricId,
    attemptId: FabricId,
    planRevision: z.number().int().nonnegative(),
    contractDigest: ContentDigest,
    baseSha: GitSha,
    candidateSha: GitSha.nullable().default(null),
    harness: ProvenanceHarness,
    entire: ProvenanceEntire,
    sessionIds: z.array(z.string().min(1).max(120)).max(32).default([]),
    checkpointIds: z.array(z.string().min(1).max(64)).max(32).default([]),
    captureStatus: CaptureStatus,
    syncStatus: SyncStatus,
    checkpointObjectRefs: z.array(z.string().min(1).max(200)).max(32).default([]),
    handoverDigest: ContentDigest.nullable().default(null),
    parentAttemptIds: z.array(FabricId).max(16).default([]),
    evidenceRefs: z.array(ContentDigest).max(256).default([]),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    if (manifest.captureStatus === "captured" && manifest.checkpointIds.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["checkpointIds"],
        message: "captureStatus=captured braucht mindestens eine checkpointId",
      });
    }
  });
export type ProvenanceManifest = z.infer<typeof ProvenanceManifest>;
