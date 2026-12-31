/**
 * Chat-Fassade WP1 — Composition bindet das `chat`-Feature an Config und Adapterverzeichnis.
 *
 * Beim Start entschieden, nie im Request: Der Chat bekommt nur ein Profil, wenn Adapter,
 * Projekt und Git-Ordner wirklich passen. Passt etwas nicht, startet der Hub nicht und die
 * Meldung nennt den Grund in einem Satz — ein halb eingerichteter Chat wäre schlimmer.
 */
import {
  checkChat,
  createChatEngines,
  createChatFeature,
  isGitRepo,
  registerChatEngineRoutes,
  systemdHost,
  type ChatAdapterInfo,
  type ChatConfig,
  type ChatEngines,
  type ChatFeature,
} from "../features/chat/index.ts";
import type { VerdichtungsDb, VerdichtungsQuellen } from "../features/chat/infrastructure/verdichtungs-laeufe.ts";
import type { AdapterRegistry } from "./adapter-registry.ts";
import type { HubLogger } from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { registerUnavailableRoutes, UNAVAILABLE_ROUTES } from "./disabled/unavailable-routes.ts";

export interface WireChatInput {
  /** `chat` aus `hub.config.json`; `null` = nicht eingerichtet. */
  config: ChatConfig | null;
  projectRoots: readonly string[];
  registry: AdapterRegistry;
  /** Die Hub-Datenbank für die Messtabelle `compaction_runs`. */
  db: VerdichtungsDb;
  /** Die alten Verläufe (Sessions und ihre Journale) zum einmaligen Nachfüllen. */
  verdichtungsQuellen: VerdichtungsQuellen;
}

/** Die Capability-Sicht auf das Adapterverzeichnis — ohne einen Prozess zu starten. */
function chatAdapterInfos(registry: AdapterRegistry): ChatAdapterInfo[] {
  return registry.list().map((entry) => {
    const features = entry.capabilities.features ?? {};
    const model = entry.config?.model;
    return {
      id: entry.id,
      followUp: features.followUp === true,
      interrupt: features.interrupt === true,
      images: features.images === true,
      files: features.files === true,
      defaultModel: typeof model === "string" && model !== "" ? model : null,
    };
  });
}

export function wireChat(input: WireChatInput): ChatFeature {
  const project = input.config?.project ?? "";
  const check = checkChat({
    config: input.config,
    adapters: chatAdapterInfos(input.registry),
    projectRoots: input.projectRoots,
    projectIsGit: input.config?.enabled === true && project !== "" ? isGitRepo(project) : false,
  });
  if (!check.ok) throw new Error(`chat in hub.config.json: ${check.reason}`);
  return createChatFeature({
    profile: check.profile,
    startupSources: input.config?.startupMetrics?.sources ?? [],
    db: input.db,
    verdichtungsQuellen: input.verdichtungsQuellen,
  });
}

/** ADR-0199: entsteht vor den Sessions — ihre Warteschlange fragt, ob gerade ein Modell startet. */
export function wireChatEngines(config: ChatConfig | null, logger: HubLogger): ChatEngines {
  return createChatEngines({
    config: config?.enabled ? (config.engines ?? null) : null,
    host: systemdHost,
    log: (level, msg, fields) => logger[level](msg, fields),
  });
}

export function wireChatEngineRoutes(app: FastifyInstance, engines: ChatEngines | undefined, callerLabel: (req: FastifyRequest) => string | null): void {
  if (engines) registerChatEngineRoutes(app, { engines, callerLabel });
  else registerUnavailableRoutes(app, "Modellwechsel im Chat", UNAVAILABLE_ROUTES.chatEngines);
}
