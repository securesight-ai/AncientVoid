import type { ChatCapabilities, ChatProfileView } from "@ancientvoid/contracts";
import type { EngineConfig } from "./engines.ts";

/**
 * Chat-Fassade WP1 — die Eingangsdaten der Prüfung. Sie stehen im domain, weil domain
 * niemals application importiert (Architekturregel); application nimmt sie von hier.
 */
export interface ChatConfig {
  enabled: boolean;
  adapter?: string | undefined;
  project?: string | undefined;
  /** `null` oder fehlen = Standardmodell des Adapters. */
  model?: string | null | undefined;
  /** Installationsspezifische Logquellen; der Hub misst daraus, statt Startzeiten zu raten. */
  startupMetrics?: { sources: readonly ChatStartupLogSource[] } | null | undefined;
  /** ADR-0199: die lokalen Modelle, zwischen denen der Chat umschaltet, und die Harnesse, die darauf laufen. */
  engines?: { adapters: readonly string[]; list: readonly EngineConfig[] } | null | undefined;
}

/** Konfiguration einer Installation, nicht ein Modellname: aus welcher Logdatei Starts abgelesen werden. */
interface ChatStartupLogSource {
  id: string;
  adapter: string;
  path: string;
  start: string;
  ready: string;
  engine?: string | undefined;
  model?: string | undefined;
  maxAgeHours?: number | undefined;
}

/** Die brauchte Sicht auf einen registrierten Adapter (Capabilities + Standardmodell). */
export interface ChatAdapterInfo {
  id: string;
  followUp: boolean;
  interrupt: boolean;
  images: boolean;
  files: boolean;
  /** Das Modell, das dieser Adapter ohne Wahl nimmt; `null` = unbekannt. */
  defaultModel: string | null;
}

export interface ChatCheckInput {
  /** `null` oder `undefined` = kein `chat`-Feld — in der Datei oder in handgebauten Deps eines Tests. */
  config: ChatConfig | null | undefined;
  adapters: readonly ChatAdapterInfo[];
  projectRoots: readonly string[];
  /** Von der Composition ermittelt (Infrastruktur prüft `.git`), nie hier. */
  projectIsGit: boolean;
}

/**
 * Chat-Fassade WP1 (Regeln, rein und damit ohne Hub testbar):
 * Was darf die Chat-Oberfläche anbieten, und warum nicht?
 *
 * Aus ist ein echter Zustand und liefert `{ enabled: false }`. Ist der Chat
 * eingeschaltet, muss alles passen — sonst startet der Hub gar nicht erst mit einem
 * Chat, der später ins Leere läuft (Fail-loud statt kaputter Oberfläche).
 */
function pathInsideRoots(roots: readonly string[], project: string): boolean {
  const clean = (p: string): string => p.replace(/\/+$/, "");
  const target = clean(project);
  return roots.some((root) => {
    const base = clean(root);
    return base !== "" && (target === base || target.startsWith(`${base}/`));
  });
}

function capabilitiesOf(adapter: ChatAdapterInfo): ChatCapabilities {
  return {
    followUp: adapter.followUp,
    interrupt: adapter.interrupt,
    images: adapter.images,
    files: adapter.files,
  };
}

/** Ein Einschalt-Fehler ist immer eine Aussage über `hub.config.json`. */
export function checkChat(input: ChatCheckInput): { ok: true; profile: ChatProfileView } | { ok: false; reason: string } {
  const config = input.config;
  // Kein Feld ist derselbe ehrliche Zustand wie „aus“: handgebaute Deps (Tests, andere
  // Programme) kennen `chat` womöglich gar nicht — das darf den Hub nicht umbringen.
  if (!config || !config.enabled) return { ok: true, profile: { enabled: false } };

  const adapterId = config.adapter ?? "";
  if (adapterId === "") return { ok: false, reason: "chat.adapter fehlt — der Chat braucht einen registrierten Adapter" };

  const adapter = input.adapters.find((entry) => entry.id === adapterId);
  if (!adapter) {
    const known = input.adapters.map((entry) => entry.id).join(", ") || "(keine)";
    return { ok: false, reason: `chat.adapter "${adapterId}" ist nicht registriert — registriert: ${known}` };
  }
  if (!adapter.followUp) {
    return { ok: false, reason: `chat.adapter "${adapterId}" nimmt keine Folgefragen an — für einen Chat ungeeignet` };
  }

  const project = config.project ?? "";
  if (project === "") return { ok: false, reason: "chat.project fehlt — der Chat braucht einen eigenen Arbeitsordner" };
  if (!pathInsideRoots(input.projectRoots, project)) {
    return { ok: false, reason: `chat.project "${project}" liegt außerhalb von projectRoots (${input.projectRoots.join(", ")})` };
  }
  if (!input.projectIsGit) {
    return { ok: false, reason: `chat.project "${project}" ist kein Git-Ordner — der Chat arbeitet isoliert im Worktree und braucht .git` };
  }

  return {
    ok: true,
    profile: {
      enabled: true,
      adapter: adapterId,
      project,
      model: config.model ?? adapter.defaultModel,
      workspaceMode: "worktree",
      capabilities: capabilitiesOf(adapter),
    },
  };
}
