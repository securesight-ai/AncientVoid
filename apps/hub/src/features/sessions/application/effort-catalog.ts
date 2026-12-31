/**
 * EPIC-P122 / ADR-0158 — welche Effort-Stufe ein Modell im Katalog des Adapters anbietet.
 * Der Vertrag (`refuseSpec`, `refuseSteer`) prüft nur die Form; die Frage „kennt dieses Modell die
 * Stufe“ beantwortet der Katalog, deshalb steht sie im Hub — vor jedem Spawn.
 */
import { effortsFor, nearestEffort, type Adapter, type ModelOption, type SessionRecord, type SteerInput } from "@ancientvoid/contracts";

type Configure = Extract<SteerInput, { kind: "configure" }>;

async function catalogOf(adapter: Pick<Adapter, "id" | "models">, effort: string): Promise<readonly ModelOption[] | string> {
  try {
    return (await adapter.models?.()) ?? [];
  } catch {
    return `${adapter.id}: Der Modell-Katalog ist nicht lesbar — die Effort-Stufe „${effort}“ lässt sich nicht prüfen, nichts wurde geändert.`;
  }
}

/** null = die Stufe ist erlaubt; sonst der Grund in Worten. `model` null = Modell des Anbieters (Standard). */
export async function refuseEffort(adapter: Pick<Adapter, "id" | "models">, model: string | null, effort: string): Promise<string | null> {
  const catalog = await catalogOf(adapter, effort);
  if (typeof catalog === "string") return catalog;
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
 * `configure` so, wie es gelten soll — oder der Grund, warum nicht. Eine ausdrücklich gewählte Stufe muss das Modell haben;
 * `null` stellt auf den Standard zurück und braucht keine Prüfung. Wechselt nur das Modell, rückt die gesetzte Stufe auf die
 * nächste, die es hat (Nachtrag 31.12.2026): Wer ein Modell wählt, soll nicht an einer Stufe scheitern, die er dort nie wählen konnte.
 */
export async function fitConfigureEffort(
  adapter: Pick<Adapter, "id" | "models"> | undefined,
  record: Pick<SessionRecord, "model" | "effort">,
  input: Configure,
): Promise<Configure | string> {
  if (!adapter) return input;
  if (input.effort) return (await refuseEffort(adapter, input.model ?? record.model, input.effort)) ?? input;
  if (input.effort === null || input.model === undefined || !record.effort) return input;
  const catalog = await catalogOf(adapter, record.effort);
  if (typeof catalog === "string") return catalog;
  const effort = nearestEffort(effortsFor(catalog, input.model), record.effort);
  return effort === record.effort ? input : { ...input, effort };
}
