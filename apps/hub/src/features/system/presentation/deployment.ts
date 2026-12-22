import type { DeploymentIdentity } from "@ancientvoid/contracts";
import type { SystemIo } from "../application/ports.ts";

/**
 * EPIC-P116: Ein Hub, der aus dem Release-Paket läuft, hat kein `.git`. Das Paket trägt dafür `release.json`
 * (`{ sha, dirty }`, vom Artefaktbau geschrieben) an der Wurzel — nur ein Rückfall, wenn git nichts liefert.
 */
function packaged(root: string, io: SystemIo): { sha: string | null; dirty: boolean | null } {
  try {
    const m = JSON.parse(io.readFileUtf8(io.resolve(root, "release.json"))) as { sha?: unknown; dirty?: unknown };
    return { sha: typeof m.sha === "string" && /^[a-f0-9]{40}$/.test(m.sha) ? m.sha : null, dirty: typeof m.dirty === "boolean" ? m.dirty : null };
  } catch {
    return { sha: null, dirty: null };
  }
}

function revision(root: string, io: SystemIo): string | null {
  return io.execGit(root, ["rev-parse", "HEAD"]) ?? packaged(root, io).sha;
}

function dirty(root: string, io: SystemIo): boolean | null {
  const out = io.execGit(root, ["status", "--porcelain", "--untracked-files=no"]);
  if (out === null) return packaged(root, io).dirty;
  return out.length > 0;
}

/**
 * Runtime identity is captured once, not silently changed by a later pull.
 * EPIC-P112 T112.36: git/version.json hinter SystemIo (kein node:* in presentation).
 */
export function deploymentIdentity(root: string, pwaDir: string | undefined, io: SystemIo): () => DeploymentIdentity {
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
