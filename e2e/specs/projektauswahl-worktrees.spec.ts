import { join } from "node:path";
import { expect, test } from "../support/fixtures.ts";
import { projectGit } from "../support/project-git.ts";

/**
 * BUG-0388: ein Git-Worktree unter den projectRoots trägt seinen Branch und steht
 * in der Projektauswahl als Variante unter seinem Haupt-Checkout. Rezept und
 * Fixtures: docs/testing-e2e.md, `TestHub` (alpha) und `projectGit` in e2e/support.
 */
test.describe("Projektauswahl mit Worktrees (BUG-0388)", () => {
  test("Variante steht mit Branch und Kennzeichnung unter dem Hauptprojekt", async ({ app, hub }) => {
    const worktree = join(hub.projectsDir, "alpha-variante");
    projectGit(hub.alpha, "worktree", "add", "-q", "-b", "feat/bug-0388", worktree);

    const liste = await hub.api<{ projects: { name: string; branch: string | null; isWorktree: boolean; worktreeOf: string | null }[] }>("/api/projects");
    const variante = liste.body.projects.find((p) => p.name === "alpha-variante");
    expect(variante).toMatchObject({ branch: "feat/bug-0388", isWorktree: true, worktreeOf: hub.alpha });

    await app.getByRole("button", { name: "Neue Session" }).click();
    // Das nativ gerenderte optgroup führt Playwrights A11y-Baum nicht: über label/Wert prüfen.
    const auswahl = app.getByRole("combobox", { name: "Projekt" });
    const gruppe = auswahl.locator("optgroup").and(auswahl.locator('[label="alpha (main)"]'));
    await expect(gruppe).toHaveCount(1);
    await expect(gruppe.locator("option")).toHaveText(["alpha (main)", "alpha · alpha-variante (feat/bug-0388) — Worktree"]);
    await expect(gruppe.locator("option").first()).toHaveAttribute("value", hub.alpha);
    const option = gruppe.locator("option").nth(1);
    await expect(option).toHaveAttribute("value", worktree);
    // beta hat keinen Worktree: bleibt eine flache Option ohne Gruppe.
    await expect(auswahl.locator("option")).toHaveText(["alpha (main)", "alpha · alpha-variante (feat/bug-0388) — Worktree", "beta (main)"]);

    await auswahl.selectOption(worktree);
    await expect(app.locator("input[placeholder='/home/user/repo']")).toHaveValue(worktree);
  });
});
