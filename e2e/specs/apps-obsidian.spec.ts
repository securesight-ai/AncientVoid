import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { dockGo, expect, test } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";
import { seed } from "../support/apps.ts";

/**
 * EPIC-P115 T115.5: Obsidian als App auf diesem Gerät (Regel 5 des Epics). Obsidian ist im Test nicht installiert:
 * die Übergabe wird am Öffnungsaufruf aufgezeichnet — der Klick auf den Link ergibt genau das Ziel, ohne dass die
 * PWA die Seite verlässt. Die Notiz bleibt erreichbar, auch wenn dieses Gerät keine Zuordnung hat (AC-P115-7).
 */
const VAULT = "Mein Team";
const VAULT_ONLY = `obsidian://open?vault=${encodeURIComponent(VAULT)}`;
const OBSIDIAN_ID = "5d0f4e92-1a6b-4c3d-8e7f-9a2b4d8c6a0f";
const NOTE_A = "Plan/A & B.md";
const NOTE_B = "Plan/Überblick Ä.md";

async function pickVaultRoot(app: Page, hub: TestHub): Promise<string> {
  const vaultDir = join(hub.projectsDir, "notizen-vault");
  mkdirSync(join(vaultDir, "Plan"), { recursive: true });
  writeFileSync(join(vaultDir, NOTE_A), "# Plan\n");
  writeFileSync(join(vaultDir, NOTE_B), "# Überblick\n");
  await app.goto(`${hub.origin}/#/notizen`);
  await expect(app.locator("[data-testid=vault-picker]")).toBeVisible();
  await app.getByRole("button", { name: "📁 projects" }).click();
  await app.getByRole("button", { name: "📁 notizen-vault" }).click();
  await app.locator("[data-testid=vault-choose]").click();
  await expect(app.locator("[data-testid=vault-pane]")).toBeVisible();
  return (await hub.api<{ root: string }>("/api/vault/state")).body.root;
}

/** Zeichnet die Übergabe am Öffnungsaufruf auf und hält die Navigation zurück: Obsidian ist hier nicht installiert. */
async function recordHandover(app: Page): Promise<void> {
  await app.evaluate(() => {
    document.documentElement.dataset.uebergabe = "";
    document.addEventListener("click", (event) => {
      const target = event.target;
      const link = target instanceof Element ? target.closest("a[data-testid='vault-obsidian'], a[data-testid='app-device-link']") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      event.preventDefault();
      document.documentElement.dataset.uebergabe = link.href;
    }, true);
  });
}
const handover = (app: Page): Promise<string> => app.evaluate(() => document.documentElement.dataset.uebergabe ?? "");

function obsidianApp(root?: string) {
  return { id: OBSIDIAN_ID, name: "Notizen in Obsidian", icon: "notizen", visible: true, kind: "obsidian" as const, vault: VAULT, ...(root ? { root } : {}) };
}
const stored = (app: Page): Promise<unknown> => app.evaluate(() => JSON.parse(localStorage.getItem("ancientvoid.apps.v1") ?? "null"));
const openNote = async (app: Page, hub: TestHub, path: string): Promise<void> => {
  await app.goto(`${hub.origin}/#/notizen/datei/${path.split("/").map(encodeURIComponent).join("/")}`);
  await expect(app.locator(".vault-file-name")).toHaveText(path.split("/").pop() ?? path);
};

test.describe("Obsidian als App (EPIC-P115)", () => {
  test("AC-P115-7: ohne Zuordnung bleibt die Notiz hier; erst die Zuordnung dieses Geräts schafft den Weg nach Obsidian", async ({ app, hub }) => {
    const root = await pickVaultRoot(app, hub);

    // Kein Eintrag dieses Geräts: die Notiz ist da, der Weg nach Obsidian nicht.
    await seed(app, hub.origin, []);
    await openNote(app, hub, NOTE_A);
    await expect(app.getByTestId("vault-obsidian")).toHaveCount(0);
    await expect(app.locator(".vault-file")).toBeVisible();

    // Ein Eintrag für einen anderen Notizen-Ordner hilft hier nicht.
    await seed(app, hub.origin, [obsidianApp("/woanders/anderer-vault")]);
    await openNote(app, hub, NOTE_A);
    await expect(app.getByTestId("vault-obsidian")).toHaveCount(0);

    // Die Zuordnung dieses Geräts: Notizen-Ordner des Hubs ↔ Vault „Mein Team“ in Obsidian.
    await seed(app, hub.origin, [obsidianApp(root)]);
    await openNote(app, hub, NOTE_A);
    await expect(app.getByTestId("vault-obsidian")).toHaveAttribute("href", "obsidian://open?vault=Mein%20Team&file=Plan%2FA%20%26%20B.md");
    await expect(app.getByTestId("vault-obsidian-hint")).toContainText("Vault „Mein Team“");

    // Ohne Zuordnung öffnet nur der Menüeintrag den Vault.
    await seed(app, hub.origin, [obsidianApp()]);
    await app.goto(`${hub.origin}/#/apps/${OBSIDIAN_ID}`);
    await expect(app.getByTestId("app-page").getByTestId("app-device-link")).toHaveAttribute("href", VAULT_ONLY);
    await openNote(app, hub, NOTE_A);
    await expect(app.getByTestId("vault-obsidian")).toHaveCount(0);
  });

  test("der Klick übergibt das Ziel genau einmal kodiert und lässt die Notiz offen: Leerzeichen, Umlaute, Sonderzeichen", async ({ app, hub }) => {
    const root = await pickVaultRoot(app, hub);
    await seed(app, hub.origin, [obsidianApp(root)]);
    await app.goto(`${hub.origin}/#/notizen`);
    await recordHandover(app);

    await app.locator(".vault-row").filter({ hasText: "A & B.md" }).click();
    await expect(app.locator(".vault-file-name")).toHaveText("A & B.md");
    const before = app.url();
    await app.getByTestId("vault-obsidian").click();
    const uri = await handover(app);
    expect(uri).toBe("obsidian://open?vault=Mein%20Team&file=Plan%2FA%20%26%20B.md");
    // Einmal dekodiert stehen die Rohwerte wieder da.
    const params = new URL(uri).searchParams;
    expect(params.get("vault")).toBe(VAULT);
    expect(params.get("file")).toBe(NOTE_A);
    // Kein Start, kein Wechsel: die Notiz bleibt, die Adresse bleibt.
    await expect(app.locator(".vault-file-name")).toHaveText("A & B.md");
    expect(app.url()).toBe(before);

    await app.getByRole("button", { name: "← Liste" }).click();
    await app.locator(".vault-row").filter({ hasText: "Überblick Ä.md" }).click();
    await expect(app.locator(".vault-file-name")).toHaveText("Überblick Ä.md");
    await app.getByTestId("vault-obsidian").click();
    const umlauts = await handover(app);
    expect(umlauts).toBe("obsidian://open?vault=Mein%20Team&file=Plan%2F%C3%9Cberblick%20%C3%84.md");
    expect(new URL(umlauts).searchParams.get("file")).toBe(NOTE_B);
    await expect(app.locator(".vault-file-name")).toHaveText("Überblick Ä.md");

    // Der Menüeintrag: ein Klick, nur der Vault.
    await app.goto(`${hub.origin}/#/apps/${OBSIDIAN_ID}`);
    await recordHandover(app);
    await app.getByTestId("app-page").getByTestId("app-device-link").click();
    expect(await handover(app)).toBe(VAULT_ONLY);
    await expect(app.getByTestId("app-device-link")).toBeVisible();
  });

  test("die Vorlage im Formular: Vault in Obsidian, Zuordnung zu den Notizen, später ändern", async ({ app, hub }) => {
    const root = await pickVaultRoot(app, hub);
    await dockGo(app, "Einstellungen");
    const section = app.getByTestId("apps-settings");

    await section.getByRole("button", { name: "Hinzufügen" }).click();
    const form = app.getByTestId("apps-form");
    await form.getByRole("combobox", { name: /^Vorlage/ }).selectOption("obsidian");
    await form.getByRole("textbox", { name: /^Name/ }).fill("Notizen in Obsidian");
    // Ohne Vault ist kein Ziel: das Formular sagt es und bleibt offen.
    await form.getByRole("button", { name: "Speichern" }).click();
    await expect(form).toContainText("Gib den Namen des Vaults ein");
    await expect(form).toBeVisible();
    expect(await stored(app)).toBeNull();

    await form.getByRole("textbox", { name: /^Vault in Obsidian/ }).fill(VAULT);
    const mapping = form.getByRole("combobox", { name: /^Zuordnung zu den Notizen/ });
    await expect(mapping).toContainText("Notizen: notizen-vault");
    await mapping.selectOption({ label: "Notizen: notizen-vault" });
    await expect(form.getByTestId("apps-opens-as")).toHaveText("Öffnungsart: App auf diesem Gerät");
    await form.getByRole("button", { name: "Speichern" }).click();
    await expect(form).toHaveCount(0);
    expect(await stored(app)).toMatchObject({ version: 1, entries: [{ kind: "obsidian", name: "Notizen in Obsidian", vault: VAULT, root }] });

    const row = section.locator("[data-app-id]").filter({ hasText: "Notizen in Obsidian" });
    await expect(row).toContainText("App auf diesem Gerät");
    await row.getByRole("button", { name: "Ändern" }).click();
    await form.getByRole("textbox", { name: /^Vault in Obsidian/ }).fill("A&B 100%");
    await mapping.selectOption({ label: "Keine — der Menüeintrag öffnet nur den Vault" });
    await form.getByRole("button", { name: "Speichern" }).click();
    await expect(form).toHaveCount(0);
    expect(await stored(app)).toMatchObject({ version: 1, entries: [{ kind: "obsidian", name: "Notizen in Obsidian", vault: "A&B 100%" }] });
    expect(JSON.stringify(await stored(app))).not.toContain("root");
  });
});
