import type {
  VaultBrowse,
  VaultFile,
  VaultListing,
  VaultRead,
  VaultState,
} from "@ancientvoid/contracts";

/** Persistenz des gewählten Vault-Roots (eigene Tabelle). */
export interface VaultRootRepository {
  getRoot(): string | null;
  setRoot(path: string | null): void;
}

/** Umgebung: Startpunkte, verbotenes dataDir, Home. */
export interface VaultEnvironment {
  browseRoots(): string[];
  forbiddenRoot(): string | null;
  home(): string;
}

/** Öffentliche Anwendungs-API des Vault-Features. */
export interface VaultApi {
  state(): VaultState;
  setRoot(path: string): Promise<VaultState>;
  browse(path: string | null): Promise<VaultBrowse>;
  list(): Promise<VaultListing>;
  create(name: string): Promise<VaultFile>;
  read(path: string): Promise<VaultRead>;
  write(path: string, text: string, revision: string): Promise<VaultRead>;
}
