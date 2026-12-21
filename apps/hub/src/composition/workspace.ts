/**
 * EPIC-P106 T106.41 (PR 3/3) — Composition-Bindung für workspace.
 * Hier und nur hier exportiert die Fläche ihre API an andere Composition-Wurzeln.
 * EPIC-P112 T112.21: WorkspaceIo aus infrastructure (node:*).
 */
import {
  createWorkspaceFeature,
  defaultWorkspaceIo,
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

export { defaultWorkspaceIo } from "../features/workspace/index.ts";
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
