/**
 * EPIC-P106 T106.71: der schmale Hafen des Verbindungs-Features. Die Einstellungs-Tabelle gehört der
 * Composition (Weg B1, ADR-0146) — das Feature sieht nur `get`/`set` für seine zwei Schlüssel
 * (`connections.voidwarden`, `connections.endpoints`, `models.custom`). Kein Import aus
 * `@ancientvoid/core` in einem Feature (P106 §3.5, G4).
 */
export interface SettingsStore {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}
