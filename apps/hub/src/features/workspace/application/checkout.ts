import type { WorkspaceBaseline } from "@ancientvoid/contracts";
import type { CheckoutLeaseRepository, WorkspaceIo } from "./ports.ts";

const MAX_DIRTY = 200;

const git = async (io: WorkspaceIo, cwd: string, ...args: string[]): Promise<string | null> =>
  io.execFile("git", ["-C", cwd, ...args], { maxBuffer: 4 * 1024 * 1024 }).then((r) => r.stdout, () => null);
/**
 * BUG-0362: ein Checkout, dessen Git den Arbeitsbaum verweigert — gemessen als
 * `core.bare=true` trotz ausgechecktem Stand. Kein „Nicht-Git-Ordner“: so sperrte
 * die Vorschau „Eigener Worktree“ still und legte „Projekt direkt“ vorbelegend nahe.
 */
export class CheckoutUnusableError extends Error {
  constructor(path: string) {
    super(`Git-Checkout ohne benutzbaren Arbeitsbaum: ${path}. Steht dort core.bare=true, behebt \`git config core.bare false\` den Zustand.`);
    this.name = "CheckoutUnusableError";
  }
}

/**
 * ADR-0057 §3: kanonische Checkout-Identität. Symlinks und Unterordner führen
 * auf denselben Schlüssel: realpath der Git-Toplevel-Ebene (Nicht-Git: realpath
 * des Ordners). Ein zweiter Worktree desselben Repos ist ein eigener Checkout.
 */
export async function canonicalCheckout(project: string, io: WorkspaceIo): Promise<{ checkoutId: string; isGit: boolean }> {
  const real = await io.realpath(project);
  const top = (await git(io, real, "rev-parse", "--show-toplevel"))?.trim();
  if (top) return { checkoutId: await io.realpath(top), isGit: true };
  // Ein echtes Bare-Repo (der Ordner ist selbst das Git-Verzeichnis) bleibt ein Nicht-Git-Ordner wie bisher.
  if ((await git(io, real, "rev-parse", "--is-inside-git-dir"))?.trim() === "false" && (await git(io, real, "config", "--get", "core.bare"))?.trim() === "true") {
    throw new CheckoutUnusableError(real);
  }
  return { checkoutId: real, isGit: false };
}

/** Zustand des Checkouts jetzt — Grundlage von Dirty-Bestätigung, Baseline und Drift. */
export async function checkoutState(checkoutId: string, io: WorkspaceIo): Promise<Omit<WorkspaceBaseline, "checkoutId"> & { isGit: boolean }> {
  const head = (await git(io, checkoutId, "rev-parse", "HEAD"))?.trim() ?? null;
  if (head === null) return { isGit: false, head: null, branch: null, dirty: [], dirtyTruncated: false };
  const branch = (await git(io, checkoutId, "symbolic-ref", "--short", "-q", "HEAD"))?.trim() || null;
  const status = (await git(io, checkoutId, "status", "--porcelain", "-z", "--untracked-files=all")) ?? "";
  const entries = status.split("\0").filter(Boolean).map((e) => e.slice(3));
  return { isGit: true, head, branch, dirty: entries.slice(0, MAX_DIRTY), dirtyTruncated: entries.length > MAX_DIRTY };
}

export interface CheckoutLease {
  checkoutId: string;
  sessionId: string;
  generation: number;
  acquiredAt: string;
}

/**
 * ADR-0057 §3: höchstens ein AV-Schreiber pro direktem Checkout. Die Lease
 * liegt in SQLite (überlebt SIGKILL, K7); ein Eigentümer, der nicht mehr aktiv
 * ist, wird beim nächsten Erwerb mit höherer Generation abgelöst — nie still
 * geteilt. Externe Editoren/CLIs sind damit nicht gesperrt (nur AV-intern).
 */
export class CheckoutLeaseStore {
  private readonly repo: CheckoutLeaseRepository;

  constructor(repo: CheckoutLeaseRepository) {
    this.repo = repo;
  }

  get(checkoutId: string): CheckoutLease | null {
    const row = this.repo.find(checkoutId);
    return row && row.sessionId !== "" ? row : null;
  }

  /** `isActive` entscheidet, ob der bisherige Eigentümer noch schreiben darf (Recovery vor Freigabe). */
  acquire(
    checkoutId: string,
    sessionId: string,
    isActive: (ownerSessionId: string) => boolean,
  ): { ok: true; generation: number } | { ok: false; ownerSessionId: string } {
    const held = this.get(checkoutId);
    if (held && held.sessionId !== sessionId && isActive(held.sessionId)) return { ok: false, ownerSessionId: held.sessionId };
    const generation = (this.repo.find(checkoutId)?.generation ?? 0) + 1;
    this.repo.upsert({ checkoutId, sessionId, generation, acquiredAt: new Date().toISOString() });
    return { ok: true, generation };
  }

  /** Gibt nur die eigene Lease frei — eine inzwischen übernommene bleibt unberührt.
   * Die Zeile bleibt als Tombstone, damit die Generation monoton weiterzählt.
   * ADR-0081: Mit-Nutzerschaft (Nicht-Git-Ordner) endet mit derselben Session. */
  release(sessionId: string): void {
    this.repo.releaseSession(sessionId);
  }

  /** ADR-0081: wer schreibt hier noch mit? Primärer Lease-Inhaber + Mit-Nutzer,
   * ohne die fragliche Session selbst. `isActive` filtert tote Sessions —
   * sonst erzwingt die Preview eine Überschreib-Bestätigung ohne Gegenüber. */
  holders(checkoutId: string, exceptSessionId?: string, isActive: (sessionId: string) => boolean = () => true): string[] {
    const out: string[] = [];
    const primary = this.get(checkoutId);
    if (primary && primary.sessionId !== exceptSessionId && isActive(primary.sessionId)) out.push(primary.sessionId);
    for (const id of this.repo.tenantsOf(checkoutId, exceptSessionId ?? "")) if (id !== primary?.sessionId && isActive(id)) out.push(id);
    return out;
  }

  /** ADR-0081: Mit-Nutzerschaft eines Nicht-Git-Ordners — ausdrückliche Bestätigung
   * muss der Aufrufer getragen haben; der Store prüft das nicht erneut. */
  addTenant(checkoutId: string, sessionId: string): void {
    this.repo.addTenant(checkoutId, sessionId, new Date().toISOString());
  }

  isTenant(checkoutId: string, sessionId: string): boolean {
    return this.repo.isTenant(checkoutId, sessionId);
  }
}
