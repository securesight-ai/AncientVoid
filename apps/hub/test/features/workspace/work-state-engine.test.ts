import { afterEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WORK_STATE_CHANGED_CAP, WorkStateEngine } from "../../../src/features/workspace/application/work-state-engine.ts";
import { createNodeWorkspaceIo } from "../../../src/features/workspace/infrastructure/node-io.ts";

/** EPIC-P123 T123.2 / ADR-0160 (AC-P123-2): Arbeitsstand aus Git, gemessen an echten Testrepos. */
const run = promisify(execFile);
const git = (cwd: string, ...args: string[]) => run("git", ["-C", cwd, ...args]).then((r) => r.stdout.trim());
const NOW = () => new Date("2026-12-24T12:00:00.000Z");
const io = createNodeWorkspaceIo(process.env);
const engine = new WorkStateEngine({ now: NOW, io });
const counts = { changedFiles: null, changedTruncated: false, ahead: null, behind: null, base: null } as const;

const dirs: string[] = [];

async function tmp(name: string) {
  const dir = await mkdtemp(join(tmpdir(), `ancientvoid-work-state-${name}-`));
  dirs.push(dir);
  return dir;
}

async function commit(repo: string, file: string) {
  await writeFile(join(repo, file), `${file}\n`);
  await git(repo, "add", "-A");
  await git(repo, "commit", "-q", "-m", file);
  return git(repo, "rev-parse", "HEAD");
}

/** Projekt mit nacktem Ursprung auf `main`, einmal geschoben. */
async function project(name: string) {
  const dir = await tmp(name);
  const origin = join(dir, "origin.git");
  await git(dir, "init", "-q", "--bare", "-b", "main", origin);
  const repo = join(dir, "repo");
  await git(dir, "init", "-q", "-b", "main", repo);
  for (const [key, value] of [["user.email", "test@ancientvoid.local"], ["user.name", "ancientvoid test"]] as const) await git(repo, "config", key, value);
  await git(repo, "remote", "add", "origin", origin);
  const first = await commit(repo, "a.txt");
  await git(repo, "push", "-q", "-u", "origin", "main");
  return { repo, origin, first };
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("WorkStateEngine (EPIC-P123 T123.2)", () => {
  it("ohne Git bleibt alles unbekannt — nie 0", async () => {
    const dir = await tmp("kein-git");
    expect(await engine.measure({ workdir: dir, mainBranch: "main", sessionBase: null })).toEqual({ outcome: "unknown", reason: "no-git", ...counts, staleError: null, measuredAt: null });
  });

  it("ein fehlender Arbeitsordner ist sein eigenes Ergebnis", async () => {
    const dir = await tmp("weg");
    expect(await engine.measure({ workdir: join(dir, "fort"), mainBranch: "main", sessionBase: null })).toEqual({ outcome: "workdir-missing", reason: null, ...counts, staleError: null, measuredAt: NOW().toISOString() });
  });

  it("ein leeres Repository zählt den Arbeitsordner, Vor und zurück bleibt offen", async () => {
    const repo = await tmp("leer");
    await git(repo, "init", "-q", "-b", "main");
    await writeFile(join(repo, "offen.txt"), "noch kein Commit\n");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toEqual({ outcome: "measured", reason: null, changedFiles: 1, changedTruncated: false, ahead: null, behind: null, base: null, staleError: null, measuredAt: NOW().toISOString() });
  });

  it("sauber auf dem Zweig: nichts geändert, nichts vor oder hinter dem Hauptzweig", async () => {
    const { repo } = await project("sauber");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toEqual({ outcome: "measured", reason: null, changedFiles: 0, changedTruncated: false, ahead: 0, behind: 0, base: "main", staleError: null, measuredAt: NOW().toISOString() });
  });

  it("ein eigener Commit und eine neue Datei: einer vor main, eine Datei nicht committet", async () => {
    const { repo } = await project("vor");
    await commit(repo, "b.txt");
    await writeFile(join(repo, "c.txt"), "neu\n");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toMatchObject({ outcome: "measured", changedFiles: 1, changedTruncated: false, ahead: 1, behind: 0, base: "main" });
  });

  it("hinter main, sobald der Stand des Ferns bekannt ist; der Hub fetchet nicht selbst", async () => {
    const { repo, origin } = await project("zurueck");
    const other = join(await tmp("zurueck"), "other");
    await run("git", ["clone", "-q", origin, other]);
    for (const [key, value] of [["user.email", "other@ancientvoid.local"], ["user.name", "ancientvoid other"]] as const) await git(other, "config", key, value);
    await commit(other, "d.txt");
    await git(other, "push", "-q", "origin", "main");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toMatchObject({ ahead: 0, behind: 0 });
    await git(repo, "fetch", "-q", "origin");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toMatchObject({ ahead: 0, behind: 1, base: "main" });
  });

  it("ein losgelöster Kopf zählt eigene Commits gegen die Basis der Session; zurück bleibt offen", async () => {
    const { repo, first } = await project("losgeloest");
    await commit(repo, "b.txt");
    await commit(repo, "c.txt");
    await git(repo, "checkout", "-q", "--detach");
    // Mit bekanntem Hauptzweig zählt der Kopf gegen ihn: zwei eigene Commits vor main, nichts zurück.
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: first })).toMatchObject({ outcome: "measured", changedFiles: 0, ahead: 2, behind: 0, base: "main" });
    // Ohne Hauptzweig des Ferns bleibt die Basis der Session der Bezug — und „zurück“ dort offen.
    expect(await engine.measure({ workdir: repo, mainBranch: null, sessionBase: first })).toMatchObject({ outcome: "measured", changedFiles: 0, ahead: 2, behind: null, base: "session-base" });
    // Ohne Basis gibt es für einen losgelösten Kopf keinen Bezug — die Zählung bleibt offen, der Hauptzweig gilt nicht.
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toMatchObject({ outcome: "measured", changedFiles: 0, ahead: null, behind: null, base: null });
  });

  it("T123.9: ein losgelöster Kopf, der nur auf einen anderen Stand des Hauptzweigs gewechselt hat, hat nichts vor main", async () => {
    const { repo, origin, first } = await project("weitergezogen");
    const other = join(await tmp("weitergezogen"), "other");
    await run("git", ["clone", "-q", origin, other]);
    for (const [key, value] of [["user.email", "other@ancientvoid.local"], ["user.name", "ancientvoid other"]] as const) await git(other, "config", key, value);
    await commit(other, "d.txt");
    await commit(other, "e.txt");
    await git(other, "push", "-q", "origin", "main");
    await git(repo, "fetch", "-q", "origin");
    // Am Stand des Ferns: nichts vor, nichts zurück — die zwei Commits dort sind nicht die der Session.
    await git(repo, "checkout", "-q", "--detach", "origin/main");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: first })).toMatchObject({ outcome: "measured", changedFiles: 0, ahead: 0, behind: 0, base: "main" });
    // Ein eigener Commit dort: einer vor main.
    await commit(repo, "f.txt");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: first })).toMatchObject({ ahead: 1, behind: 0, base: "main" });
    // Auf einem älteren Stand des Hauptzweigs (der Fall der Messung): nichts vor, zwei zurück.
    await git(repo, "checkout", "-q", "--detach", first);
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: first })).toMatchObject({ ahead: 0, behind: 2, base: "main" });
    // Begann die Session gar erst am Stand des Ferns und steht der Kopf davor: „zurück“ zählt weiter alles —
    // die Basis geht nur von „vor“ ab.
    const latest = await git(repo, "rev-parse", "origin/main");
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: latest })).toMatchObject({ ahead: 0, behind: 2, base: "main" });
  });

  it("T123.9: von einem anderen Zweig abgezweigt zählen nur die Commits seit der Basis, nicht die des Zweigs", async () => {
    const { repo } = await project("abgezweigt");
    await git(repo, "checkout", "-q", "-b", "arbeit");
    await commit(repo, "b.txt");
    await git(repo, "checkout", "-q", "--detach");
    const forked = await git(repo, "rev-parse", "HEAD");
    await commit(repo, "c.txt");
    // Die Session begann auf `arbeit` (nicht in main): ihr eigener Commit ist c.txt — b.txt gehört zum Zweig.
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: forked })).toMatchObject({ ahead: 1, behind: 0, base: "main" });
    // Ohne die Basis bleibt die Zählung offen: Der Hauptzweig allein sagt nicht, welche Commits der Session gehören.
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toMatchObject({ ahead: null, behind: null, base: null });
  });

  it("ohne Hauptzweig des Ferns wird nur der Arbeitsordner gezählt", async () => {
    const repo = await tmp("ohne-fern");
    await git(repo, "init", "-q", "-b", "arbeit");
    for (const [key, value] of [["user.email", "test@ancientvoid.local"], ["user.name", "ancientvoid test"]] as const) await git(repo, "config", key, value);
    await commit(repo, "a.txt");
    await writeFile(join(repo, "b.txt"), "neu\n");
    expect(await engine.measure({ workdir: repo, mainBranch: null, sessionBase: null })).toMatchObject({ outcome: "measured", changedFiles: 1, ahead: null, behind: null, base: null });
  });

  it(`mehr als ${WORK_STATE_CHANGED_CAP} geänderte Dateien: die Kurzform ist gestutzt`, async () => {
    const { repo } = await project("viele");
    await Promise.all(Array.from({ length: WORK_STATE_CHANGED_CAP + 1 }, (_, i) => writeFile(join(repo, `datei-${i}.txt`), "x\n")));
    expect(await engine.measure({ workdir: repo, mainBranch: "main", sessionBase: null })).toMatchObject({ changedFiles: WORK_STATE_CHANGED_CAP, changedTruncated: true });
  });

  it("das Zeitlimit ist kein gewöhnlicher Git-Fehler: es wirft, statt „unbekannt“ zu behaupten", async () => {
    const dir = await tmp("zeitlimit");
    const slow = new WorkStateEngine({ now: NOW, io: { ...io, execFile: async () => { throw Object.assign(new Error("Zeitlimit"), { killed: true, signal: "SIGTERM" }); } } });
    await expect(slow.measure({ workdir: dir, mainBranch: "main", sessionBase: null })).rejects.toMatchObject({ killed: true });
  });
});
