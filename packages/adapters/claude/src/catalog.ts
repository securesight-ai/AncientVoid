import type { ModelOption } from "@ancientvoid/contracts";

/**
 * EPIC-P122 / ADR-0158 — der eingebaute Modell-Katalog des Claude-Adapters.
 * Quelle: Modellkatalog von Claude Code 2.1.353 (22.12.2026). Die Aliase folgen der neuesten Version
 * ihrer Linie, die festen IDs halten eine Version fest. Bei jedem neuen Modell hier nachziehen
 * (und `adapter.test.ts`) — alles Weitere folgt aus dem Katalog.
 */
const CATALOG: readonly ModelOption[] = [
  { id: "fable", label: "Fable" },
  { id: "opus", label: "Opus" },
  { id: "sonnet", label: "Sonnet" },
  { id: "haiku", label: "Haiku" },
  { id: "claude-fable-5-2", label: "Fable 5.2" },
  { id: "claude-opus-5-6", label: "Opus 5.6" },
  { id: "claude-opus-5-5", label: "Opus 5.5" },
  { id: "claude-sonnet-5-6", label: "Sonnet 5.6" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5" },
  { id: "claude-haiku-5-5", label: "Haiku 5.5" },
];

/** `claude --help` (2.1.353): `--effort <level>` nimmt diese fünf Stufen; die Modelle 5.x kennen alle. */
const EFFORTS: readonly string[] = ["low", "medium", "high", "xhigh", "max"];
/** Was die CLI ohne Wahl nimmt — nur Anzeige, wird nie gesendet. */
const DEFAULT_EFFORT = "medium";

export function claudeCatalog(): ModelOption[] {
  return CATALOG.map((m) => ({ ...m, efforts: EFFORTS, defaultEffort: DEFAULT_EFFORT }));
}

/** `--effort <stufe>` nur bei ausdrücklicher Wahl — ohne Wahl kein Flag (AC-P122-2). */
export function effortArgs(effort: string | null | undefined): string[] {
  return effort ? ["--effort", effort] : [];
}
