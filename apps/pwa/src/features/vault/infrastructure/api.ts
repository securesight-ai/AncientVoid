import type {
  FileMeta,
  VaultBrowse,
  VaultFile,
  VaultListing,
  VaultRead,
  VaultState,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { VaultClient } from "../application/ports.ts";

/** Feature-eigene Vault-HTTP-Methoden (aus shared/api.ts herausgelöst, T101.15). */
export function createVaultHttpClient({ api }: Http): VaultClient {
  return {
    state: () => api<VaultState>("/api/vault/state"),
    browse: (path) =>
      api<VaultBrowse>(`/api/vault/browse${path ? `?path=${encodeURIComponent(path)}` : ""}`),
    setRoot: (path) =>
      api<VaultState>("/api/vault/root", { method: "PUT", body: JSON.stringify({ path }) }),
    files: () => api<VaultListing>("/api/vault/files"),
    create: (name) =>
      api<VaultFile>("/api/vault/files", { method: "POST", body: JSON.stringify({ name }) }),
    read: (path) => api<VaultRead>(`/api/vault/file?path=${encodeURIComponent(path)}`),
    save: (path, text, rev) =>
      api<VaultRead>(`/api/vault/file?path=${encodeURIComponent(path)}&rev=${rev}`, {
        method: "PUT",
        body: JSON.stringify({ text }),
      }),
    fileMeta: (path) =>
      api<FileMeta>(`/api/code/meta?vault=1&path=${encodeURIComponent(path)}`),
  };
}
