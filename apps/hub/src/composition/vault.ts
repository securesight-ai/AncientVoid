import { homedir } from "node:os";
import type { SettingsStore } from "@ancientvoid/core";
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
      browseRoots: () => [...input.projectRoots, homedir()],
      forbiddenRoot: () => input.dataDir,
      home: () => homedir(),
    },
    config: VaultFeatureConfigSchema.parse({}),
  });
}
