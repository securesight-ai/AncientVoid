/**
 * EPIC-P106 T106.43 / T106.57 / EPIC-P112 T112.43 / T112.129: verdrahtet `diagnostics`.
 * Der Arbeitsordner-Blick kommt aus der Hub-Fläche `code`; node:* hinter DiagnosticsIo; process.env nur hier.
 */
import { codeSurface } from "./code.ts";
import type { DiagnosticsApi } from "../features/diagnostics/application/api.ts";
import type { TrustDb } from "../features/diagnostics/application/ports.ts";
import { SettingsStore } from "../features/sessions/infrastructure/settings-store.ts";
import { createDiagnosticsFeature, defaultDiagnosticsIo } from "../features/diagnostics/index.ts";

export function wireDiagnostics(db: TrustDb): DiagnosticsApi {
  return createDiagnosticsFeature({
    code: { languageOf: codeSurface.languageOf, resolveFile: codeSurface.resolveFile },
    db,
    settings: new SettingsStore(db),
    io: defaultDiagnosticsIo(),
    env: process.env,
  });
}
