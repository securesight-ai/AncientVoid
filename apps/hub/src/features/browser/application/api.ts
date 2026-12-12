import type { BrowserAction, BrowserPick, BrowserStatus, BrowserTestCase, BrowserTestRun } from "@ancientvoid/contracts";

/**
 * ADR-0059: was die Routen vom Browser-Arbeitsplatz brauchen. Implementierung:
 * infrastructure/browser-service.ts (Playwright), gebunden in composition/browser.ts.
 */
export interface BrowserApi {
  status(sessionId: string): Promise<BrowserStatus>;
  open(sessionId: string, url?: string): Promise<BrowserStatus>;
  act(sessionId: string, action: BrowserAction): Promise<BrowserStatus>;
  frame(sessionId: string): Promise<{ data: Buffer; seq: number } | null>;
  screenshot(sessionId: string, area?: { x: number; y: number; width: number; height: number }): Promise<Buffer | null>;
  pick(sessionId: string, x: number, y: number): Promise<BrowserPick>;
  close(sessionId: string): Promise<void>;
  listTests(sessionId: string): BrowserTestRun[];
  /** PNG-Bytes des Test-Artefakts; null wenn keins. I/O bleibt in infrastructure. */
  artifactBytes(sessionId: string, runId: string): Buffer | null;
  runTest(sessionId: string, test: BrowserTestCase): Promise<BrowserTestRun>;
  abortTest(sessionId: string, runId: string): boolean;
}
