/** EPIC-P106 T106.43: verdrahtet `diagnostics`. `code` wohnt noch in core — die Composition reicht
 *  den Blick darauf durch, das Feature selbst importiert core nicht (EPIC-P101 §3.9 D1). */
import { languageOf, resolveFile } from "@ancientvoid/core";
import type { DiagnosticsApi } from "../features/diagnostics/application/api.ts";
import type { TrustDb } from "../features/diagnostics/application/ports.ts";
import { createDiagnosticsFeature } from "../features/diagnostics/index.ts";

export function wireDiagnostics(db: TrustDb): DiagnosticsApi {
  return createDiagnosticsFeature({ code: { languageOf, resolveFile }, db });
}
