import type {
  FileMeta,
  VaultBrowse,
  VaultFile,
  VaultListing,
  VaultRead,
  VaultState,
} from "@ancientvoid/contracts";
import type { VaultPrefs } from "../domain/prefs.ts";

/** Ungespeicherter Notiztext samt der Revision, auf der er beruht. */
export interface NoteDraft {
  text: string;
  revision: string;
}

/** Port: was nur auf diesem Gerät liegt (T128.6). */
export interface VaultDeviceStore {
  readPrefs(): VaultPrefs;
  writePrefs(prefs: VaultPrefs): void;
  readDraft(root: string, path: string): NoteDraft | null;
  /** False, wenn der Entwurf nicht abgelegt werden konnte. */
  writeDraft(root: string, path: string, draft: NoteDraft | null): boolean;
}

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
