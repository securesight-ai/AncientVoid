/**
 * EPIC-P106 M5 — Backend shared/logging (E1, ADR-0146): der Logger aus `core/platform/logger.ts`.
 * T106.65 zieht die Nutzer hierher und löscht die Kern-Kopie.
 */
export { createConsoleLogger, createJsonLogger, redactFields } from "./logger.ts";
