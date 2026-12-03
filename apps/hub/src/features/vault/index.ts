import type { FastifyInstance, FastifyRequest } from "fastify";
import type { VaultApi, VaultEnvironment, VaultRootRepository } from "./application/ports.ts";
import type { VaultFeatureConfig } from "./config.ts";
import { VaultStore } from "./infrastructure/vault-store.ts";
import { registerVaultRoutes } from "./presentation/routes.ts";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface VaultDeps {
  root: VaultRootRepository;
  env: VaultEnvironment;
  config: VaultFeatureConfig;
}

export interface VaultFeature {
  api: VaultApi;
  registerRoutes(app: FastifyInstance, opts: { callerLabel(req: FastifyRequest): string | null }): void;
}

export function createVaultFeature(deps: VaultDeps): VaultFeature {
  void deps.config;
  const api = new VaultStore({ root: deps.root, env: deps.env });
  return {
    api,
    registerRoutes(app, opts) {
      registerVaultRoutes(app, api, opts);
    },
  };
}

export type { VaultApi, VaultEnvironment, VaultRootRepository } from "./application/ports.ts";
export type { VaultFeatureConfig } from "./config.ts";
export { VaultFeatureConfigSchema } from "./config.ts";
export { VaultError } from "./domain/vault-error.ts";
export { migrateVault, type VaultDb } from "./infrastructure/migrate.ts";
export {
  SqliteVaultRootRepository,
  type LegacySettingsMirror,
} from "./infrastructure/sqlite-root-repository.ts";
