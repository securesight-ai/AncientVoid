import { VAULT_NAME_PATTERN } from "@ancientvoid/contracts";

/** Pfad liegt in root oder ist root selbst (posix/Unix-Trennzeichen als Parameter). */
export function isInside(root: string, path: string, sep: string): boolean {
  return path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);
}

/** Relativer Vault-Pfad: kein Absolut, kein `..`, kein leeres Segment. */
export function isSafeRelPath(rel: string): boolean {
  return !(rel.startsWith("/") || rel.split("/").some((p) => p === ".." || p === ""));
}

export function isEditableName(name: string): boolean {
  return /\.(md|mdx)$/i.test(name);
}

export function isValidNoteName(name: string): boolean {
  return VAULT_NAME_PATTERN.test(name);
}

export function isGitPath(path: string, sep: string): boolean {
  return path.includes(`${sep}.git${sep}`) || path.endsWith(`${sep}.git`) || path.split(sep).pop() === ".git";
}
