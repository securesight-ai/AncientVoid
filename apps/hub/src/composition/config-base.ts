/**
 * EPIC-P106 T106.65 — die Hub-Config-Felder ohne Feature-Besitzer (vorher `core/platform/config.ts`).
 * `composition/config.ts` setzt sie mit den Teilschemata der Features zu `HubConfig` zusammen.
 */
import { z } from "zod";
import { AccessPathConfig } from "../features/identity/infrastructure/config-access-paths.ts";

export const AdapterRegistration = z.object({
  /** Adapter id as referenced by SessionSpec.adapter. */
  id: z.string().min(1),
  /**
   * Module specifier resolving to an adapter factory:
   *  - package name: "@ancientvoid/adapter-claude" or any npm package
   *  - relative path: "./adapters/my-provider/index.ts" (relative to config file)
   *  - absolute path: "/opt/ancientvoid/adapters/custom.mjs"
   */
  module: z.string().min(1),
  /** Adapter-specific config passed to the factory. */
  config: z.record(z.string(), z.unknown()).optional(),
  /** Disable without removing the registration. */
  enabled: z.boolean().default(true),
});
export type AdapterRegistration = z.infer<typeof AdapterRegistration>;

/** EPIC-P19: ein Loop (Dark Factory); das Modul exportiert `createLoopConnector(config?)`. */
const LoopRegistration = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  module: z.string().min(1),
  /** Connector-eigene Konfiguration; Schlüssel nur als Datei (`passwordFile`), nie als Wert. */
  config: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().default(true),
});

/** T4.1/ADR-0009: same module-specifier shape as AdapterRegistration
 * (package name / relative / absolute path), resolved through the same
 * resolveAdapterModule() — but the module exports `createSink(config?) =>
 * ReportingSink` instead of `createAdapter`. No `id`: sinks are never
 * looked up by name at runtime, only iterated. */
export const ReportingSinkRegistration = z.object({
  module: z.string().min(1),
  config: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().default(true),
});
export type ReportingSinkRegistration = z.infer<typeof ReportingSinkRegistration>;

export const baseConfig = {
  dataDir: z.string().default("./data"),
  /** EPIC-P6: this hub's name in the fleet. Default: the machine's
   * hostname as a slug (see toHostId). */
  hostId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/).optional(),
  /** 2026-10-26: readable host name reported in fleet hello/views —
   * defaults to the machine's hostname(). */
  hostLabel: z.string().min(1).max(63).optional(),
  server: z
    .object({
      host: z.string().default("127.0.0.1"),
      port: z.number().int().default(7373),
      /**
       * Reject requests without Tailscale identity headers when served via
       * `tailscale serve`. Requires requests to come through the tailnet.
       */
      enforceTailnetIdentity: z.boolean().default(false),
      /** Directory containing the built PWA (served as static root). */
      pwaDir: z.string().optional(),
      /** ADR-0150: weitere Adressen, unter denen die PWA diesen Hub erreicht — je Adresse ein Passkey. */
      accessPaths: z.array(AccessPathConfig).default([]),
    })
    .prefault({}),
  adapters: z.array(AdapterRegistration).default([]),
  /** EPIC-P19: Loops / Dark Factories (Connector-Module). */
  loops: z.array(LoopRegistration).default([]),
  /** Worker runner kind: "tmux" (default) | "process". */
  workerRunner: z.enum(["tmux", "process"]).default("tmux"),
  /** T1.5-4: host paths to scan (depth 1) for git repos to offer as
   * session projects — see hub features/workspace discoverProjects(). Empty means
   * unconfigured: the PWA falls back to a free-text path (BUG-0006
   * lesson — don't make a fresh hub unusable), and POST /api/sessions
   * accepts any project path (pre-T1.5-4 behavior, unchanged). */
  projectRoots: z.array(z.string()).default([]),
  /** BUG-0443: Ordner, aus denen ein Ergebnis (Bild, Rendering) zusätzlich zum Arbeitsordner einer
   * Session als Anhang gesichert werden darf — `POST /api/sessions/:id/artifacts` mit absolutem Pfad.
   * Leer (Default): nur der Arbeitsordner der Session. Freigabe bleibt Handarbeit in dieser Datei. */
  artifactImportRoots: z.array(z.string()).default([]),
  /** BUG-0388: Ordnernamen unter den projectRoots, die die Projektauswahl nicht zeigt —
   * exakter Name oder \`präfix*\`. Pfade sind kein Muster: die Config scheitert laut. */
  projectIgnore: z
    .array(z.string().refine((p) => /^[^/*]*\*?$/.test(p), { message: "projectIgnore: exakter Ordnername oder 'präfix*', keine Pfade" }))
    .default([]),
  /** T2.4 (EPIC-P2 §3): gate every steer(prompt) behind the write-class
   * approval queue instead of forwarding it immediately. Defaults to
   * `false` — the service and its REST routes/PWA page are always real
   * and reachable regardless, but flipping the hub's core chat
   * interaction into a two-step approve-then-send flow is a deliberate
   * operator choice, not a silent default change to how every existing
   * session already behaves. */
  requireStepApprovals: z.boolean().default(false),
  /** ADR-0033: the permission mode new sessions start in, for every adapter
   * that offers it (claude: "auto"). "manual" restores asking on the phone. */
  defaultPermissionMode: z.string().min(1).default("auto"),
  /** T7.2: how long a provider's tool request or question waits for the
   * phone before it is denied (never run on timeout). */
  toolApprovalTimeoutMs: z.number().int().min(10_000).default(10 * 60_000),
  /** "auto": every tool request of a provider is allowed at once (and shown in the history as
   * "Automatisch erlaubt"); "ask" (default) sends each one to the phone. Questions to the person
   * are always asked. Only for a hub you trust the agents on. */
  toolApprovals: z.enum(["ask", "auto"]).default("ask"),
  /** EPIC-P17 T17.4: how long the hub waits for an adapter to take a
   * steer before answering "outcome unknown" (event session.steer_timeout).
   * A timeout never triggers a second submission of the same input id. */
  /** ADR-0074: default on; also requires the adapter resume.auto declaration. */
  autoResumeInterrupted: z.boolean().default(true),
  /** EPIC-P117 T117.11 (ADR-0155 §3): ohne Ergebnis nach so vielen Minuten endet ein Auftrag der Zweitmeinung `fehlgeschlagen { reason: "timeout" }`. */
  secondOpinionTimeoutMinutes: z.number().int().min(1).default(10),
  /** EPIC-P114 (ADR-0153): short honesty rules sent along with the first prompt of every session
   * and again after a compaction. Off: the comparison in T114.6 came out worse with them. The to-do list
   * and the learning loop do not depend on this switch, every session gets them (ADR-0180). */
  sessionRules: z.object({ enabled: z.boolean().default(false) }).strict().prefault({}),
  steerWaitMs: z.number().int().min(100).max(600_000).default(30_000),
  /** T2.7 (EPIC-P2 §3 "Tages-Cap pro Rechner"): sum of every session's
   * costUsd created since 00:00 UTC today, hub-wide, not per session —
   * protection against a runaway/looping agent regardless of any single
   * session's own budgetUsd. `null` (default) means no cap configured. */
  dailyCapUsd: z.number().positive().nullable().default(null),
  /** T4.1 (EPIC-P4 §3 "Brain-Digest") / ADR-0009: fire-and-forget digest
   * consumers, one call per completed session. Empty by default — no
   * digests, no new network egress unless explicitly configured (same
   * "default off" principle as the MCP gateway, OD-2). */
  reportingSinks: z.array(ReportingSinkRegistration).default([]),
};
