/**
 * EPIC-P106 T106.63 — öffentliche API-Typen der Sessions-Fläche.
 * Getrennt von ports.ts, damit die Häfen keinen Zyklus über SessionsService öffnen
 * (check:arch no-circular; Kern-Kette importiert ports bis T106.64 nicht zurück).
 */
export type { SessionsService as SessionsApi } from "./sessions-service.ts";
