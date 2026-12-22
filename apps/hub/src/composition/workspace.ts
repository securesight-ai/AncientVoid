/**
 * EPIC-P106 T106.41 (PR 3/3) — Composition-Bindung für workspace.
 * Hier und nur hier exportiert die Fläche ihre API an andere Composition-Wurzeln.
 * EPIC-P112 T112.21: WorkspaceIo aus infrastructure (node:*).
 * EPIC-P112 T112.133: process.env wird hier gebunden — das Feature liest selbst keine Umgebung.
 */
import {
  createWorkspaceFeature,
  createNodeWorkspaceIo,
  MainSyncSettingsService,
  type MainSyncKV,
  type WorkspaceFeature,
  type WorkspaceIo,
  type WorkspaceProjectsApi,
} from "../features/workspace/index.ts";

export interface WireWorkspaceInput {
  /** Injizierter Service (Tests / createHubApp); schlägt settings. */
  mainSync?: MainSyncSettingsService | null;
  /** Production: SettingsStore → neuer MainSyncSettingsService. */
  settings?: MainSyncKV | null;
  /** Tests können den Port überschreiben; Production: defaultWorkspaceIo(). */
  io?: WorkspaceIo;
}

/**
 * Produktions-I/O: die Node-Implementierung mit der Umgebung dieses Prozesses.
 * Die einzige Stelle, die für workspace `process.env` liest (T112.133);
 * Tests bauen `createNodeWorkspaceIo(env)` mit eigener Umgebung.
 */
export function defaultWorkspaceIo(): WorkspaceIo {
  return createNodeWorkspaceIo(process.env);
}

/** Composition Root: Main-Sync aus Injection oder Settings; ohne beides → 501. */
export function wireWorkspace(input: WireWorkspaceInput = {}): WorkspaceFeature {
  let mainSync: MainSyncSettingsService | null;
  if (input.mainSync !== undefined) {
    mainSync = input.mainSync;
  } else if (input.settings) {
    mainSync = new MainSyncSettingsService(input.settings);
  } else {
    mainSync = null;
  }
  return createWorkspaceFeature({ mainSync, io: input.io ?? defaultWorkspaceIo() });
}

/** Kurzform: gebundene Projekt-API (Pfadprüfung, Discovery, Anlegen). */
export function workspaceProjects(): WorkspaceProjectsApi {
  return wireWorkspace().api;
}

export {
  MainSyncSettingsService,
  MainSyncScheduler,
  WorktreeManager,
  projectTarget,
  pruneScratch,
  pruneWorktrees,
  scanScratch,
  scanWorktrees,
} from "../features/workspace/index.ts";
