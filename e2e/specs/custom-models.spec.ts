import { test, expect } from "../support/fixtures.ts";

/**
 * ADR-0060: eigene Modelle und Endpunkte am Modell-Dropdown. pi ist hier die Attrappe `e2e/support/bin/pi`
 * (`--list-models`), `PI_CODING_AGENT_DIR` liegt im Wegwerf-Verzeichnis — die echte models.json bleibt unberührt.
 */
test.describe("Eigene Modelle und Endpunkte", () => {
  test("pi zeigt seinen Katalog; ein eigener Endpunkt und ein eigenes Modell stehen sofort im Dropdown", async ({ app }) => {
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Adapter").selectOption("pi");
    const model = app.getByRole("combobox", { name: /^Modell/ });
    await expect(model.locator("option", { hasText: "evo/qwen-e2e" })).toHaveCount(1);

    await app.getByRole("button", { name: /Eigenes Modell/ }).click();
    const dialog = app.getByRole("dialog", { name: /Eigenes Modell oder Endpunkt/ });
    await dialog.getByRole("tab", { name: /Endpunkt/ }).click();
    await dialog.getByLabel("Name des Providers").fill("gpubox");
    await dialog.getByLabel("Basis-URL").fill("http://100.64.0.10:8100/v1");
    await dialog.getByLabel(/API-Schlüssel/).fill("$GPUBOX_KEY");
    await dialog.getByLabel("Modell-Id am Endpunkt").fill("halogen-qwen3.8");
    await dialog.getByRole("button", { name: "Eintragen" }).click();
    await expect(dialog.getByText(/in pi eingetragen/)).toBeVisible();
    // Doppelt anlegen verlangt ausdrückliche Bestätigung statt still zu überschreiben.
    await dialog.getByRole("button", { name: "Eintragen" }).click();
    await expect(dialog.getByText(/gibt es in pi schon/)).toBeVisible();
    await expect(dialog.getByLabel(/bestehenden Provider in pi ersetzen/)).toBeVisible();

    await dialog.getByRole("tab", { name: "Modell" }).click();
    await dialog.getByLabel("Modell-Id").fill("anthropic/claude-opus-5-5");
    await dialog.getByLabel(/Anzeigename/).fill("Opus 5.5");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(dialog.getByText(/steht jetzt im Dropdown/)).toBeVisible();
    await dialog.getByRole("button", { name: "Schließen" }).click();

    await expect(model.locator("option", { hasText: "gpubox/halogen-qwen3.8" })).toHaveCount(1);
    await expect(model.locator("option", { hasText: "Opus 5.5 · eigenes" })).toHaveCount(1);
  });
});

test("Evo lädt bei der Pi-Auswahl und meldet einen abgebrochenen Stream ohne die alte Phase", async ({ app }) => {
  const model = "av-evo/nemochonk-nano-95b-a7b";
  await app.route("**/api/adapters/pi/models", route => route.fulfill({ json: { models: [{ id: model }] } }));
  await app.route("**/api/inference/evo", route => {
    expect(route.request().postDataJSON()).toEqual({ model: "nemochonk-nano-95b-a7b" });
    return route.fulfill({
      contentType: "application/x-ndjson", body: '{"seconds":45}\n{"line":"Lädt das Modell"}\n',
    });
  });
  await app.getByRole("button", { name: "Neue Session" }).click();
  await app.getByLabel("Adapter").selectOption("pi");
  await app.getByRole("combobox", { name: /^Modell/ }).selectOption(model);
  await expect(app.getByText(/Keine Startbestätigung/)).toBeVisible();
  // Nach dem Abbruch steht keine Phase mehr da: „Lädt das Modell“ las sich sonst, als ginge es weiter.
  await expect(app.locator(".evo-start .dim")).toHaveCount(0);
});

test("Evo wartet bei laufender Antwort und prüft dann automatisch erneut @desktop", async ({ app }) => {
  const model = "av-evo/gemma-4-12b";
  await app.route("**/api/adapters/pi/models", route => route.fulfill({ json: { models: [{ id: model }] } }));
  let n = 0;
  await app.route("**/api/inference/evo", route => route.fulfill({
    contentType: "application/x-ndjson",
    body: JSON.stringify(++n === 1 ? { error: "Evo: Muse antwortet noch.", busy: true } : { ready: true }) + "\n",
  }));
  await app.getByRole("button", { name: "Neue Session" }).click();
  await app.getByLabel("Adapter").selectOption("pi");
  await app.getByRole("combobox", { name: /^Modell/ }).selectOption(model);
  const panel = app.locator(".evo-start");
  await expect(panel).toContainText("automatisch", { timeout: 2500 });
  await expect(panel).toContainText("Bereit");
  await expect(panel.locator(".dim")).toHaveCount(0);
  await expect.poll(() => panel.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  })).toBe(true);
  expect(n).toBe(2);
});
