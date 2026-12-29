/**
 * Chat-Fassade WP1 — Composition bindet das `chat`-Feature an Config und Adapterverzeichnis.
 *
 * Beim Start entschieden, nie im Request: Der Chat bekommt nur ein Profil, wenn Adapter,
 * Projekt und Git-Ordner wirklich passen. Passt etwas nicht, startet der Hub nicht und die
 * Meldung nennt den Grund in einem Satz — ein halb eingerichteter Chat wäre schlimmer.
 */
import {
  checkChat,
  createChatFeature,
  isGitRepo,
  type ChatAdapterInfo,
  type ChatConfig,
  type ChatFeature,
} from "../features/chat/index.ts";
import type { VerdichtungsDb, VerdichtungsQuellen } from "../features/chat/infrastructure/verdichtungs-laeufe.ts";
import type { AdapterRegistry } from "./adapter-registry.ts";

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
