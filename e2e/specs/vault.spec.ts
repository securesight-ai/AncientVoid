import { test, expect } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";
import type { Page } from "@playwright/test";
import { readdirSync, readFileSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** EPIC-P49 (ADR-0063): Knowledge Vault — Picker, Liste, Editor, Fenster. */

async function pickVaultRoot(app: Page, hub: TestHub): Promise<string> {
  const vaultDir = join(hub.projectsDir, "notizen-vault");
  mkdirSync(vaultDir, { recursive: true });
  await app.goto(`${hub.origin}/#/notizen`);
  await expect(app.locator('[data-testid=vault-picker]')).toBeVisible();
  await app.getByRole("button", { name: "📁 projects" }).click();
  await app.getByRole("button", { name: "📁 notizen-vault" }).click();
  await app.locator('[data-testid=vault-choose]').click();
  await expect(app.locator('[data-testid=vault-pane]')).toBeVisible();
  return vaultDir;
}

test.describe("Knowledge Vault (EPIC-P49)", () => {
  test("Erstöffnen ohne Ordner: Picker, Wahl bleibt über Reload (SettingsStore)", async ({ app, hub }) => {
    await pickVaultRoot(app, hub);
    await app.reload();
    await expect(app.locator('[data-testid=vault-pane]')).toBeVisible();
    await expect(app.locator(".vault-title")).toContainText("notizen-vault");
  });

  test("Anlegen → Auto-Save → Reload: Inhalt steht; Suche filtert nach Name", async ({ app, hub }) => {
    await pickVaultRoot(app, hub);
    await app.getByRole("button", { name: "Neue Notiz" }).click();
    await app.getByLabel("Neue Notiz").fill("Wichtige Erkenntnis");
    await app.getByRole("button", { name: "Anlegen" }).click();
    await expect(app.locator(".vault-file-name")).toHaveText("Wichtige Erkenntnis.md");
    await expect(app.locator(".vault-textarea")).toBeVisible();
    await app.locator(".vault-textarea").fill("# Besser\n\nZwei Gedanken.\n");
    await expect(app.locator('[data-testid=vault-save-status]')).toHaveText("gespeichert", { timeout: 5_000 });
    await expect(app.getByRole("button", { name: "Speichern", exact: true })).toHaveCount(0);
    await app.getByTestId("vault-back").click();
    await app.getByRole("button", { name: "Neue Notiz" }).click();
    await app.getByLabel("Neue Notiz").fill("Andere Notiz");
    await app.getByRole("button", { name: "Anlegen" }).click();
    await app.getByTestId("vault-back").click();
    await app.locator('[data-testid=vault-search]').fill("Wichtig");
    await expect(app.locator(".vault-row").filter({ hasText: "Wichtige Erkenntnis.md" })).toBeVisible();
    await expect(app.locator(".vault-row").filter({ hasText: "Andere Notiz.md" })).toHaveCount(0);
    await app.reload();
    await app.locator(".vault-row").filter({ hasText: "Wichtige Erkenntnis.md" }).click();
    await app.getByRole("button", { name: "Bearbeiten" }).click();
    await expect(app.locator(".vault-textarea")).toHaveValue(/Besser/);
  });

  test("Stale-Revision: externe Änderung → Auto-Save verweigert sichtbar, kein stiller Verlust", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    await app.getByRole("button", { name: "Neue Notiz" }).click();
    await app.getByLabel("Neue Notiz").fill("Konflikt");
    await app.getByRole("button", { name: "Anlegen" }).click();
    await expect(app.locator(".vault-textarea")).toBeVisible();
    // Extern ändern, bevor der Editor speichert: Revision weicht ab.
    writeFileSync(join(dir, "Konflikt.md"), "Fassung B\n");
    await app.locator(".vault-textarea").fill("Fassung A");
    await expect(app.getByText("hat sich unterdessen geändert", { exact: false })).toBeVisible({ timeout: 5_000 });
    expect(readFileSync(join(dir, "Konflikt.md"), "utf8")).toBe("Fassung B\n");
    // EPIC-P128 T128.6: beide Fassungen behalten.
    await app.getByTestId("vault-conflict").getByRole("button", { name: "Beide behalten" }).click();
    await expect(app.locator(".vault-textarea")).toHaveValue("Fassung B\n");
    const copy = readdirSync(dir).find((name) => name.startsWith("Konflikt Kopie"));
    expect(copy).toBeDefined();
    await expect(app.getByRole("status").filter({ hasText: copy! })).toBeVisible();
    expect(readFileSync(join(dir, copy!), "utf8")).toBe("Fassung A");
    expect(readFileSync(join(dir, "Konflikt.md"), "utf8")).toBe("Fassung B\n");
  });

  test("Vorschau zeigt Markdown beim Schreiben: am Handy umschaltbar, breit daneben @desktop", async ({ app, hub }, info) => {
    writeFileSync(join(await pickVaultRoot(app, hub), "vorschau.md"), "alt\n");
    if (info.project.name === "desktop") await app.setViewportSize({ width: 1600, height: 900 });
    await app.goto(`${hub.origin}/#/notizen/datei/vorschau.md`);
    await app.reload();
    await app.getByRole("button", { name: "Bearbeiten" }).click();
    await app.locator(".vault-textarea").fill("# Titel\n\n- eins\n- zwei\n");
    const preview = app.getByTestId("vault-preview");
    if (info.project.name === "mobile") {
      await expect(preview).toBeHidden();
      await app.getByRole("button", { name: "Vorschau" }).click();
      await expect(app.locator(".vault-textarea")).toBeHidden();
    } else await expect(app.locator(".vault-textarea")).toBeVisible();
    await expect(preview.getByRole("heading", { name: "Titel" })).toBeVisible();
    await expect(preview.locator("li")).toHaveCount(2);
  });

  test("Entwurf übersteht Funkloch und Neuladen und geht danach hinaus", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "unterwegs.md"), "alt\n");
    await app.reload();
    await app.locator(".vault-row").filter({ hasText: "unterwegs.md" }).click();
    await app.getByRole("button", { name: "Bearbeiten" }).click();
    // Nur das Schreiben fällt aus, damit die Seite selbst neu laden kann.
    await app.route("**/api/vault/file?*", (route) => (route.request().method() === "PUT" ? route.abort() : route.fallback()));
    await app.locator(".vault-textarea").fill("im Zug geschrieben\n");
    await expect(app.getByTestId("vault-save-status")).toHaveText("ungespeichert, Entwurf auf diesem Gerät");
    await app.reload();
    await app.unroute("**/api/vault/file?*");
    expect(readFileSync(join(dir, "unterwegs.md"), "utf8")).toBe("alt\n");
    await app.getByRole("button", { name: "Weiterschreiben" }).click();
    await expect(app.locator(".vault-textarea")).toHaveValue("im Zug geschrieben\n");
    await expect(app.getByTestId("vault-save-status")).toHaveText("gespeichert");
    expect(readFileSync(join(dir, "unterwegs.md"), "utf8")).toBe("im Zug geschrieben\n");
  });

  test("Anheften stellt die Notiz nach oben, zuletzt genutzte Ordner stehen in der Ordnerwahl", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "a.md"), "a\n");
    writeFileSync(join(dir, "z.md"), "z\n");
    const other = join(hub.projectsDir, "zweiter-vault");
    mkdirSync(other, { recursive: true });
    await app.reload();
    await app.locator(".vault-row").filter({ hasText: "z.md" }).click();
    await app.getByRole("button", { name: "Anheften" }).click();
    await app.getByTestId("vault-back").click();
    await app.reload();
    await expect(app.locator(".vault-row").first()).toContainText("z.md");
    await app.getByRole("button", { name: "Ordner wechseln" }).click();
    await app.locator("[data-testid=vault-path-input]").fill(other);
    await app.locator("[data-testid=vault-path-apply]").click();
    await expect(app.locator(".vault-title")).toContainText("zweiter-vault");
    await app.getByRole("button", { name: "Ordner wechseln" }).click();
    await app.getByRole("region", { name: "Zuletzt genutzt" }).getByRole("button", { name: /notizen-vault/ }).click();
    await expect(app.locator(".vault-title")).toContainText("notizen-vault");
    await expect(app.locator(".vault-row").first()).toContainText("z.md");
  });

  test("Nicht-markdown nur anschaubar; md mit Ansehen/Bearbeiten", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "liste.csv"), "a;b\n1;2\n");
    await app.reload();
    await app.locator(".vault-row").filter({ hasText: "liste.csv" }).click();
    await expect(app.locator('[data-testid=file-viewer]')).toBeVisible();
    await expect(app.getByRole("button", { name: "Bearbeiten" })).toHaveCount(0);
  });

  test("Datei-Deep-Link und eigenes Fenster", async ({ app, hub, context }) => {
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "notiz.md"), "# Gemerkt\n\nInhalt.\n");
    await app.goto(`${hub.origin}/#/notizen/datei/notiz.md`);
    await expect(app.locator(".vault-file-name")).toContainText("notiz.md");
    const popupP = context.waitForEvent("page");
    await app.getByRole("button", { name: "Datei in eigenes Fenster" }).click();
    const popup = await popupP;
    await popup.waitForLoadState();
    expect(popup.url()).toContain("/notizen/datei/notiz.md");
    await expect(popup.locator(".vault-file-name")).toContainText("notiz.md");
    await expect(popup.locator(".dock, .split-list, .tile-bar")).toHaveCount(0);
  });
});

test.describe("Vault-Root frei wählbar (EPIC-P51 T51.3, ADR-0063-Ergänzung)", () => {
  test("Pfad-Eingabe: Ordner außerhalb der Startpunkte wird Vault-Root", async ({ app, hub }) => {
    const outside = mkdtempSync(join(tmpdir(), "av-vault-aussen-"));
    expect(outside.startsWith(hub.projectsDir)).toBe(false);
    await app.goto(`${hub.origin}/#/notizen`);
    await expect(app.locator('[data-testid=vault-picker]')).toBeVisible();
    await app.locator('[data-testid=vault-path-input]').fill(outside);
    await app.locator('[data-testid=vault-path-apply]').click();
    await expect(app.locator('[data-testid=vault-pane]')).toBeVisible();
    await expect(app.locator(".vault-title")).toContainText("av-vault-aussen-");
  });

  test("Ablehnung mit Klartext-Grund statt stiller 422 (unbekannter Pfad, Hub-Datenverzeichnis)", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/notizen`);
    await expect(app.locator('[data-testid=vault-picker]')).toBeVisible();
    await app.locator('[data-testid=vault-path-input]').fill("/gibt/es/nicht");
    await app.locator('[data-testid=vault-path-apply]').click();
    await expect(app.locator(".vault-picker .files-error")).toContainText("Ordner nicht gefunden");
    await expect(app.locator('[data-testid=vault-pane]')).toHaveCount(0);
    await app.locator('[data-testid=vault-path-input]').fill(hub.dataDir);
    await app.locator('[data-testid=vault-path-apply]').click();
    await expect(app.locator(".vault-picker .files-error")).toContainText("Datenverzeichnis des Hubs");
    await expect(app.locator('[data-testid=vault-pane]')).toHaveCount(0);
  });

  test("Ordner-Symlink erscheint im Picker und führt zum Ziel", async ({ app, hub }) => {
    const ziel = join(hub.projectsDir, "echtes-ziel");
    mkdirSync(ziel, { recursive: true });
    writeFileSync(join(ziel, "via-link.md"), "# Link\n");
    const vaultDir = join(hub.projectsDir, "notizen-vault");
    mkdirSync(vaultDir, { recursive: true });
    symlinkSync(ziel, join(vaultDir, "link-ziel"));
    await app.goto(`${hub.origin}/#/notizen`);
    await expect(app.locator('[data-testid=vault-picker]')).toBeVisible();
    await app.getByRole("button", { name: "📁 projects" }).click();
    await app.getByRole("button", { name: "📁 notizen-vault" }).click();
    await expect(app.getByRole("button", { name: "📁 link-ziel" })).toBeVisible();
    await app.getByRole("button", { name: "📁 link-ziel" }).click();
    await app.locator('[data-testid=vault-choose]').click();
    await expect(app.locator('[data-testid=vault-pane]')).toBeVisible();
    await expect(app.locator(".vault-row").filter({ hasText: "via-link.md" })).toBeVisible();
  });

  test("Aktueller Vault-Root ist in den Startpunkten als solcher markiert", async ({ app, hub }) => {
    await pickVaultRoot(app, hub);
    await app.getByRole("button", { name: "Ordner wechseln" }).click();
    await expect(app.locator('[data-testid=vault-picker]')).toBeVisible();
    const row = app.locator(".vault-row").filter({ hasText: "notizen-vault" });
    await expect(row).toContainText("Aktueller Ordner");
    await expect(row).not.toContainText("Startpunkt");
  });

  test("Ordner wechseln: Liste, Selektion und Label folgen dem neuen Root @desktop", async ({ app, hub }) => {
    const dirA = join(hub.projectsDir, "notizen-vault");
    const dirB = join(hub.projectsDir, "zweiter-vault");
    mkdirSync(dirA, { recursive: true });
    mkdirSync(dirB, { recursive: true });
    writeFileSync(join(dirA, "alte-notiz.md"), "# Alt\n");
    writeFileSync(join(dirB, "neue-notiz.md"), "# Neu\n");
    await pickVaultRoot(app, hub);
    // Alte Datei öffnen (setzt auch den Deep-Link-Hash), dann den Root wechseln.
    await app.locator(".vault-row").filter({ hasText: "alte-notiz.md" }).click();
    await expect(app.locator(".vault-file-name")).toContainText("alte-notiz.md");
    const back = app.getByTestId("vault-back");
    if (await back.isVisible()) await back.click();
    await app.getByRole("button", { name: "Ordner wechseln" }).click();
    await expect(app.locator('[data-testid=vault-picker]')).toBeVisible();
    await app.getByRole("button", { name: "📁 projects" }).click();
    await app.getByRole("button", { name: "📁 zweiter-vault" }).click();
    await app.locator('[data-testid=vault-choose]').click();
    await expect(app.locator('[data-testid=vault-pane]')).toBeVisible();
    await expect(app.locator(".vault-row").filter({ hasText: "neue-notiz.md" })).toBeVisible();
    await expect(app.locator(".vault-row").filter({ hasText: "alte-notiz.md" })).toHaveCount(0);
    await expect(app.locator(".vault-row.active")).toHaveCount(0);
    await expect(app.locator(".vault-title")).toContainText("zweiter-vault");
    await expect(app).toHaveURL(/#\/notizen$/);
  });
});

/** Nutzerwunsch 29.11.2026: den Inhalt einer Datei mit einem Tipp in die Zwischenablage —
 * auf dem Handy gibt es kein „alles markieren“ über den Dateiinhalt. ADR-0090: der eine Weg
 * (`copyIntoShelf`) — System-Zwischenablage plus eine Stufe in der Ablage. */
test.describe("Dateiinhalt kopieren", () => {
  test("Ansicht: ein Tipp legt den ganzen Dateiinhalt in Zwischenablage und Ablage", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    const inhalt = "# Gemerkt\n\nErste Zeile.\nUmlaute: äöüß — und ein „Anführungszeichen“.\n";
    writeFileSync(join(dir, "kopieren.md"), inhalt);
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: hub.origin });
    await app.reload();
    await app.locator(".vault-row").filter({ hasText: "kopieren.md" }).click();
    await expect(app.locator('[data-testid=file-viewer]')).toBeVisible();
    await app.getByTestId("vault-copy").click();
    await expect(app.getByTestId("vault-copy")).toHaveText("Kopiert");
    expect(await app.evaluate(() => navigator.clipboard.readText())).toBe(inhalt);
    // Die Ablage trimmt (ADR-0090), der System-Clipboard bekommt die Datei Byte für Byte.
    const ablage = await app.evaluate(() => JSON.parse(localStorage.getItem("ancientvoid.clipboard-shelf.v1") ?? "[]"));
    expect(ablage.some((e: { text: string; origin: string }) => e.text === inhalt.trim() && e.origin === "text")).toBe(true);
  });

  test("Bearbeiten: kopiert wird der Text im Fenster — auch der noch ungespeicherte (offline bewiesen)", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "entwurf.md"), "gespeichert\n");
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: hub.origin });
    await app.reload();
    await app.locator(".vault-row").filter({ hasText: "entwurf.md" }).click();
    await app.getByRole("button", { name: "Bearbeiten" }).click();
    // Offline: der Auto-Save kann nicht laufen, auf der Platte steht weiter die alte Fassung.
    await app.context().setOffline(true);
    try {
      await app.locator(".vault-textarea").fill("gespeichert\nnoch nicht gespeichert\n");
      await expect(app.locator(".graph-banner")).toContainText("Offline");
      await app.getByTestId("vault-copy").click();
      await expect(app.getByTestId("vault-copy")).toHaveText("Kopiert");
      expect(await app.evaluate(() => navigator.clipboard.readText())).toBe("gespeichert\nnoch nicht gespeichert\n");
    } finally {
      await app.context().setOffline(false);
    }
  });

  test("Binärdatei und über 1 MiB: ehrlich abgelehnt statt Müll in der Zwischenablage", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "bild.bin"), Buffer.from([0, 1, 2, 3, 0, 255, 10, 13]));
    writeFileSync(join(dir, "gross.md"), `# Groß\n${"x".repeat(1024 * 1024)}`);
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: hub.origin });
    await app.reload();
    await app.locator(".vault-row").filter({ hasText: "bild.bin" }).click();
    await app.getByTestId("vault-copy").click();
    await expect(app.getByTestId("vault-copy")).toHaveText("Kein Text — nicht kopierbar");
    await app.getByTestId("vault-back").click();
    await app.locator(".vault-row").filter({ hasText: "gross.md" }).click();
    await app.getByTestId("vault-copy").click();
    await expect(app.getByTestId("vault-copy")).toHaveText("Zu groß zum Kopieren");
  });
});

test.describe("Notizen-Layout (EPIC-P49)", () => {
  test("Handy: Datei hat Platz, Suche bleibt erreichbar und Liste kehrt zurück", async ({ app, hub }) => {
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "a.md"), "# A\n");
    writeFileSync(join(dir, "b.md"), "# B\n");
    await app.reload();
    const row = app.locator(".vault-row").filter({ hasText: "a.md" });
    await row.click();
    await expect(row).toBeHidden();
    await expect(app.getByTestId("vault-search")).toBeHidden();

    const viewer = app.getByTestId("file-viewer");
    await viewer.getByRole("button", { name: "Text", exact: true }).click();
    const text = viewer.getByTestId("file-text");
    await expect(text).toHaveText("# A");
    const bounds = (await text.boundingBox())!;
    expect(bounds.width).toBeGreaterThan(app.viewportSize()!.width * 0.8);
    await expect(viewer.getByTestId("file-pager-range")).toHaveCount(0);

    const search = viewer.getByRole("button", { name: "Suchen", exact: true });
    await search.click();
    await expect(viewer.getByRole("textbox", { name: "In Datei suchen" })).toBeVisible();

    await app.getByRole("button", { name: "Bearbeiten" }).click();
    await expect(app.locator(".vault-textarea")).toBeVisible();
    // Input und Klick im selben Browser-Task: Der Debounce kann noch nicht ausgelöst haben.
    await app.evaluate(() => {
      const area = document.querySelector<HTMLTextAreaElement>(".vault-textarea")!;
      area.value = "# A\n\nfrisch getippt\n";
      area.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector<HTMLButtonElement>(".vault-back")!.click();
    });
    await expect(row).toBeVisible();
    await expect(app).toHaveURL(/#\/notizen$/);
    expect(readFileSync(join(dir, "a.md"), "utf8")).toBe("# A\n\nfrisch getippt\n");
    await app.goBack();
    await expect(viewer.getByTestId("md-view")).toContainText("frisch getippt");
  });

  test("Datei und Liste stehen auf breitem Bildschirm nebeneinander @desktop", async ({ app, hub }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Breites Desktop-Layout");
    const dir = await pickVaultRoot(app, hub);
    writeFileSync(join(dir, "a.md"), "# A\n");
    await app.reload();
    const row = app.locator(".vault-row").filter({ hasText: "a.md" });
    await row.click();
    const viewer = app.getByTestId("file-viewer");
    await expect(row).toBeVisible();
    await expect(viewer).toBeVisible();
    const rowBounds = (await row.boundingBox())!;
    const fileBounds = (await viewer.boundingBox())!;
    expect(fileBounds.x).toBeGreaterThanOrEqual(rowBounds.x + rowBounds.width);
  });
});

/** EPIC-P128 T128.25 (AC-P128-22): Entwurf B am PC, Entwurf A am Handy. */
test("Sammlungskopf, Gruppen und Blatt folgen dem Entwurf @desktop", async ({ app, hub }, info) => {
  const dir = await pickVaultRoot(app, hub);
  for (const name of ["a", "b", "c"]) writeFileSync(join(dir, `${name}.md`), `# ${name}\n`);
  await app.reload();
  const head = app.locator(".vault-collection");
  await expect(head).toContainText("3 Notizen");
  await expect(app.getByRole("region", { name: "Alle Notizen" }).locator(".vault-row")).toHaveCount(3);
  await app.locator(".vault-row").filter({ hasText: "b.md" }).click();
  await app.getByRole("button", { name: "Anheften" }).click();
  const sheet = app.locator(".vault-file");
  await expect(sheet.getByRole("heading", { name: "b", exact: true, level: 3 })).toBeVisible();
  await expect(sheet).toContainText("Zuletzt bearbeitet");
  if (info.project.name === "desktop") {
    await expect(app.getByRole("region", { name: "Angeheftet" }).locator(".vault-row")).toHaveText(/b\.md/);
    const index = (await app.locator(".vault-index").boundingBox())!;
    const file = (await sheet.boundingBox())!;
    expect(file.x).toBeGreaterThanOrEqual(index.x + index.width);
    await expect(app.getByTestId("vault-back")).toBeHidden();
  } else {
    await expect(app.locator(".vault-index")).toBeHidden();
    await expect(app.getByTestId("vault-back")).toHaveText("notizen-vault · Notizen wechseln");
  }
  await app.getByRole("button", { name: "Neue Notiz" }).click();
  await expect(app.getByLabel("Neue Notiz")).toBeFocused();
  await app.keyboard.press("Escape");
  await expect(app.getByLabel("Neue Notiz")).toHaveCount(0);
});
