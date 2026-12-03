import type {
  FileMeta,
  VaultBrowse,
  VaultFile,
  VaultListing,
  VaultRead,
  VaultState,
} from "@ancientvoid/contracts";

/** Port: Hub-Vault-HTTP (presentation nutzt ihn über das Frame, nicht über infrastructure/). */
export interface VaultClient {
  state(): Promise<VaultState>;
  browse(path?: string): Promise<VaultBrowse>;
  setRoot(path: string): Promise<VaultState>;
  files(): Promise<VaultListing>;
  create(name: string): Promise<VaultFile>;
  read(path: string): Promise<VaultRead>;
  save(path: string, text: string, rev: string): Promise<VaultRead>;
  /** Metadaten einer Vault-Datei (family text/binary) — früher hubApi.codeMeta("vault=1", …). */
  fileMeta(path: string): Promise<FileMeta>;
}
