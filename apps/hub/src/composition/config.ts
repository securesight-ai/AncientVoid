import { reportServices } from "../features/connections/infrastructure/config.ts";
import { z } from "zod";
import { baseConfig } from "./config-base.ts";
import { accessConfig } from "../features/access/infrastructure/config.ts";
import { darkFactoryConfig } from "../features/dark-factory/infrastructure/config.ts";
import { browserConfig } from "../features/browser/infrastructure/config.ts";
import { devicesConfig } from "../features/devices/infrastructure/config.ts";
import { attachmentsConfig } from "../features/attachments/infrastructure/config.ts";
import { commandsConfig } from "../features/commands/infrastructure/config.ts";
import { forgeConfig } from "../features/forge/infrastructure/config.ts";
import { issuesConfig } from "../features/issues/infrastructure/config.ts";
import { mediaConfig } from "../features/media/infrastructure/config.ts";
import { voiceConfig } from "../features/voice/infrastructure/config.ts";
import { playerConfig } from "../features/player/infrastructure/config.ts";
import { pushConfig } from "../features/push/infrastructure/config.ts";
import { gatekeeperConfig } from "../features/gatekeeper/infrastructure/config.ts";
import { identityConfig } from "../features/identity/infrastructure/config.ts";
import { discoveryConfig } from "../features/discovery/infrastructure/config.ts";
import { hostmetricsConfig } from "../features/hostmetrics/infrastructure/config.ts";
import { netzConfig } from "../features/netz/infrastructure/config.ts";
import { harnessConfig } from "../features/harness/infrastructure/config.ts";
import { aimetricsConfig } from "../features/aimetrics/infrastructure/config.ts";
import { inferenceConfig } from "../features/inference/infrastructure/config.ts";
import { scanConfig } from "../features/scan/infrastructure/config.ts";
import { terminalConfig } from "../features/terminal/infrastructure/config.ts";
import { teamConfig } from "../features/team/infrastructure/config.ts";
import { chatConfig } from "../features/chat/infrastructure/config.ts";

/**
 * EPIC-P106 T106.65 — die Hub-Config (vorher `core/platform/config.ts`), aus den Teilschemata der Features
 * zusammengesetzt. Die Feldreihenfolge bleibt die alte (`docs/referenz-config.md` entsteht daraus).
 */
export const HubConfig = z.object({
  dataDir: baseConfig.dataDir,
  hostId: baseConfig.hostId,
  hostLabel: baseConfig.hostLabel,
  server: baseConfig.server,
  adapters: baseConfig.adapters,
  reportServices,
  loops: baseConfig.loops,
  secretsFile: accessConfig.secretsFile,
  broker: accessConfig.broker,
  accessWatch: accessConfig.accessWatch,
  darkFactory: darkFactoryConfig.darkFactory,
  workerRunner: baseConfig.workerRunner,
  projectRoots: baseConfig.projectRoots,
  artifactImportRoots: baseConfig.artifactImportRoots,
  projectIgnore: baseConfig.projectIgnore,
  requireStepApprovals: baseConfig.requireStepApprovals,
  defaultPermissionMode: baseConfig.defaultPermissionMode,
  toolApprovalTimeoutMs: baseConfig.toolApprovalTimeoutMs,
  toolApprovals: baseConfig.toolApprovals,
  autoResumeInterrupted: baseConfig.autoResumeInterrupted,
  sessionRules: baseConfig.sessionRules,
  secondOpinionTimeoutMinutes: baseConfig.secondOpinionTimeoutMinutes,
  steerWaitMs: baseConfig.steerWaitMs,
  browserOrigins: browserConfig.browserOrigins,
  browserHeadless: browserConfig.browserHeadless,
  devices: devicesConfig.devices,
  ocr: attachmentsConfig.ocr,
  actions: commandsConfig.actions,
  forge: forgeConfig.forge,
  issues: issuesConfig.issues,
  assistant: mediaConfig.assistant,
  stt: voiceConfig.stt,
  media: mediaConfig.media,
  player: playerConfig.player,
  push: pushConfig.push,
  gatekeeper: gatekeeperConfig.gatekeeper,
  webauthn: identityConfig.webauthn,
  dailyCapUsd: baseConfig.dailyCapUsd,
  reportingSinks: baseConfig.reportingSinks,
  discovery: discoveryConfig.discovery,
  hostMetrics: hostmetricsConfig.hostMetrics,
  netz: netzConfig.netz,
  aiMetrics: aimetricsConfig.aiMetrics,
  accountQuota: harnessConfig.accountQuota,
  inference: inferenceConfig.inference,
  pentest: scanConfig.pentest,
  terminals: terminalConfig.terminals,
  team: teamConfig.team,
  chat: chatConfig.chat,
  terminalAutodetect: terminalConfig.terminalAutodetect,
});
export type HubConfig = z.infer<typeof HubConfig>;

export const DEFAULT_CONFIG: HubConfig = HubConfig.parse({});
