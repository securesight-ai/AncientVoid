import type { ListedModel } from "@ancientvoid/models";
import type { ModelOption } from "@ancientvoid/contracts";

/**
 * Welche Denkaufwand-Stufen pi anbietet — nachgesehen in der installierten pi-Fassung
 * (`@earendil-works/pi-coding-agent`, dist/cli.js, 29.12.2026) und an `pi --help`:
 *
 * - `pi --help`: `--thinking <level>` nennt `off, minimal, low, medium, high, xhigh, max`.
 * - pi selbst filtert je Modell (`getSupportedThinkingLevels`): ohne `reasoning` bleibt nur
 *   `off`; mit `reasoning` sind es alle Stufen, wobei `xhigh` und `max` eine ausdrückliche
 *   Zuordnung in `~/.pi/agent/models.json` (`thinkingLevelMap`) verlangen und eine Zuordnung zu
 *   `null` die Stufe streicht.
 * - Hausstandard ist `medium` (`DEFAULT_THINKING_LEVEL`).
 *
 * Diese Datei nennt die Grundmenge; was das laufende Modell tatsächlich annimmt, fragt der
 * Adapter im Gespräch bei pi ab (`get_available_thinking_levels`) und setzt nur, was pi nennt.
 * Ein Modell, dessen Zeile in `pi --list-models` kein Denken meldet, bietet nichts an.
 */
/**
 * pi-Zeile → Katalogeintrag: Stufen nur für Modelle, die denken; Bildfähigkeit nur, wenn pi sie meldet.
 * `gemessen` enthält, was eine **laufende** Sitzung bei pi abgefragt hat (`get_available_thinking_levels`).
 * Gemessene Stufen gewinnen immer: pi schließt Stufen je Modell aus (im Messlauf vom 29.12. waren es
 * `minimal`, `high` und `max` bei `strata/qwen3.8-flash-next-iq3_s`) und klemmt eine nicht angebotene
 * Stufe sonst still auf die nächste vorhandene — die Auswahl darf also nichts zeigen, was pi nicht annimmt.
 */
export function modellOptionen(
  liste: readonly ListedModel[],
  gemessen?: ReadonlyMap<string, readonly string[]>,
): ModelOption[] {
  return liste.map((m) => {
    const gemessenStufen = gemessen?.get(m.id) ?? [];
    const stufen = gemessenStufen.length > 0 ? gemessenStufen : stufenFuerModell(m);
    const haus = stufen.length > 0 ? hausstufeFuer(stufen) : null;
    // Gemessene Stufen können den Hausstandard `medium` ausschließen; dann zeigt die Auswahl keine Stufe.
    const standard = gemessenStufen.length > 0 && !gemessenStufen.includes(HAUSSTUFE) ? null : haus;
    return {
      id: m.id,
      ...(m.label ? { label: m.label } : {}),
      ...(stufen.length > 0 ? { efforts: [...stufen] } : {}),
      ...(standard ? { defaultEffort: standard } : {}),
      ...(m.images !== undefined ? { images: m.images } : {}),
    };
  });
}

const GRUNDSTUFEN = ["off", "minimal", "low", "medium", "high"] as const;
/** pi-Hausstandard (`DEFAULT_THINKING_LEVEL`), nur zur Anzeige und zum Zurücksetzen. */
export const HAUSSTUFE = "medium";

/** Stufen, die ein Modell laut seiner Zeile in der pi-Liste anbieten kann. */
export function stufenFuerModell(eintrag: { thinking?: boolean }): readonly string[] {
  return eintrag.thinking === true ? GRUNDSTUFEN : [];
}

/** Die Stufe, die pi ohne Wunsch nimmt — nur wenn dieses Modell sie hat. */
export function hausstufeFuer(stufen: readonly string[]): string | null {
  return stufen.includes(HAUSSTUFE) ? HAUSSTUFE : (stufen[0] ?? null);
}

/** Die Stufen, die pi in seiner Antwort nennt; eine Antwort ohne Liste ist eine ohne Stufen. */
export function stufenAusAntwort(datensatz: unknown): string[] {
  const stufen = (datensatz as { levels?: unknown } | undefined)?.levels;
  return Array.isArray(stufen) ? stufen.filter((s): s is string => typeof s === "string" && s !== "") : [];
}
