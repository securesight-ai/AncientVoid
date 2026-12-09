/** EPIC-P106 T106.43 / T106.57: verdrahtet `diagnostics`. Der Arbeitsordner-Blick kommt aus
 *  der Hub-Fläche `code`; die Composition reicht ihn durch, das Feature nennt nur seinen Port. */
import { codeSurface } from "./code.ts";
import type { DiagnosticsApi } from "../features/diagnostics/application/api.ts";
import type { TrustDb } from "../features/diagnostics/application/ports.ts";
import { createDiagnosticsFeature } from "../features/diagnostics/index.ts";

export function wireDiagnostics(db: TrustDb): DiagnosticsApi {
  return createDiagnosticsFeature({ code: { languageOf: codeSurface.languageOf, resolveFile: codeSurface.resolveFile }, db });
}
