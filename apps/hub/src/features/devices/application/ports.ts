/** EPIC-P42 (ADR-0067), EPIC-P106 T106.35: Ports der Android-Testgeräte. */

/** Ausführungsnähte: echter Prozess in Produktion, Fake in Tests. stdin für Rückfragen (Lizenzen, AVD-Profil). */
export interface DeviceExec {
  run(argv: string[], opts: { timeoutMs: number; env?: Record<string, string>; stdin?: string }): Promise<{ code: number; stdout: Buffer; stderr: string }>;
  spawnDetached(argv: string[], opts: { env: Record<string, string>; logFile: string }): { pid: number };
  ownedAlive(pid: number, marker: string): Promise<boolean>;
  kill(pid: number, signal: "SIGTERM" | "SIGKILL"): Promise<void>;
  exited(pid: number): Promise<boolean>;
}
