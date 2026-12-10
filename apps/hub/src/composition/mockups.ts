/**
 * EPIC-P106 T106.39 — Composition-Bindung für die Mockup-Werkstatt (ADR-0146).
 * Hier und nur hier kennt der Port `MockupsApi` seine Implementierung (Dateiablage, Render, Git-Worktrees).
 * Pfadprüfung aus workspace (T106.41).
 */
import { mockupCommand as runMockupCommand, type MockupIo } from "../../../hubctl/src/mockups.ts";
import { createMockupsFeature, type MockupsApi, type MockupsFeature } from "../features/mockups/index.ts";
import { renderMockupHtml, mockupCsp } from "../features/mockups/infrastructure/render.ts";
import { searchComponents } from "../features/mockups/infrastructure/search.ts";
import { MockupError, decideMockup, listMockups, missingScreenFiles, mockupsDir, readMockup, resolveMockupFile } from "../features/mockups/infrastructure/store.ts";
import { mergeReview, reviewBriefFor, verifyMockup } from "../features/mockups/infrastructure/verify.ts";
import { listMockupWorktrees } from "../features/mockups/infrastructure/worktrees.ts";
import { workspaceProjects } from "./workspace.ts";

const api: MockupsApi = {
  errorOf: (err) => (err instanceof MockupError ? { code: err.code, message: err.message } : null),
  isProjectPathAllowed: workspaceProjects().isProjectPathAllowed,
  list: listMockups,
  worktrees: listMockupWorktrees,
  read: readMockup,
  resolveFile: resolveMockupFile,
  render: renderMockupHtml,
  csp: mockupCsp,
  decide: decideMockup,
  dir: mockupsDir,
  missingScreenFiles,
  verify: (root, id, opts) => verifyMockup(root, id, opts),
  reviewBrief: reviewBriefFor,
  mergeReview,
  searchComponents: (root, input, ctx) => searchComponents(root, input, ctx),
};

/** Composition Root: bindet den Port an die Ablage; `api` bekommt auch `hubctl mockup`. */
export function wireMockups(): MockupsFeature & { api: MockupsApi } {
  return { ...createMockupsFeature({ api }), api };
}

/** Nur für den eingefrorenen hubctl-Test: gebundener Befehl (Produktivcode ruft `wireMockups`, D3). */
export const mockupCommand = (argv: string[], io?: MockupIo): Promise<number> => runMockupCommand(argv, io, api);
