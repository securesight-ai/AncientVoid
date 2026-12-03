/**
 * EPIC-P101 T101.22 — Ports der Sessions-Presentation.
 * Implementierung übergangsweise SessionsService in @ancientvoid/core.
 */
import type { SessionsService } from "@ancientvoid/core";

/** Öffentliche Sessions-API für HTTP/WS (strukturell SessionsService). */
export type SessionsApi = SessionsService;
