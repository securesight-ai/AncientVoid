import type { Adapter } from "@ancientvoid/contracts";

/**
 * ADR-0129 (K7): ein Adapter ohne persistenten Prozess, dessen Lauf auch
 * zwischen zwei Zügen weiterarbeitet (Dark-Lauf wartet auf Review oder CI).
 * Sagt er für eine Session ja, ruft die Recovery `recover()` trotz `idle`.
 * Core-intern — kein Teil des Adapter-Vertrags.
 */
export type ResumableAdapter = Adapter & { resumesWhileIdle?(sessionId: string): Promise<boolean> };
