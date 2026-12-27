import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MainSyncEngine, MAIN_SYNC_MERGE_MESSAGE } from "../../../src/features/workspace/index.ts";
import { advanceOrigin, commit, execFileAsync, fetchOrigin, headSha, io, mkProject, mkWorktree } from "./main-sync-scheduler.support.ts";

describe("EPIC-P67 T67.4 — MainSyncEngine: messen, probelaufen, anwenden", () => {
  let base: string;
  let out: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), "ancientvoid-p67e-"));
    out = await mkdtemp(join(tmpdir(), "ancientvoid-p67e-wt-"));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    await rm(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("Messen: behind/ahead gegen origin/main; Probelauf sauber; Anwenden fast-forward (Session ohne eigene Commits)", async () => {
    const { repo, origin } = await mkProject(base, "ff");
    const wt = await mkWorktree(repo, out, "ff-session");
    const advanced = await advanceOrigin(origin, base, "ff", "neuer-stand");
    await fetchOrigin(repo);
    const engine = new MainSyncEngine({ io });
    const measure = await engine.measure(wt, "main");
    expect(measure).toMatchObject({ behind: 1, ahead: 0, clean: true });
    const dry = await engine.dryRun(wt, "main");
    expect(dry).toEqual({ clean: true, conflicts: [] });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "applied", to: advanced.slice(0, 12) });
    expect(await headSha(wt)).toBe(advanced);
    // Fast-Forward: kein Merge-Knoten, kein Commit entstanden
    const { stdout: log } = await execFileAsync("git", ["-C", wt, "log", "--oneline"]);
    expect(log).not.toContain(MAIN_SYNC_MERGE_MESSAGE);
  });

  it("Echter Merge: Session hat eigene Commits, origin andere Datei — notation-konforme Merge-Nachricht (AC-P67-11)", async () => {
    const { repo, origin } = await mkProject(base, "merge");
    const wt = await mkWorktree(repo, out, "merge-session");
    await commit(wt, "session-arbeit", "session.txt");
    const advanced = await advanceOrigin(origin, base, "merge", "origin-arbeit");
    await fetchOrigin(repo);
    const engine = new MainSyncEngine({ io });
    expect(await engine.measure(wt, "main")).toMatchObject({ behind: 1, ahead: 1, clean: true });
    const result = await engine.apply(wt, "main");
    expect(result.outcome).toBe("applied");
    if (result.outcome !== "applied") throw new Error("unreachable");
    expect(result.files).toEqual(["origin-arbeit.txt"]);
    const { stdout: log } = await execFileAsync("git", ["-C", wt, "log", "--format=%s", "-3"]);
    expect(log).toContain(MAIN_SYNC_MERGE_MESSAGE);
    expect(await headSha(wt)).not.toBe(advanced); // echter Merge-Knoten, kein Fast-Forward
  });

  it("AC-P67-7 — Konflikt: Probelauf nennt die Datei, Merge scheitert, --abort lässt den Worktree unverändert (Hash vorher = nachher)", async () => {
    const { repo, origin } = await mkProject(base, "konflikt");
    const wt = await mkWorktree(repo, out, "konflikt-session");
    await commit(wt, "session-seite", "gemeinsam.txt", "session\n");
    await advanceOrigin(origin, base, "konflikt", "origin-seite", "gemeinsam.txt");
    await fetchOrigin(repo);
    const engine = new MainSyncEngine({ io });
    const dry = await engine.dryRun(wt, "main");
    expect(dry).toEqual({ clean: false, conflicts: ["gemeinsam.txt"] });
    const before = await headSha(wt);
    const result = await engine.apply(wt, "main");
    expect(result).toEqual({ outcome: "conflict", files: ["gemeinsam.txt"] });
    expect(await headSha(wt)).toBe(before);
    const { stdout: status } = await execFileAsync("git", ["-C", wt, "status", "--porcelain"]);
    expect(status.trim()).toBe(""); // keine Konfliktmarker, nichts halb angewendet
  });

  it("ADR-0102 — favor-session: Konflikt-Hunks gewinnen die Session, autoResolved nennt die Datei, Hash bewegt sich", async () => {
    const { repo, origin } = await mkProject(base, "gunst");
    const wt = await mkWorktree(repo, out, "gunst-session");
    await commit(wt, "session-seite", "gemeinsam.txt", "session\n");
    await advanceOrigin(origin, base, "gunst", "origin-seite", "gemeinsam.txt");
    await fetchOrigin(repo);
    const engine = new MainSyncEngine({ io });
    const before = await headSha(wt);
    const result = await engine.apply(wt, "main", { conflictStrategy: "favor-session" });
    expect(result).toMatchObject({ outcome: "applied", autoResolved: ["gemeinsam.txt"] });
    expect(await headSha(wt)).not.toBe(before);
    // Session gewinnt den Konflikt-Hunk; main-Änderungen fehlender Dateien kommen an.
    const { stdout: inhalt } = await execFileAsync("git", ["-C", wt, "show", "HEAD:gemeinsam.txt"]);
    expect(inhalt).toBe("session\n");
    const { stdout: status } = await execFileAsync("git", ["-C", wt, "status", "--porcelain"]);
    expect(status.trim()).toBe(""); // kein Konfliktmarker, sauber angewendet
  });

  it("ADR-0102 — favor-session ohne Konflikt bleibt ein gewöhnlicher Merge (kein -X nötig)", async () => {
    const { repo, origin } = await mkProject(base, "gunst-sauber");
    const wt = await mkWorktree(repo, out, "gunst-sauber-session");
    await commit(wt, "session-arbeit", "session.txt");
    await advanceOrigin(origin, base, "gunst-sauber", "origin-arbeit");
    await fetchOrigin(repo);
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main", { conflictStrategy: "favor-session" });
    expect(result).toMatchObject({ outcome: "applied", files: ["origin-arbeit.txt"] });
    if (result.outcome !== "applied") throw new Error("unreachable");
    expect(result.autoResolved).toBeUndefined();
  });

  it("Dirty Worktree: bringt der Merge eine ungesicherte Datei mit, wird Apply übersprungen, nichts angewendet", async () => {
    const { repo, origin } = await mkProject(base, "dirty");
    const wt = await mkWorktree(repo, out, "dirty-session");
    await writeFile(join(wt, "ungesichert.txt"), "noch nicht committet\n");
    await advanceOrigin(origin, base, "dirty", "neuer-stand", "ungesichert.txt");
    await fetchOrigin(repo);
    const before = await headSha(wt);
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "skipped", reason: "dirty-worktree", detail: "ungesichert.txt" });
    expect(await headSha(wt)).toBe(before);
    expect(await readFile(join(wt, "ungesichert.txt"), "utf8")).toBe("noch nicht committet\n");
  });

  it("BUG-0480 — eine ungesicherte Änderung an einer Datei, die der Merge mitbringt, hält den Merge auf", async () => {
    const { repo, origin } = await mkProject(base, "dirty-geteilt");
    const wt = await mkWorktree(repo, out, "dirty-geteilt-session");
    await writeFile(join(wt, "a.txt"), "lokal, nicht committet\n");
    await advanceOrigin(origin, base, "dirty-geteilt", "neuer-stand", "a.txt");
    await fetchOrigin(repo);
    const before = await headSha(wt);
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "skipped", reason: "dirty-worktree", detail: "a.txt" });
    expect(await headSha(wt)).toBe(before);
    expect(await readFile(join(wt, "a.txt"), "utf8")).toBe("lokal, nicht committet\n");
  });

  it("BUG-0480 — vorgemerkte Änderungen halten einen echten Merge auf, welchen Pfad sie auch betreffen", async () => {
    const { repo, origin } = await mkProject(base, "dirty-vorgemerkt");
    const wt = await mkWorktree(repo, out, "dirty-vorgemerkt-session");
    await commit(wt, "session-arbeit", "session.txt");
    await advanceOrigin(origin, base, "dirty-vorgemerkt", "neuer-stand");
    await fetchOrigin(repo);
    // git verweigert einen echten Merge bei jedem vorgemerkten Pfad — die Prüfung sagt es vor dem Versuch.
    await writeFile(join(wt, "session.txt"), "session\nvorgemerkt\n");
    await execFileAsync("git", ["-C", wt, "add", "session.txt"]);
    const before = await headSha(wt);
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "skipped", reason: "dirty-worktree", detail: "session.txt" });
    expect(await headSha(wt)).toBe(before);
  });

  it("BUG-0480 — vorgemerkte Änderungen, die der Merge nicht berührt, halten einen Fast-Forward nicht auf", async () => {
    const { repo, origin } = await mkProject(base, "vorgemerkt-ff");
    const wt = await mkWorktree(repo, out, "vorgemerkt-ff-session");
    const advanced = await advanceOrigin(origin, base, "vorgemerkt-ff", "neuer-stand");
    await fetchOrigin(repo);
    await writeFile(join(wt, "eigene.txt"), "vorgemerkt\n");
    await execFileAsync("git", ["-C", wt, "add", "eigene.txt"]);
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "applied", to: advanced.slice(0, 12) });
    expect(await headSha(wt)).toBe(advanced);
    // Das Vorgemerkte bleibt vorgemerkt (A am Zeilenanfang).
    const { stdout: stand } = await execFileAsync("git", ["-C", wt, "status", "--porcelain"]);
    expect(stand).toBe("A  eigene.txt\n");
  });

  it("BUG-0480 — ungesicherte Dateien, die der Merge nicht berührt, halten einen Fast-Forward nicht auf (unvertrackte Ablage)", async () => {
    const { repo, origin } = await mkProject(base, "dirty-unberuehrt-ff");
    const wt = await mkWorktree(repo, out, "dirty-unberuehrt-ff-session");
    const advanced = await advanceOrigin(origin, base, "dirty-unberuehrt-ff", "neuer-stand");
    await fetchOrigin(repo);
    // Wie im Betrieb: eine unvertrackte Ablage (`?? output/`).
    await writeFile(join(wt, "ungesichert.txt"), "noch nicht committet\n");
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "applied", to: advanced.slice(0, 12) });
    expect(await readFile(join(wt, "ungesichert.txt"), "utf8")).toBe("noch nicht committet\n");
    // Die Datei bleibt unvertrackt.
    const { stdout: stand } = await execFileAsync("git", ["-C", wt, "status", "--porcelain"]);
    expect(stand).toBe("?? ungesichert.txt\n");
  });

  it("BUG-0480 — ungesicherte Änderungen, die der Merge nicht berührt, halten einen echten Merge nicht auf", async () => {
    const { repo, origin } = await mkProject(base, "dirty-unberuehrt-merge");
    const wt = await mkWorktree(repo, out, "dirty-unberuehrt-merge-session");
    const eigene = await commit(wt, "session-arbeit", "session.txt");
    await advanceOrigin(origin, base, "dirty-unberuehrt-merge", "origin-arbeit");
    await fetchOrigin(repo);
    // Wie im Betrieb: eine gemerkte Datei mit ungemerktem Stand (` M .githooks/commit-msg`, docs/entire.md).
    await writeFile(join(wt, "a.txt"), "lokal geändert, nicht committet\n");
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "applied", files: ["origin-arbeit.txt"] });
    // Echter Merge: die Session-Arbeit ist der erste Elternteil.
    const { stdout: eltern } = await execFileAsync("git", ["-C", wt, "rev-list", "--parents", "-n", "1", "HEAD"]);
    const [merge, erster, zweiter] = eltern.trim().split(" ");
    expect(erster).toBe(eigene);
    expect(zweiter).toMatch(/^[0-9a-f]{40}$/);
    expect(merge).not.toBe(eigene);
    // Die Änderung bleibt ungemerkt (Leerzeichen vor M).
    expect(await readFile(join(wt, "a.txt"), "utf8")).toBe("lokal geändert, nicht committet\n");
    const { stdout: stand } = await execFileAsync("git", ["-C", wt, "status", "--porcelain"]);
    expect(stand).toBe(" M a.txt\n");
  });

  it("BUG-0480 — viele unvertrackte Dateien sprengen die Prüfung nicht", async () => {
    const { repo, origin } = await mkProject(base, "viele-unvertrackt");
    const wt = await mkWorktree(repo, out, "viele-unvertrackt-session");
    await advanceOrigin(origin, base, "viele-unvertrackt", "neuer-stand");
    await fetchOrigin(repo);
    // Über 1 MiB Listenausgabe (jede Datei eine Zeile), wie ein Bauordner oder eine Ablage im Arbeitsordner.
    const ordner = join(wt, "ablage-mit-langem-ordnernamen-fuer-die-liste");
    await mkdir(ordner);
    await execFileAsync("sh", ["-c", 'i=0; while [ $i -lt 22000 ]; do : > "$1/Datei-mit-langem-Namen-$i.txt"; i=$((i + 1)); done', "sh", ordner]);
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toMatchObject({ outcome: "applied" });
  });

  it("Up-to-date: kein Apply ohne Rückstand", async () => {
    const { repo } = await mkProject(base, "uptodate");
    const wt = await mkWorktree(repo, out, "uptodate-session");
    const engine = new MainSyncEngine({ io });
    const result = await engine.apply(wt, "main");
    expect(result).toEqual({ outcome: "skipped", reason: "up-to-date" });
  });
});

