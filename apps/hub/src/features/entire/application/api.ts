/**
 * EPIC-P106 T106.78: öffentliche Fläche der Entire-Brücke (ADR-0132) — die cli ist
 * eine externe, versionierte Abhängigkeit; ohne sie bleibt alles sichtbar
 * „nicht verbunden", nie „0 Trails".
 */
export { EntireService, parseEntireOrigin } from "./service.ts";
