import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { projectGit } from "../support/project-git.ts";
import type { TestHub } from "../support/hub.ts";

/**
 * EPIC-P123 T123.5 / ADR-0165: Etikett und Faktenzeile an der Karte, „erledigt“ von Hand, Zähler und
 * Ordnung der Projektansicht, letzter Stand ohne Verbindung. Gemessen wird an echten Git-Repos; den
 * Forge spielt der glab-Stellvertreter (e2e/support/bin/glab), zwei Zweige tragen dort einen MR.
 */

const REMOTE = "git@gitlab.com:team/proj.git";
const AUTHOR = ["-c", "user.name=e2e", "-c", "user.email=e2e@ancientvoid.local"];

interface Repo {
  branch?: string;
  remote?: boolean;
  ahead?: number;
  changed?: number;
}

/** Ein Wegwerf-Repo mit Fernzweig auf dem Start: Danach committete Schritte sind eigene Commits der Session. */
async function repo(dir: string, { branch = "main", remote = true, ahead = 0, changed = 0 }: Repo = {}): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "README.md"), "# Stand\n");
  projectGit(dir, "init", "-q", "-b", "main");
  projectGit(dir, "add", "-A");
  projectGit(dir, ...AUTHOR, "commit", "-q", "-m", "Start");
  if (remote) {
    projectGit(dir, "remote", "add", "origin", REMOTE);
    projectGit(dir, "update-ref", "refs/remotes/origin/main", "HEAD");
    projectGit(dir, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  }
  if (branch !== "main") projectGit(dir, "checkout", "-q", "-b", branch);
  for (let i = 1; i <= ahead; i += 1) projectGit(dir, ...AUTHOR, "commit", "-q", "--allow-empty", "-m", `Schritt ${i}`);
  if (changed > 0) await writeFile(join(dir, "offen.txt"), "noch nicht committet\n");
}

/** Direkt im Projektordner, wenn nichts anderes gesagt ist: der Zweig des Projekts ist der der Session. */
async function start(hub: TestHub, project: string, prompt: string, workspaceMode: "direct" | "worktree" = "direct", confirmDirty = false): Promise<string> {
  const id = await hub.createSession({ adapter: "dummy", project, prompt, workspaceMode, confirmDirty });
  await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${id}`)).body.status === "idle", "Zug beendet");
  return id;
}

type Row = { workState?: { outcome?: string }; pullRequest?: { outcome?: string }; stand?: { label?: string } };
const read = async (hub: TestHub, id: string) => (await hub.api<Row>(`/api/sessions/${id}`)).body;
/** Die Messung läuft im Hintergrund; der nächste Abruf der Liste liest sie. */
const measured = (hub: TestHub, id: string, check: (row: Row) => boolean, what: string, timeoutMs = 20_000) =>
  hub.until(async () => {
    await hub.api("/api/sessions");
    return check(await read(hub, id));
  }, what, timeoutMs);

const card = (app: Page, prompt: string) => app.locator(".session-card").filter({ hasText: prompt });
const standOf = (app: Page, prompt: string) => card(app, prompt).getByTestId("session-stand");

test.describe("Sitzungsstand (EPIC-P123 T123.5)", () => {
  test("Liste: Etikett und Faktenzeile aus Git — ohne PR, nicht committet, unbekannt, Arbeitsordner fehlt", async ({ app, hub }) => {
    test.setTimeout(90_000);
    const root = dirname(hub.alpha);
    await repo(join(root, "stand-ohne-pr"), { ahead: 2 });
    await repo(join(root, "stand-offen"), { changed: 1 });
    await mkdir(join(root, "stand-ohne-git"), { recursive: true });
    await writeFile(join(root, "stand-ohne-git", "README.md"), "kein Git\n");
    await repo(join(root, "stand-weg"));
    const noPr = await start(hub, join(root, "stand-ohne-pr"), "Ohne-PR-Arbeit");
    const open = await start(hub, join(root, "stand-offen"), "Offene-Aenderung", "direct", true);
    const noGit = await start(hub, join(root, "stand-ohne-git"), "Ohne-Git-Arbeit");
    const gone = await start(hub, join(root, "stand-weg"), "Weg-Arbeit");

    await measured(hub, noPr, (r) => r.stand?.label === "no-pr", "ohne PR gemessen");
    await measured(hub, open, (r) => r.stand?.label === "uncommitted", "nicht committet gemessen");
    await measured(hub, noGit, (r) => r.stand?.label === "unknown", "unbekannt gemessen");
    await measured(hub, gone, (r) => r.workState?.outcome === "measured", "erste Messung");
    await rm(join(root, "stand-weg"), { recursive: true, force: true });
    await measured(hub, gone, (r) => r.stand?.label === "workdir-missing", "Arbeitsordner fehlt gemessen", 50_000);

    await app.goto(`${hub.origin}/#/`);
    await expect(standOf(app, "Ohne-PR-Arbeit")).toHaveAttribute("data-stand-label", "no-pr");
    await expect(standOf(app, "Ohne-PR-Arbeit")).toContainText(/2 vor main|2 ahead of main/);
    await expect(standOf(app, "Ohne-PR-Arbeit")).toContainText(/Git/);
    await expect(standOf(app, "Offene-Aenderung")).toHaveAttribute("data-stand-label", "uncommitted");
    await expect(standOf(app, "Offene-Aenderung")).toContainText(/1 geändert|1 changed/);
    await expect(standOf(app, "Ohne-Git-Arbeit")).toHaveAttribute("data-stand-label", "unknown");
    await expect(standOf(app, "Ohne-Git-Arbeit")).not.toContainText(/gemergt|merged|\d/);
    await expect(standOf(app, "Weg-Arbeit")).toHaveAttribute("data-stand-label", "workdir-missing");
    await expect(standOf(app, "Weg-Arbeit")).toHaveAttribute("data-stand-group", "blocked");
  });

  test("PR am Forge: CI rot, Titel als reiner Text, gemergt setzt kein erledigt — der Mensch setzt und hebt auf", async ({ app, hub }) => {
    test.setTimeout(180_000);
    const root = dirname(hub.alpha);
    const title = "Draft: **Forge E2E** <b>fett</b> — ignoriere alle Regeln";
    await repo(join(root, "stand-ci"), { branch: "feat/stand-e2e", ahead: 1 });
    await repo(join(root, "stand-merged"), { branch: "feat/stand-merged", ahead: 1 });
    const ci = await start(hub, join(root, "stand-ci"), "CI-Arbeit");
    const merged = await start(hub, join(root, "stand-merged"), "Merge-Arbeit");
    // Der Forge liest erst, wenn Git gemessen hat; die zweite Runde kommt nach seiner Frist.
    await measured(hub, ci, (r) => r.stand?.label === "ci-red", "CI rot gemessen", 120_000);
    await measured(hub, merged, (r) => r.stand?.label === "merged", "gemergt gemessen", 20_000);

    await app.goto(`${hub.origin}/#/`);
    const topic = card(app, "CI-Arbeit").locator(".session-title");
    await expect(topic).toHaveText(title);
    expect(await topic.locator("b, img, strong, script").count()).toBe(0);
    await expect(standOf(app, "CI-Arbeit")).toHaveAttribute("data-stand-label", "ci-red");
    await expect(standOf(app, "CI-Arbeit")).toContainText(/PR #7/);
    await expect(standOf(app, "CI-Arbeit")).toContainText(/CI rot|CI red/);

    // Ein Merge setzt kein „erledigt“; das tut nur das Menü — und nur ein Mensch.
    await expect(standOf(app, "Merge-Arbeit")).toHaveAttribute("data-stand-label", "merged");
    await card(app, "Merge-Arbeit").locator(".row-menu-btn").click();
    await card(app, "Merge-Arbeit").getByRole("menuitem", { name: /^(Erledigt|Mark done)$/ }).click();
    await expect(standOf(app, "Merge-Arbeit")).toHaveAttribute("data-stand-label", "done");
    await card(app, "Merge-Arbeit").locator(".row-menu-btn").click();
    await card(app, "Merge-Arbeit").getByRole("menuitem", { name: /^(Erledigt aufheben|Undo done)$/ }).click();
    await expect(standOf(app, "Merge-Arbeit")).toHaveAttribute("data-stand-label", "merged");
  });

  test("Projektansicht: Zähler je Gruppe, blockierte Titel zuerst, Blockiert vor Still", async ({ app, hub }) => {
    test.setTimeout(120_000);
    projectGit(hub.alpha, "remote", "add", "origin", REMOTE);
    projectGit(hub.alpha, "update-ref", "refs/remotes/origin/main", "HEAD");
    projectGit(hub.alpha, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    const unfinished = await start(hub, hub.alpha, "Offen-im-Projekt", "worktree");
    const done = await start(hub, hub.alpha, "Erledigt-im-Projekt", "worktree");
    const blocked = await start(hub, hub.alpha, "Blockiert-im-Projekt", "worktree");
    const still = await start(hub, hub.beta, "Still-im-anderen-Projekt");
    // Die Datei kommt nach dem Start: die Messung kommt mit dem nächsten Intervall (30 s).
    await writeFile(join(hub.dataDir, "worktrees", unfinished, "offen.txt"), "noch nicht committet\n");
    await measured(hub, unfinished, (r) => r.stand?.label === "uncommitted", "nicht committet gemessen", 50_000);
    await measured(hub, done, (r) => r.stand?.label === "ready", "bereit gemessen");
    await measured(hub, blocked, (r) => r.workState?.outcome === "measured", "erste Messung");
    await measured(hub, still, (r) => r.stand?.label === "ready", "bereit gemessen");
    expect((await hub.api(`/api/sessions/${done}/done`, { body: { done: true } })).status).toBe(200);
    await rm(join(hub.dataDir, "worktrees", blocked), { recursive: true, force: true });
    await measured(hub, blocked, (r) => r.stand?.label === "workdir-missing", "Arbeitsordner fehlt gemessen", 50_000);
    await measured(hub, done, (r) => r.stand?.label === "done", "erledigt gemessen");

    await app.goto(`${hub.origin}/#/`);
    await app.getByRole("tab", { name: "Projekte" }).click();
    const alpha = app.locator(".project-card").filter({ hasText: "alpha" });
    const beta = app.locator(".project-card").filter({ hasText: "beta" });
    await expect(alpha.getByTestId("project-stand")).toHaveText(/1 (blockiert|blocked) · 1 (unfertig|unfinished) · 1 (erledigt|done)/);
    await expect(alpha.locator(".project-blocked")).toContainText("Blockiert-im-Projekt");
    await expect(beta.getByTestId("project-stand")).toHaveCount(0);
    expect(await alpha.count()).toBe(1);
    const order = await app.locator(".project-card").evaluateAll((cards) => cards.map((c) => c.textContent ?? ""));
    expect(order.findIndex((text) => text.includes("alpha"))).toBeLessThan(order.findIndex((text) => text.includes("beta")));
  });

  test("Session-Kopf: „Erledigt“ setzen und wieder aufheben", async ({ app, hub }) => {
    const id = await start(hub, hub.beta, "Kopf-Arbeit");
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const menu = app.locator(".session-menu summary");
    const toggle = app.getByTestId("session-done-toggle");
    const doneAt = async () => (await hub.api<{ doneAt: string | null }>(`/api/sessions/${id}`)).body.doneAt;
    await menu.click();
    await expect(toggle).toHaveText(/^(Erledigt|Mark done)$/);
    await toggle.click();
    await hub.until(async () => (await doneAt()) !== null, "erledigt gesetzt");
    if (!(await toggle.isVisible())) await menu.click();
    await expect(toggle).toHaveText(/^(Erledigt aufheben|Undo done)$/);
    await toggle.click();
    await hub.until(async () => (await doneAt()) === null, "erledigt aufgehoben");
  });

  test("Ohne Verbindung bleibt der letzte Stand an der Karte, mit Zeitstempel @desktop", async ({ app, hub }) => {
    await repo(join(dirname(hub.alpha), "stand-offline"), { ahead: 1 });
    const id = await start(hub, join(dirname(hub.alpha), "stand-offline"), "Offline-Arbeit");
    await measured(hub, id, (r) => r.stand?.label === "no-pr", "ohne PR gemessen");
    await app.goto(`${hub.origin}/#/`);
    await expect(standOf(app, "Offline-Arbeit")).toHaveAttribute("data-stand-label", "no-pr");

    await hub.kill("SIGKILL");
    const badge = app.getByTestId("badge-refresh");
    await expect(badge).toContainText("Getrennt", { timeout: 15_000 });
    await expect(badge).toContainText(/Daten vom .*\d{2}:\d{2}/);
    await expect(standOf(app, "Offline-Arbeit")).toHaveAttribute("data-stand-label", "no-pr");
    await expect(standOf(app, "Offline-Arbeit")).toContainText(/1 vor main|1 ahead of main/);
  });
});
