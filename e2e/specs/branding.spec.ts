import { test, expect } from "../support/fixtures.ts";

/**
 * ADR-0046: Das Produkt heißt AncientVoid. Titel, Manifest (inkl. maskable
 * Icons), Favicon und Logo müssen erreichbar sein — ein 404 beim Icon
 * würde die Installierbarkeit der PWA still kaputt machen.
 */
interface Manifest {
  name: string;
  short_name: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
}

test.describe("Branding (ADR-0046)", () => {
  test("Manifest nennt AncientVoid und liefert any- und maskable-Icons", async ({ app, hub }) => {
    const res = await app.request.get(`${hub.origin}/manifest.webmanifest`);
    expect(res.ok()).toBeTruthy();
    const manifest = (await res.json()) as Manifest;
    expect(manifest.name).toBe("AncientVoid");
    expect(manifest.short_name).toBe("AncientVoid");
    const purposes = manifest.icons.map((i) => i.purpose);
    expect(purposes).toContain("any");
    expect(purposes).toContain("maskable");
    for (const size of ["192x192", "512x512"]) {
      expect(manifest.icons.some((i) => i.sizes === size && i.purpose === "maskable")).toBe(true);
      expect(manifest.icons.some((i) => i.sizes === size && i.purpose === "any")).toBe(true);
    }
    for (const icon of manifest.icons) {
      const img = await app.request.get(`${hub.origin}${icon.src}`);
      expect(img.ok(), icon.src).toBeTruthy();
      expect(img.headers()["content-type"]).toContain("image/png");
    }
  });

  test("Titel, Favicon und Header-Logo zeigen AncientVoid", async ({ app, hub }) => {
    await expect(app).toHaveTitle("AncientVoid");
    const favicon = await app.locator('link[rel="icon"]').getAttribute("href");
    expect(favicon).toBeTruthy();
    expect((await app.request.get(`${hub.origin}${favicon}`)).ok()).toBeTruthy();
    const apple = await app.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    expect((await app.request.get(`${hub.origin}${apple}`)).ok()).toBeTruthy();
    const brand = app.getByRole("button", { name: "AncientVoid", exact: true });
    await expect(brand).toBeVisible();
    // Das Logo ist eine Maskenfläche in Akzentfarbe: lädt die Maske nicht, bleibt die Kopfzeile ohne Marke.
    const logo = brand.locator(".brand-cube");
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((el) => getComputedStyle(el, "::before").maskImage)).toContain("/assets/logo-mask.webp");
    // EPIC-P128 T128.20 (AC-P128-17): mindestens 40 px, ohne dass die Kopfzeile bei 360 px überläuft.
    for (const width of [360, 720, 1440]) {
      await app.setViewportSize({ width, height: 800 });
      const box = (await logo.boundingBox())!;
      expect(Math.min(box.width, box.height), `${width} px`).toBeGreaterThanOrEqual(40);
      expect(await app.locator(".topbar").evaluate((el) => el.scrollWidth - el.clientWidth), `${width} px`).toBeLessThanOrEqual(0);
    }
    const mask = await app.request.get(`${hub.origin}/assets/logo-mask.webp`);
    expect(mask.ok()).toBeTruthy();
    expect(mask.headers()["content-type"]).toContain("image/webp");
  });
});
