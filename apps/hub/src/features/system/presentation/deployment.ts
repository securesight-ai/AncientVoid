import type { DeploymentIdentity } from "@ancientvoid/contracts";
import { systemIo } from "../application/io-defaults.ts";
import type { SystemIo } from "../application/ports.ts";

function revision(root: string, io: SystemIo): string | null {
  return io.execGit(root, ["rev-parse", "HEAD"]);
}

function dirty(root: string, io: SystemIo): boolean | null {
  const out = io.execGit(root, ["status", "--porcelain", "--untracked-files=no"]);
  if (out === null) return null;
  return out.length > 0;
}

/**
 * Runtime identity is captured once, not silently changed by a later pull.
 * EPIC-P112 T112.36: git/version.json hinter SystemIo (kein node:* in presentation).
 */
export function deploymentIdentity(root: string, pwaDir?: string, io: SystemIo = systemIo()): () => DeploymentIdentity {
  const runtimeSha = revision(root, io);
  const runtimeDirty = dirty(root, io);
  let checkoutSha = runtimeSha;
  let checkoutDirty = runtimeDirty;
  let checkedAt = 0;
  return () => {
    if (io.now() - checkedAt > 5000) {
      checkoutSha = revision(root, io);
      checkoutDirty = dirty(root, io);
      checkedAt = io.now();
    }
    let pwaSha: string | null = null;
    let builtAt: string | null = null;
    let pwaDirty: boolean | null = null;
    if (pwaDir) {
      try {
        const manifest = JSON.parse(io.readFileUtf8(io.resolve(pwaDir, "version.json"))) as {
          sha?: unknown;
          builtAt?: unknown;
          dirty?: unknown;
        };
        if (typeof manifest.sha === "string" && /^[a-f0-9]{40}$/.test(manifest.sha)) pwaSha = manifest.sha;
        if (typeof manifest.builtAt === "string") builtAt = manifest.builtAt;
        if (typeof manifest.dirty === "boolean") pwaDirty = manifest.dirty;
      } catch {
        /* A missing manifest is explicitly unknown, never a matched build. */
      }
    }
    const known = runtimeSha && checkoutSha && pwaSha && runtimeDirty !== null && checkoutDirty !== null && pwaDirty !== null;
    return {
      runtimeSha,
      checkoutSha,
      pwaSha,
      builtAt,
      runtimeDirty,
      checkoutDirty,
      pwaDirty,
      consistent: known
        ? runtimeSha === checkoutSha && pwaSha === checkoutSha && !runtimeDirty && !checkoutDirty && !pwaDirty
        : null,
    };
  };
}
