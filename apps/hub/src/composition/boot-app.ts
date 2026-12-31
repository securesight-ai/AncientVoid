/**
 * Composition: Die App (aus legacy.ts gelöst, EPIC-P106 T106.67).
 */
import { wireAccountQuota } from "./harness.ts";
import { createJsonLogger } from "../shared/logging/index.ts";
import { wireFabricCreateGate } from "./fabric.ts";
import { wireFabricDispatcher, wireFabricRunProbe } from "./fabric-dispatch.ts";
import { wireDesktop } from "./desktop.ts";
import { hostname } from "node:os";
import { toHostId } from "@ancientvoid/contracts";
import { wireTerminals } from "./terminal.ts";
import { wireStatistics } from "./statistics.ts";
import { resolve } from "node:path";
import { wireReviews } from "./reviews.ts";
import { wireWebAuthn } from "./identity.ts";
import { wireSessionAuth } from "./sessions.ts";
import { createHubApp } from "./app.ts";
import { disabled } from "./disabled/unavailable.ts";
import { wireForge } from "./forge.ts";
import { wireDiagnostics } from "./diagnostics.ts";
import { wireNetz } from "./netz.ts";
import { wireFleet } from "./fleet.ts";

import type { Platform, Runtime } from "./boot-platform.ts";
import type { SessionStack } from "./boot-sessions.ts";
import type { Services } from "./boot-services.ts";

export async function bootApp(rt: Runtime, p: Platform, s: SessionStack, v: Services) {
  const { config, dataDir, metrics, startedAt } = rt;
  const { sttConfig, discovery, access, accessProposals, db, store, identity, runner, registry, fabric, approvals, operations, settings, vault, mainSyncService, inferenzPforte, assistantModel, push, attachments } = p;
  const { sessions, darkFactory, loops, chatEngines } = s;
  // EPIC-P110 (ADR-0173 §4): dasselbe Fleet-API versorgt die Route und den Abzug der Peers.
  const fleetApi = wireFleet({ db, tokens: identity.tokens }).api;
  // T96.14 S2: Not-Aus/Allowlist/Basis des Anlegens kommen aus der Dark Factory (entsteht nach dem Fabric-Dienst).
  fabric.setCreateGate(wireFabricCreateGate({ darkFactory }));
  fabric.setDispatcher(wireFabricDispatcher({ darkFactory, sessions }));
  fabric.setRunProbe(wireFabricRunProbe({ darkFactory, sessions }));
  darkFactory.setContractSource((target) => fabric.contractFor(target));
  const { mc, media, accessWatch, player, browser, devices, team, swarm, automations, automationActions, darkTriggers, externalJobs, ghTokenFile, hostMetrics, netzSammler, aimetrics, inference, scan, transcript, conversations } = v;
  return await createHubApp({
    access,
    accessProposals,
    accessWatch: accessWatch ?? disabled("accessWatch"),
    session: sessions,
    operations: operations,
    sessionAuth: wireSessionAuth(identity.tokens),
    browser,
    devices,
    player: player.player ?? disabled("player"),
    tokens: identity.tokens,
    registry,
    // EPIC-P36 / ADR-0055: Review-Notizen — Journal+Snapshot unter dataDir/reviews.
    reviews: wireReviews({ dataDir: resolve(dataDir, "reviews") }),
    // EPIC-P46 / ADR-0058 §9: Freigaben für Diagnose-Prüfer, die Projektcode starten.
    diagnostics: wireDiagnostics(db),
    // EPIC-P37 / ADR-0056: Forge (GitLab) — Kommando aus der Config (E2E: Stub);
    // tokenFile-Fehler failen laut beim Boot, nie still.
    forge: wireForge({ dataRoot: dataDir, gitlab: config.forge.gitlab }),
    ...(config.forge.gitlab.host ? { forgeGitlabHost: config.forge.gitlab.host } : {}),
    auth: {
      tokens: identity.tokens,
      enforceTailnetIdentity: config.server.enforceTailnetIdentity,
    },
    ...(config.server.pwaDir ? { pwaDir: resolve(config.server.pwaDir) } : {}),
    projectRoots: config.projectRoots.map((root) => resolve(root)),
    projectIgnore: config.projectIgnore,
    actions: config.actions,
    automationActions,
    // Chat-Fassade WP1: `null` = kein Chat; eingeschaltet wird er hier geprüft (composition/chat.ts).
    chat: config.chat,
    chatEngines,
    loops,
    ...(assistantModel ? { assistantModel } : {}),
    ...(sttConfig ? { stt: sttConfig } : {}),
    sttEngine: v.sttEngine,
    // EPIC-P11 (ADR-0031): the desktop companion's queue — always there; a
    // PC appears once a companion with a `companion:` token reports in.
    desktop: wireDesktop(db),
    media: media ? { media, ytDlp: mc.ytDlp, capabilities: { stt: Boolean(config.stt), summary: Boolean(assistantModel), vision: Boolean(mc.vision) } } : disabled("media"),
    approvals,
    attachments,
    settings,
    vault,
    // EPIC-P106 T106.41 PR2: mainSync nur HubAppDeps (Feature-Fabrik), nicht RouteDeps.
    mainSync: mainSyncService,
    push,
    dataDir,
    workerRunnerKind: runner.kind,
    store,
    metrics,
    db, startedAt,
    // T2.5: always real and reachable, same reasoning as `approvals` above — see HubConfig.webauthn's doc
    // comment for why the shipped rpId/origin defaults only work for local dev. ADR-0150: dazu jeder
    // Zugangsweg aus server.accessPaths, je Adresse ein Passkey.
    webauthn: wireWebAuthn(identity.webauthn, config.webauthn, config.server.accessPaths),
    discoverySources: discovery.sources,
    claudeLive: discovery.claudeLive,
    hostId: config.hostId ?? toHostId(hostname()),
    hostLabel: config.hostLabel ?? hostname(),
    fleet: fleetApi,
    automations,
    darkFactory,
    darkTriggers,
    fabric,
    externalJobs,
    reportServices: config.reportServices,
    forgeTokens: {
      ...(ghTokenFile ? { githubTokenFile: ghTokenFile } : {}),
    },
    swarm,
    teamPairing: team.pairingService ?? disabled("teamPairing"),
    aimetrics: aimetrics ?? disabled("aimetrics"),
    ...(aimetrics ? { aimetricsMergePeers: config.aiMetrics?.mergePeers !== false } : {}),
    hostMetrics: hostMetrics ?? disabled("hostMetrics"),
    hostMetricsMergePeers: config.hostMetrics.mergePeers,
    accountQuota: wireAccountQuota(config.accountQuota),
    // EPIC-P110 (ADR-0154, ADR-0173): Netz-Zustand über dieselben Messwerte und die Abzüge der Hosts.
    netz: wireNetz({ config, dataDir, hostMetrics: hostMetrics ?? null, db, sammler: netzSammler, peers: fleetApi, melden: (draft) => void sessions.pushHubNotification(draft), warteschlange: { approvals, operations, logger: createJsonLogger({ fields: { service: "netz" } }) } }),
    inference: inference ?? disabled("inference"),
    scan: scan ?? disabled("scan"),
    inferenzPforte: config.inference?.gate && inferenzPforte ? inferenzPforte : disabled("inferenzPforte"),
    search: { transcript, conversations },
    nearby: s.nearby,
    // Von der App-Fabrik selbst verdrahtet (knowledge aus settings/approvals/operations) bzw. ohne Projekt-Freigaben.
    knowledge: disabled("knowledge"),
    trust: disabled("trust"),
    // EPIC-P56 T56.3: Statistik-Rollup — hält die Fakten-Caches frisch und
    // liest sie für die Statistik-Seite (Journal bleibt Wahrheit, K7).
    statistics: wireStatistics(db, sessions, swarm),
    terminals: wireTerminals(config),
  });

}
