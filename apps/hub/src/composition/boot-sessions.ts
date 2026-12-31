/**
 * Composition: Sessions samt Dark-Factory und Loops (aus legacy.ts gelöst, EPIC-P106 T106.67).
 */
import { createLearningLoop } from "./learning-loop.ts";
import { chatFaceFor } from "./chat-face.ts";
import { wireChatEngines } from "./chat.ts";
import { wireNearby } from "./nearby.ts";
import { planGuidePath, reviewSkillPath } from "./review-skill.ts";
import { wireMemoryWatch } from "./observability.ts";
import { compactionSettingsKey } from "@ancientvoid/contracts";
import { resolve } from "node:path";
import { hubctlCommand } from "./access.ts";
import { wirePermissionBridge } from "./approvals.ts";
import { createActivityReporter } from "../features/identity/application/activity-reporter.ts";
import { wireSessions } from "./sessions.ts";
import { wireLoops } from "./loops.ts";
import { wireDarkFactory } from "./dark-factory.ts";

import type { Platform, Runtime } from "./boot-platform.ts";

export type SessionStack = Awaited<ReturnType<typeof bootSessions>>;

export async function bootSessions(rt: Runtime, p: Platform) {
  const { configPath, config, dataDir, logger, metrics } = rt;
  const { access, accessProposals, db, store, identity, runner, registry, worktrees, approvals, operations, reportingSinks, opencodeDataDir, settings, mainSyncService, inferenzPforte, loopHost, gatekeeper, assistantModel, push, attachments } = p;
  const hubUrl = `http://${loopHost}:${config.server.port}`;
  const reviewSkill = reviewSkillPath();
  if (!reviewSkill) logger.warn("review skill missing, sessions get no review offer");
  const planGuide = planGuidePath();
  if (!planGuide) logger.warn("plan guide missing, sessions get no plan rule");
  const nearby = wireNearby(logger);
  const chatFace = chatFaceFor(config.chat);
  const chatEngines = wireChatEngines(config.chat, logger.child({ component: "chat" }));
  const { api: sessions } = wireSessions({
    operations,
    db,
    events: store,
    adapters: registry,
    workers: runner,
    workplace: worktrees,
    approvals,
    requireStepApprovals: config.requireStepApprovals,
    dailyCapUsd: config.dailyCapUsd,
    reportingSinks,
    observability: {
      logger: logger.child({ component: "sessions" }),
      metrics,
      autoResumeInterrupted: config.autoResumeInterrupted,
      steerWaitMs: config.steerWaitMs,
      secondOpinionTimeoutMs: config.secondOpinionTimeoutMinutes * 60_000,
      automaticCompaction: () => settings.get(compactionSettingsKey) === "true",
    },
    mirrorDataDir: opencodeDataDir,
    defaultPermissionMode: config.defaultPermissionMode,
    mainSyncSettings: mainSyncService.resolver(),
    // Die Chat-Fassade: Gespräche im Projekt der Config antworten in Alltagssprache, mit jedem Harness.
    // Die übrigen Vorgaben bekommen sie im Hintergrund (ADR-0180).
    chatFace,
    chatPlace: (sessionId) => nearby.hint(sessionId, hubctlCommand()),
    sessionRules: { enabled: config.sessionRules.enabled, settings, command: hubctlCommand(), ...(reviewSkill ? { reviewSkill } : {}), ...(planGuide ? { planGuide } : {}) },
    learningLoop: createLearningLoop((msg, fields) => logger.warn(msg, fields)),
    pforte: config.inference?.gate ? inferenzPforte : null,
    engineHold: chatEngines,
    toolPermissions: {
      approvals,
      timeoutMs: config.toolApprovalTimeoutMs,
      ...(config.toolApprovals === "auto" ? { autoApprove: true } : {}),
      bridge: wirePermissionBridge({ tokens: identity.tokens, hubUrl, dir: resolve(dataDir, "bridges") }),
      // ADR-0164: jeder Arbeitsprozess einer Session trägt den Zugang für Meldungen ihrer eigenen Arbeit.
      activityToken: createActivityReporter(identity.tokens),
      hubUrl,
      ...(gatekeeper ? { gatekeeper } : {}),
    },
    aiTitles: assistantModel ?? null,
    chatProject: config.chat?.project ?? null,
    notifier: (n) => {
      const session = n.sessionId ? sessions.get(n.sessionId) : undefined;
      return push.notify(n, { chat: session !== undefined && chatFace?.(session) === true });
    },
    artifactStorage: { dataDir, attachments, importRoots: config.artifactImportRoots },
    tokens: identity.tokens,
    accessFile: access,
    accessProposals,
  });
  // EPIC-P124 T124.4: was während des Ausstands angelegt wurde, ist jetzt zu Ende zu führen — die Session hört es ab hier.
  if (accessProposals) void accessProposals.reconcile(access.state().broker?.rules ?? []);
  // BUG-0383: bis zum Löschpfad blieben Anhänge gelöschter Sessions — der Start räumt sie, Fehler hält er nicht auf.
  await attachments.purgeOrphans().catch((err: unknown) => logger.warn("attachment purge on start failed", { err: err instanceof Error ? err.message : String(err) }));
  // BUG-0074/0075: der Hub starb an Heap-OOM ohne Vorwarnung — Stufenwechsel stehen jetzt im Log und in /api/health.
  wireMemoryWatch(logger);
  // EPIC-P91 (ADR-0129): Bremsen der Dark Factory; die Config wird bei jeder Frage frisch gelesen.
  // `sessions` entsteht weiter unten — gefragt wird erst zur Laufzeit.
  const darkFactory = wireDarkFactory({
    dataDir,
    configPath,
    sessionState: (sessionId) => {
      const record = sessions.get(sessionId);
      return !record || record.archived || record.status === "stopped" || record.status === "error" ? "dead" : "alive";
    },
    logger,
  });
  // EPIC-P19: Loops / Dark Factories — verdrahtet in composition/loops.ts (ADR-0146); ADR-0140: dieselbe Agentenquelle für Katalog und Start.
  const loops = await wireLoops({ harness: registry, sessions: { create: (spec, actor) => sessions.create(spec, actor) }, darkFactory, registrations: config.loops, configPath, stateDir: resolve(dataDir, "loops"), log: (msg, fields) => logger.warn(msg, fields) });
  return { sessions, darkFactory, loops, nearby, chatEngines };
}
