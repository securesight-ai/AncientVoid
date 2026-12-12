/**
 * EPIC-P106 T106.57 — Composition-Bindung für code (ADR-0020, ADR-0146).
 *
 * Die Code-Fläche hat keine eigenen Häfen: sie **liefert** Dateifunktionen. Dieser
 * Ordner ist die einzige Stelle, die die Fläche als Ganzes anfasst; `artifacts` und
 * `diagnostics` nennen weiterhin nur ihre eigenen Ports (application/ports.ts) und
 * bekommen die Funktionen hier durchgereicht. Die Fläche selbst bindet ihren
 * Pfad-Schutz über `createCodeFeature({ projectRoots, io })` (P101 D4).
 */
import { fileMeta, languageOf, mimeOf, resolveFile } from "../features/code/index.ts";

/** Der Arbeitsordner-Blick, den `artifacts` und `diagnostics` in ihren Ports spiegeln. */
export const codeSurface = { resolveFile, fileMeta, mimeOf, languageOf };
