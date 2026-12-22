/**
 * EPIC-P122 / ADR-0158 — welche Effort-Stufe ein Modell im Katalog des Adapters anbietet.
 * Der Vertrag (`refuseSpec`, `refuseSteer`) prüft nur die Form; die Frage „kennt dieses Modell die
 * Stufe“ beantwortet der Katalog, deshalb steht sie im Hub — vor jedem Spawn.
 */
import { effortsFor, type Adapter, type ModelOption, type SessionRecord, type SteerInput } from "@ancientvoid/contracts";

/** null = die Stufe ist erlaubt; sonst der Grund in Worten. `model` null = Modell des Anbieters (Standard). */
export async function refuseEffort(adapter: Pick<Adapter, "id" | "models">, model: string | null, effort: string): Promise<string | null> {
  let catalog: readonly ModelOption[];
  try {
    catalog = (await adapter.models?.()) ?? [];
  } catch {
    return `${adapter.id}: Der Modell-Katalog ist nicht lesbar — die Effort-Stufe „${effort}“ lässt sich nicht prüfen, nichts wurde geändert.`;
  }
  const levels = new Set(effortsFor(catalog, model));
  if (levels.size === 0) {
    return model === null
      ? `${adapter.id}: Der Katalog nennt keine Effort-Stufen.`
      : `${adapter.id}: Das Modell „${model}“ hat keine wählbare Effort-Stufe.`;
  }
  return levels.has(effort)
    ? null
    : `${adapter.id}: ${model === null ? "Der Katalog" : `Das Modell „${model}“`} kennt die Effort-Stufe „${effort}“ nicht (${[...levels].join(", ")}).`;
}

/**
 * `configure`: Stufe und Modell müssen zusammenpassen — auch wenn nur das Modell wechselt und eine Stufe
 * schon steht. `effort: null` stellt auf den Standard zurück und braucht keine Prüfung.
 */
export async function refuseConfigureEffort(
  adapter: Pick<Adapter, "id" | "models"> | undefined,
  record: Pick<SessionRecord, "model" | "effort">,
  input: Extract<SteerInput, { kind: "configure" }>,
): Promise<string | null> {
  const effort = input.effort === undefined ? record.effort : input.effort;
  if (!effort || !adapter) return null;
  return refuseEffort(adapter, input.model ?? record.model, effort);
}
