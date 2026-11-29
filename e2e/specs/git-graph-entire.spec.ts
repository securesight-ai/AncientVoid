import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/**
 * EPIC-P91 T91.9/T91.11 (ADR-0132): Entire neben der Git-Seite. Die CLI ist die
 * Attrappe `e2e/support/bin/entire`, die im PATH des Test-Hubs vorn liegt; sie
 * wird nur erreicht, weil `origin` hier auf github.com zeigt (kein Netzzugriff).
 */
test.skip(process.platform === "win32", "Die entire-Attrappe ist ein Shebang-Skript im PATH.");

const CP_DARK = "01M8MA2994ZYBZMZSSV81C6W25";
const CP_MAIN = "a3b2c4d5e6f7";

/** Zwei Branches mit Checkpoint-Trailern; erst nach der Session bekommt das Projekt sein GitHub-Remote. */
async function setup(hub: TestHub): Promise<{ id: string; darkSha: string; mainSha: string }> {
  const git = (...args: string[]) => execFileSync("git", ["-C", hub.alpha, "-c", "user.email=e2e@ancientvoid.local", "-c", "user.name=e2e", ...args]).toString().trim();
  const commit = (file: string, subject: string, checkpoint?: string) => {
    writeFileSync(join(hub.alpha, file), `${subject}\n`);
    git("add", file);
    git("commit", "-q", "-m", subject, ...(checkpoint ? ["-m", `Entire-Checkpoint: ${checkpoint}`] : []));
    return git("rev-parse", "HEAD");
  };
  git("switch", "-q", "-c", "ralph/BUG-0001");
  const darkSha = commit("dark.txt", "dark: Fehler behoben", CP_DARK);
  git("switch", "-q", "main");
  const mainSha = commit("main.txt", "main: Arbeit am Hauptzweig", CP_MAIN);
  commit("plain.txt", "ohne Checkpoint");
  const id = await hub.createSession({ adapter: "dummy", prompt: "Trails", workspaceMode: "direct", confirmDirty: true });
  git("remote", "add", "origin", "https://github.com/acme/alpha.git");
  return { id, darkSha, mainSha };
}

function scenario(hub: TestHub, steps: Record<string, unknown>): void {
  mkdirSync(hub.entireDir, { recursive: true });
  writeFileSync(join(hub.entireDir, "scenario.json"), JSON.stringify(steps));
}

const calls = (hub: TestHub): string[][] => {
  const file = join(hub.entireDir, "calls.jsonl");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((line) => (JSON.parse(line) as { args: string[] }).args) : [];
};

function connected(darkSha: string): Record<string, unknown> {
  const head = (number: number, title: string, status: string) => ({ id: `t${number}`, number, title, body: `Absicht von Trail ${number}.`, status, phase: "building", url: `https://entire.io/gh/acme/_/trails/${number}` });
  return {
    "trail list": { json: { items: [head(7, "Ralph dark: BUG-0001", "open"), head(8, "Alter Zweig", "merged")], nextPageToken: "mehr" } },
    "trail show 7": {
      json: {
        id: "t7",
        changes: [{
          number: 12, repository: "alpha", branch: "ralph/BUG-0001", base: "main", status: "open", readyForReview: true, url: "https://entire.io/gh/acme/_/trails/7/changes/alpha/12",
          mergeability: { mergeable: false, gates: [{ gate_key: "approvals", gate_type: "approvals", blocking: true, status: "completed", outcome: "failed", rationale: "1 Freigabe fehlt", finding_count: 2, reviewers: [{ login: "reviewer", state: "pending" }] }] },
        }],
      },
    },
    "trail show 8": { json: { id: "t8", changes: [{ number: 3, repository: "alpha", branch: "feat/geloescht", status: "merged" }] } },
    "trail timeline 7": {
      json: {
        items: [
          { kind: "commit", occurredAt: "2026-11-29T09:00:00Z", actor: { login: "ralph" }, title: "Fehler behoben", commitSha: darkSha, additions: 3, deletions: 1, agents: ["Claude Code"] },
          { kind: "review", occurredAt: "2026-11-29T08:30:00Z", findingCount: 2, title: "Review ohne Commit" },
          { kind: "neu", occurredAt: "2026-11-29T08:00:00Z", additions: "viele" },
        ],
        incomplete: true,
        nextPageToken: "weiter",
      },
    },
    "trail timeline 8": { stderr: "Timeline kaputt", exit: 1 },
    [`checkpoint explain ${CP_DARK}`]: {
      json: { checkpoint_id: CP_DARK, branch: "ralph/BUG-0001", sessions: [{ session_id: "s1", agent: "Claude Code", model: "opus-e2e", created_at: "2026-11-29T09:00:00Z", token_usage: { input_tokens: 111, output_tokens: 222, cache_read_tokens: 333, cache_creation_tokens: 444, api_call_count: 5 } }] },
    },
  };
}

async function openGit(app: Page, hub: TestHub, id: string): Promise<void> {
  await app.goto(`${hub.origin}/#/sessions/${id}/git`);
  await expect(app.locator(".git-graph-row").first()).toBeVisible({ timeout: 15_000 });
}

test.describe("Entire-Trails neben Git", () => {
  test("AC-P91-7/-9: Spalte rechts neben dem Graphen, Einträge zeilengenau in Lane-Farbe @desktop", async ({ app, hub }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Die Spalte gibt es ab 700 px Flächenbreite.");
    const { id, darkSha } = await setup(hub);
    scenario(hub, connected(darkSha));
    await openGit(app, hub, id);

    await expect(app.getByTestId("entire-status").first()).toContainText("gh/acme/alpha");
    await expect(app.getByTestId("entire-status").first()).toContainText("Liste gekappt");
    const row = app.locator(`.git-graph-row[data-sha="${darkSha}"]`);
    const entry = row.locator('[data-testid="trail-cell"] > .trail-timeline > [data-testid="trail-entry"]');
    await expect(entry).toContainText("Fehler behoben");
    await expect(app.getByTestId("trail-open")).toHaveCount(0);

    // Je Branch ein Band an seiner Spitze: Absicht, Status, Gates/Findings, Approvals, Dark-Abzeichen.
    const overview = app.getByTestId("trail-overview");
    const band = row.locator('[data-testid="trail-band"][data-trail="7"]');
    await expect(band).toContainText("Absicht von Trail 7.");
    await expect(band).toContainText("Gates: 1 · Findings: 2");
    await expect(band.getByTestId("trail-approvals")).toContainText("reviewer: pending");
    await expect(band.getByTestId("trail-dark")).toHaveText("Dark-Lauf · Ralph");
    await band.locator("summary").click();
    await expect(band.getByTestId("trail-gate")).toContainText("1 Freigabe fehlt");
    // Nichts fällt still weg.
    await expect(band.getByTestId("trail-unplaced").getByTestId("trail-entry")).toHaveCount(2);
    await expect(band).toContainText("Unlesbarer Eintrag");
    await expect(band).toContainText("Timeline unvollständig");
    await expect(band).toContainText("Timeline gekappt");
    // Branch nicht im Verlauf: das Band steht im Kopf der Spalte, mit dem Grund seiner Timeline.
    const orphan = overview.locator('[data-testid="trail-band"][data-trail="8"]');
    await expect(orphan).toContainText("Branch liegt nicht im geladenen Verlauf");
    await expect(orphan.getByTestId("timeline-failed")).toContainText("Timeline kaputt");
    await expect(orphan.getByTestId("trail-dark")).toHaveCount(0);

    // Geometrie (AC-P91-9): Spalte rechts vom Commit-Text, Eintrag innerhalb seiner Zeile,
    // Spurfarbe wie der Punkt, Spurfläche so hoch wie die Zeile.
    const geometry = await app.evaluate((sha) => {
      const rows = [...document.querySelectorAll<HTMLElement>(".git-graph-row")];
      const box = (el: Element) => el.getBoundingClientRect();
      const row = rows.find((r) => r.dataset.sha === sha)!;
      const entry = row.querySelector('[data-testid="trail-entry"]')!;
      const paint = document.createElement("span");
      paint.style.color = row.querySelector("circle")!.getAttribute("fill")!;
      row.append(paint);
      const dotColor = getComputedStyle(paint).color;
      paint.remove();
      const overview = document.querySelector<HTMLElement>('[data-testid="trail-overview"]')!;
      return {
        viewportHeight: innerHeight,
        pane: box(document.querySelector(".git-graph-pane")!),
        overview: box(overview),
        legend: box(document.querySelector('[data-testid="git-graph-legend"]')!),
        band: box(row.querySelector('[data-testid="trail-band"]')!),
        row: box(row),
        entry: box(entry),
        dot: box(row.querySelector("circle")!),
        entryColor: getComputedStyle(entry).borderLeftColor,
        dotColor,
        rows: rows.map((r) => ({
          height: box(r).height,
          rails: box(r.querySelector(".git-graph-rails svg")!).height,
          bodyRight: box(r.querySelector(".git-graph-body")!).right,
          cellLeft: box(r.querySelector('[data-testid="trail-cell"]')!).left,
          cellRight: box(r.querySelector('[data-testid="trail-cell"]')!).right,
          width: r.scrollWidth - r.clientWidth,
        })),
      };
    }, darkSha);
    console.log(`P91 Desktop ${JSON.stringify(geometry)}`);
    expect(geometry.entry.top).toBeGreaterThanOrEqual(geometry.row.top);
    expect(geometry.entry.bottom).toBeLessThanOrEqual(geometry.row.bottom);
    expect(geometry.entry.top - geometry.row.top).toBeLessThanOrEqual(8);
    expect(geometry.entry.top).toBeLessThanOrEqual(geometry.dot.bottom);
    expect(geometry.entryColor).toBe(geometry.dotColor);
    expect(geometry.overview.right).toBeLessThanOrEqual(geometry.pane.right + 1);
    // Der Kopf der Spalte steht über den Zellen, neben der Legende, und bleibt niedrig;
    // ein Band an der Zeile ist ebenfalls gedeckelt.
    expect(Math.abs(geometry.overview.left - geometry.rows[0]!.cellLeft)).toBeLessThanOrEqual(2);
    expect(geometry.legend.right).toBeLessThanOrEqual(geometry.overview.left);
    expect(geometry.overview.height).toBeLessThanOrEqual(geometry.viewportHeight * 0.3 + 1);
    expect(geometry.band.height).toBeLessThanOrEqual(geometry.viewportHeight * 0.4 + 1);
    expect(geometry.band.top).toBeGreaterThanOrEqual(geometry.entry.bottom);
    expect(geometry.band.bottom).toBeLessThanOrEqual(geometry.row.bottom);
    for (const r of geometry.rows) {
      expect(r.cellLeft).toBeGreaterThanOrEqual(r.bodyRight);
      expect(r.cellRight).toBeLessThanOrEqual(geometry.pane.right + 1);
      expect(Math.abs(r.rails - r.height)).toBeLessThanOrEqual(1);
      expect(r.width).toBeLessThanOrEqual(0);
    }
    await app.screenshot({ path: "test-results/p91-trail-spalte-desktop.png" });

    // Klick auf Checkpoint → Details; Dateien aus Git.
    await row.getByTestId("checkpoint-badge").click();
    const details = app.getByTestId("checkpoint-details");
    await expect(details.getByTestId("checkpoint-session")).toContainText("Claude Code · opus-e2e");
    await expect(details.getByTestId("checkpoint-session")).toContainText("333");
    await expect(details.getByTestId("checkpoint-files")).toContainText("dark.txt");
    await details.getByTestId("checkpoint-files").getByRole("button", { name: /dark\.txt/ }).click();
    await expect(details).toHaveCount(0);
    await expect(app.locator('[data-testid="files-sidebar"]')).toBeVisible({ timeout: 10_000 });

    // Nur lesend.
    const commands = calls(hub).map((args) => `${args[0]} ${args[1]}`);
    expect(commands).toContain("trail list");
    expect(commands.filter((c) => !["trail list", "trail show", "trail timeline", "checkpoint explain"].includes(c))).toEqual([]);
  });

  test("AC-P91-9: am Handy liegt der Trail im Blatt, der Graph behält die Breite", async ({ app, hub }) => {
    const { id, darkSha } = await setup(hub);
    scenario(hub, connected(darkSha));
    await openGit(app, hub, id);
    const open = app.getByTestId("trail-open");
    await expect(open).toHaveText("Trails (2)");
    await expect(app.getByTestId("trail-cell")).toHaveCount(0);
    await expect(app.getByTestId("trail-overview")).toHaveCount(0);
    await open.click();
    const sheet = app.getByTestId("trail-sheet");
    const band = sheet.locator('[data-testid="trail-band"][data-trail="7"]');
    await expect(band.getByTestId("trail-dark")).toBeVisible();
    await expect(band.getByTestId("trail-entry")).toHaveCount(3);
    await expect(band.getByTestId("trail-entry").first()).toContainText("dark: Fehler behoben");

    // Gemessen wird nach dem Einflug. Die Tiefenebene (61-depth3d.css) vergrößert jedes Blatt leicht
    // über den Rand hinaus; deshalb zählt, ob Inhalt und Bedienelemente im Bild liegen.
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const geometry = await app.evaluate(() => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
      };
      const sheet = document.querySelector<HTMLElement>('[data-testid="trail-sheet"]')!;
      const hit = (el: Element) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return at === el || el.contains(at);
      };
      return {
        viewport: { width: innerWidth, height: innerHeight },
        sheet: box(sheet),
        content: [...sheet.querySelectorAll(".trail-sheet-head, .trail-band, .trail-entry, .trail-checkpoint")].map(box),
        overflowX: sheet.scrollWidth - sheet.clientWidth,
        pageOverflowX: document.documentElement.scrollWidth - innerWidth,
        closeFree: hit(sheet.querySelector(".tool-pane-close")!),
        body: box(document.querySelector(".git-graph-body")!),
        pane: box(document.querySelector(".git-graph-pane")!),
        rows: [...document.querySelectorAll(".git-graph-row")].map((r) => ({ height: box(r).height, rails: box(r.querySelector(".git-graph-rails svg")!).height })),
      };
    });
    console.log(`P91 Handy ${JSON.stringify(geometry)}`);
    expect(geometry.sheet.top).toBeGreaterThanOrEqual(0);
    expect(geometry.content.length).toBeGreaterThan(5);
    for (const item of geometry.content) {
      expect(item.left).toBeGreaterThanOrEqual(0);
      expect(item.right).toBeLessThanOrEqual(geometry.viewport.width);
    }
    expect(geometry.overflowX).toBeLessThanOrEqual(0);
    expect(geometry.pageOverflowX).toBeLessThanOrEqual(0);
    expect(geometry.closeFree).toBe(true);
    expect(geometry.body.right).toBeGreaterThanOrEqual(geometry.pane.right - 1);
    for (const r of geometry.rows) expect(Math.abs(r.rails - r.height)).toBeLessThanOrEqual(1);
    await app.screenshot({ path: "test-results/p91-trail-blatt-handy.png" });

    // Checkpoint aus dem Blatt: Details darüber, Esc schließt nur sie.
    await band.getByTestId("checkpoint-badge").click();
    const details = app.getByTestId("checkpoint-details");
    await expect(details.getByTestId("checkpoint-session")).toContainText("opus-e2e");
    await app.keyboard.press("Escape");
    await expect(details).toHaveCount(0);
    await expect(sheet).toBeVisible();
    // Der Fokus kehrt zum Auslöser zurück — damit ist das obere Blatt auch aus dem Esc-Stapel.
    await expect(band.getByTestId("checkpoint-badge")).toBeFocused();
    await app.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("AC-P91-7/-8: ohne Entire-Login bleiben Abzeichen und Git-Seite nutzbar @desktop", async ({ app, hub }) => {
    const { id, darkSha, mainSha } = await setup(hub);
    await openGit(app, hub, id);
    await expect(app.getByTestId("entire-status")).toHaveText("Entire nicht verbunden: nicht angemeldet („entire login“).");
    await expect(app.getByTestId("trail-open")).toHaveCount(0);
    await expect(app.getByTestId("trail-cell")).toHaveCount(0);
    await expect(app.getByTestId("checkpoint-badge")).toHaveCount(2);
    const row = app.locator(`.git-graph-row[data-sha="${mainSha}"]`);
    await expect(row.getByTestId("checkpoint-badge")).toHaveAttribute("data-checkpoint", CP_MAIN);
    await expect(app.locator(`.git-graph-row[data-sha="${darkSha}"]`).getByTestId("checkpoint-badge")).toHaveAttribute("data-checkpoint", CP_DARK);
    await row.getByTestId("checkpoint-badge").click();
    const details = app.getByTestId("checkpoint-details");
    await expect(details.getByTestId("checkpoint-unavailable")).toContainText("Entire nicht verbunden");
    await expect(details.getByTestId("checkpoint-files")).toContainText("main.txt");
    await app.keyboard.press("Escape");
    await row.locator(".git-graph-commit").click();
    await expect(app.getByTestId("git-graph-files")).toContainText("main.txt");
    // Die Attrappe wurde erreicht — nicht eine echte CLI auf diesem Rechner.
    expect(calls(hub).map((args) => `${args[0]} ${args[1]}`)).toEqual(["trail list", "checkpoint explain"]);
  });

  test("AC-P91-8: hängt Entire, steht der Graph trotzdem sofort @desktop", async ({ app, hub }) => {
    const { id } = await setup(hub);
    scenario(hub, { "trail list": { sleepMs: 8_000, json: { items: [] } } });
    await openGit(app, hub, id);
    // Graph und Abzeichen sind da, während Entire noch gefragt wird.
    await expect(app.getByTestId("entire-status")).toHaveAttribute("data-state", "loading");
    await expect(app.getByTestId("checkpoint-badge")).toHaveCount(2);
    await app.locator(".git-graph-commit").first().click();
    await expect(app.getByTestId("git-graph-files")).toBeVisible();
    await expect(app.getByTestId("entire-status")).toHaveAttribute("data-state", "loading");
    await expect(app.getByTestId("entire-status")).toContainText("Entire verbunden, keine Trails", { timeout: 15_000 });
  });
});
