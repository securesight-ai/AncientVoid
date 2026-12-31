import { readFileSync } from "node:fs";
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
 * `gemessen` enthält, was pis Modelldatei nennt oder eine **laufende** Sitzung bei pi abgefragt hat (`get_available_thinking_levels`).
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
/** Alle Stufen, die pi kennt, schwächste zuerst. */
const ALLE_STUFEN = [...GRUNDSTUFEN, "xhigh", "max"] as const;
/** pi-Hausstandard (`DEFAULT_THINKING_LEVEL`), nur zur Anzeige und zum Zurücksetzen. */
export const HAUSSTUFE = "medium";

/** Stufen, die ein Modell laut seiner Zeile in der pi-Liste anbieten kann. */
export function stufenFuerModell(eintrag: { thinking?: boolean }): readonly string[] {
  return eintrag.thinking === true ? GRUNDSTUFEN : [];
}

/** Die Stufe für „Standard“: hat das Modell den Hausstandard nicht, die nächststärkere, sonst die nächstschwächere — wie pis `clampThinkingLevel`. */
export function hausstufeFuer(stufen: readonly string[]): string | null {
  const ab = ALLE_STUFEN.indexOf(HAUSSTUFE);
  return [...ALLE_STUFEN.slice(ab), ...ALLE_STUFEN.slice(0, ab).reverse()].find((s) => stufen.includes(s)) ?? null;
}

/**
 * sim/P0082: Stufen je Modell (`provider/id`) aus pis `models.json`, nach derselben Regel wie `getSupportedThinkingLevels`:
 * `null` streicht eine Stufe, `xhigh` und `max` brauchen eine Zuordnung. So stimmt die Auswahl schon vor der ersten Sitzung.
 * Fehlt die Datei oder ist sie unlesbar, bleibt die Karte leer und die Grundmenge gilt.
 */
export function stufenAusModelldatei(pfad: string): Map<string, readonly string[]> {
  const karte = new Map<string, readonly string[]>();
  let anbieter: unknown;
  try {
    anbieter = (JSON.parse(readFileSync(pfad, "utf8")) as { providers?: unknown } | null)?.providers;
  } catch {
    return karte;
  }
  for (const [name, eintrag] of Object.entries((anbieter ?? {}) as Record<string, { models?: unknown } | null>)) {
    if (!Array.isArray(eintrag?.models)) continue;
    for (const modell of eintrag.models as ({ id?: unknown; reasoning?: unknown; thinkingLevelMap?: Record<string, unknown> | null } | null)[]) {
      if (typeof modell?.id !== "string" || modell.reasoning !== true) continue;
      const zuordnung = modell.thinkingLevelMap ?? {};
      karte.set(`${name}/${modell.id}`, ALLE_STUFEN.filter((s) => zuordnung[s] !== null && ((s !== "xhigh" && s !== "max") || zuordnung[s] !== undefined)));
    }
  }
  return karte;
}

/** Die Stufen, die pi in seiner Antwort nennt; eine Antwort ohne Liste ist eine ohne Stufen. */
export function stufenAusAntwort(datensatz: unknown): string[] {
  const stufen = (datensatz as { levels?: unknown } | undefined)?.levels;
  return Array.isArray(stufen) ? stufen.filter((s): s is string => typeof s === "string" && s !== "") : [];
}
