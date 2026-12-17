import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SecondOpinionDiff } from "../../../src/features/sessions/application/second-opinion-ports.ts";
import { gitSecondOpinionDiff } from "../../../src/features/sessions/infrastructure/second-opinion-diff.ts";

const git = promisify(execFile);

/** Ein Repo mit einem Commit; `arbeiten` ändert es, `committen` legt einen weiteren an. */
type Stand = SecondOpinionDiff | { error: string };
const ohneFehler = (stand: Stand): SecondOpinionDiff => {
  if ("error" in stand) throw new Error(stand.error);
  return stand;
};

async function repo(): Promise<{ dir: string; head: () => Promise<string>; arbeiten: () => Promise<void>; committen: () => Promise<void>; aufräumen: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "p117-diff-"));
  const optionen = { timeout: 5000 };
  await git("git", ["init", "-q", dir], optionen);
  await git("git", ["-C", dir, "config", "user.email", "test@example.com"], optionen);
  await git("git", ["-C", dir, "config", "user.name", "Test"], optionen);
  await writeFile(join(dir, "suche.ts"), "alte Suche\n");
  await git("git", ["-C", dir, "add", "suche.ts"], optionen);
  await git("git", ["-C", dir, "commit", "-q", "-m", "init"], optionen);
  const head = async () => (await git("git", ["-C", dir, "rev-parse", "HEAD"], optionen)).stdout.trim();
  return {
    dir,
    head,
    arbeiten: async () => writeFile(join(dir, "suche.ts"), "neue Suche\n"),
    committen: async () => {
      await git("git", ["-C", dir, "commit", "-q", "-am", "weiter"], optionen);
    },
    aufräumen: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  };
}

describe("Diff-Stand einer Quelle für die Zweitmeinung (EPIC-P117 T117.9, ADR-0155 §1)", () => {
  it("liefert Basis, HEAD und Patch des Arbeitsorts — ein neuer Commit ist ein neuer Stand", async () => {
    const r = await repo();
    try {
      await r.arbeiten();
      const r1 = ohneFehler(await gitSecondOpinionDiff({ workdir: r.dir, base: null }));
      expect(r1).toEqual({ baseRef: "HEAD", headSha: await r.head(), patch: expect.stringContaining("+neue Suche"), truncated: false });
      await r.committen();
      const r2 = ohneFehler(await gitSecondOpinionDiff({ workdir: r.dir, base: `${await r.head()}~1` }));
      expect(r2.headSha).toBe(await r.head());
      expect(r2.baseRef).toBe(`${await r.head()}~1`);
      expect(r2.patch).toContain("+neue Suche");
      expect(r2.headSha).not.toBe(r1.headSha);
    } finally {
      await r.aufräumen();
    }
  });

  it("ohne Änderung, ohne Commit oder ohne Repo: ein benannter Fehler statt eines leeren Diff", async () => {
    const r = await repo();
    const leer = await mkdtemp(join(tmpdir(), "p117-diff-leer-"));
    const ohneCommit = await mkdtemp(join(tmpdir(), "p117-diff-nocommit-"));
    try {
      await git("git", ["init", "-q", ohneCommit]);
      expect(await gitSecondOpinionDiff({ workdir: r.dir, base: null })).toEqual({ error: "keine Änderungen im Arbeitsverzeichnis" });
      // git ohne Commit oder ohne Repo: seine eigene Meldung kommt durch, nie ein leerer Diff.
      expect(await gitSecondOpinionDiff({ workdir: ohneCommit, base: null })).toMatchObject({ error: expect.stringMatching(/^Diff-Stand nicht lesbar: fatal: /) });
      expect(await gitSecondOpinionDiff({ workdir: leer, base: null })).toMatchObject({ error: expect.stringMatching(/^Diff-Stand nicht lesbar: /) });
      expect(await gitSecondOpinionDiff({ workdir: join(leer, "fehlt"), base: null })).toMatchObject({ error: expect.stringContaining("fehlt") });
    } finally {
      await r.aufräumen();
      await rm(leer, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      await rm(ohneCommit, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
