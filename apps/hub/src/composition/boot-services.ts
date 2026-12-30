/**
 * Composition: Dienste, die auf Sessions aufsetzen — Medien, Zugangswächter, Browser, Geräte, Team, Automationen, Integrationen, Suche (aus legacy.ts gelöst, EPIC-P106 T106.67).
 */
import { wireTeam } from "./team.ts";
import { wireTranscriptSearch } from "./search.ts";
import { wireMedia } from "./media.ts";
import { wireSttEngine } from "./voice.ts";
import { wireAccessWatch } from "./access.ts";
import { hostname } from "node:os";
import { toHostId } from "@ancientvoid/contracts";
import { legeNetzBeobachtungAn, netzBeobachtungAktion } from "./netz-beobachtung.ts";
import { wireAutomationStack } from "./automation-stack.ts";
import { wireIntegrations } from "./integrations.ts";
import { wireMainSyncScheduler } from "./main-sync.ts";
import { wireBrowserService } from "./browser.ts";
import { wireDeviceService } from "./devices.ts";
import { recoverSessions } from "./recovery.ts";
import { wirePlayer } from "./player.ts";

import type { Platform, Runtime } from "./boot-platform.ts";
import type { SessionStack } from "./boot-sessions.ts";

export type Services = Awaited<ReturnType<typeof bootServices>>;

export async function bootServices(rt: Runtime, p: Platform, s: SessionStack) {
  const { config, dataDir, logger } = rt;
  const { accessFile, db, approvals, operations, settings, mainSyncService, assistantModel, tessdataDir, attachments } = p;
  const { sessions, darkFactory, loops } = s;
  // EPIC-P10.5 (ADR-0030): video analysis — local services first, Gemini
  // only for jobs that allow the cloud.
  const mc = config.media;
  const media = await wireMedia({ db, mc, stt: config.stt, dataDir, attachments, assistantModel, settings, tessdataDir, log: (message, meta) => logger.warn(message, meta ?? {}) });

  // ADR-0195: die eigene Spracherkennung lädt auf Wunsch im Hintergrund und startet beim ersten Diktat.
  const sttEngine = wireSttEngine(dataDir, logger);

  // EPIC-P97 T97.4: new env files, SSH hosts, keys and tool logins get one notification each.
  const accessWatch = wireAccessWatch({ config: config.accessWatch, projectRoots: config.projectRoots, db, file: accessFile, notify: (draft) => void sessions.pushHubNotification(draft), logWarn: (line) => logger.warn(line) });
  const player = wirePlayer({ config: config.player, dataDir, log: (level, message) => (level === "warn" ? logger.warn(message) : logger.info(message)) });
  await recoverSessions(sessions, logger);

  // EPIC-P39 / ADR-0059, EPIC-P119 T119.6 / ADR-0156: Ziele = Loopback-Ports der Workspace-Services und laufender Befehle
  // plus config.browserOrigins; der eigene Hub-Port bleibt zu. Contexts beendeter Sessions räumt der Dienst selbst ab.
  const browser = wireBrowserService({ dataDir, extraOrigins: config.browserOrigins, headless: config.browserHeadless, hubPort: config.server.port, sessions });

  // EPIC-P42 / ADR-0067: Android-Testgeräte. AV-eigene Emulatoren laufen mit Ownership-Marker und überleben einen
  // Hub-Neustart (Adoption nur mit belegtem Eigentum); ohne SDK/KVM meldet der Dienst ehrlich „nicht verfügbar“.
  const devices = wireDeviceService(config, dataDir, sessions);

  // EPIC-P83 T83.2 (ADR-0118): Team-Identität, Listener und Kopplungsdienst —
  // die Bindung liegt seit T106.23 in composition/team.ts.
  const team = await wireTeam(config.team.listen, { dataDir, logger });

  const hostId = config.hostId ?? toHostId(hostname());
  const netzTraum = config.netz.enabled && config.netz.traum.enabled;
  const automationActions = netzTraum ? [...config.actions, netzBeobachtungAktion(dataDir, hostId)] : config.actions;
  const { swarm, automations, darkTriggers, startup: automationStart, shutdown: automationStop } = await wireAutomationStack({ config, dataDir, sessions, darkFactory, loops, logger, actions: automationActions });
  if (netzTraum) legeNetzBeobachtungAn({ automations, dataDir, hostId, projectRoots: config.projectRoots, logger });

  const { externalJobs, ghTokenFile, hostMetrics, netzSammler, aimetrics, inference, scan, startup: integrationStart, shutdown: integrationStop } = await wireIntegrations({ config, dataDir, sessions, approvals, operations, settings, db, logger });

  // Suche: Index samt Nachlauf-Takt in composition/search.ts.
  const transcriptSearch = wireTranscriptSearch({ db, dataDir, logger, helperModel: assistantModel ?? null });
  const { index: transcript, conversations } = transcriptSearch;
  const mainSyncScheduler = wireMainSyncScheduler({ sessions, service: mainSyncService, logger });
  return { mc, media, sttEngine, accessWatch, player, browser, devices, team, swarm, automations, automationActions, darkTriggers, automationStart, automationStop, externalJobs, ghTokenFile, hostMetrics, aimetrics, inference, scan, integrationStart, integrationStop, netzSammler, transcriptSearch, transcript, conversations, mainSyncScheduler };
}
