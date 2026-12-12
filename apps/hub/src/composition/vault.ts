import { homedir } from "node:os";
import { resolve } from "node:path";
import type { SettingsStore } from "../features/sessions/infrastructure/settings-store.ts";
import {
  createVaultFeature,
  migrateVault,
  SqliteVaultRootRepository,
  VaultFeatureConfigSchema,
  type VaultDb,
  type VaultFeature,
} from "../features/vault/index.ts";

export interface WireVaultInput {
  db: VaultDb;
  dataDir: string;
  /** Rohe Angaben aus der Konfiguration; aufgelöst wird hier, in der Composition. */
  projectRoots: readonly string[];
  /** Dual-Write für code.routes `vault=1` (Legacy-Key in config). */
  settings: SettingsStore | null;
}

/** Composition Root: bindet Ports an Implementierungen (Epic §3.8). */
export function wireVault(input: WireVaultInput): VaultFeature {
  migrateVault(input.db);
  const root = new SqliteVaultRootRepository(input.db, input.settings);
  return createVaultFeature({
    root,
    env: {
      browseRoots: () => [...input.projectRoots.map((root) => resolve(root)), homedir()],
      forbiddenRoot: () => input.dataDir,
      home: () => homedir(),
    },
    config: VaultFeatureConfigSchema.parse({}),
  });
}
