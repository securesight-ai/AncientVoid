import { dockGo, expect, test } from "../support/fixtures.ts";

test("AncientStudio im App-Menü und eigenen Fenster @desktop @tablet", async ({
  app,
}) => {
  if (process.env.ANCIENTVOID_STUDIO !== "1") {
    await app.context().route("**/api/apps/studio/*", (route) => {
      const path = route.request().url().split("/").pop();
      if (path === "poster")
        return route.fulfill({
          contentType: "image/png",
          body: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
            "base64",
          ),
        });
      return route.fulfill({
        json:
          path === "installed"
            ? { enabled: true }
            : path === "filme"
              ? []
              : { busy: "", result: "Bereit" },
      });
    });
  }
  await app.reload();
  if ((app.viewportSize()?.width ?? 0) >= 1280)
    await app
      .locator("nav.sidebar")
      .getByRole("button", { name: "AncientStudio" })
      .click();
  else await dockGo(app, "AncientStudio");
  const panel = app.locator(".studio-panel");
  await panel.locator(".studio-engine summary").click();
  await expect(
    panel.getByRole("button", { name: "Status prüfen" }),
  ).toBeEnabled();
  await expect(panel.locator("img")).toBeVisible();
  if (process.env.ANCIENTVOID_STUDIO === "1") {
    if ((app.viewportSize()?.width ?? 0) >= 1280) {
      await panel.getByRole("button", { name: "Status prüfen" }).click();
      await expect(panel.getByRole("status")).toContainText("Fertig", {
        timeout: 15000,
      });
    }
    const editor = panel.locator(".studio-editor");
    if (process.env.ANCIENTSTUDIO_COMPARE) {
      await editor.getByText(/^Rohschnitt ansehen/).click();
      await expect.poll(()=>editor.locator(".studio-pair video").evaluateAll(vs=>vs.map(v=>(v as HTMLVideoElement).videoWidth))).toEqual([540]);
      await editor.getByText("Schließen",{exact:true}).click();
    }
    await panel.locator(".studio-engine summary").click();
    await panel.evaluate((e) => (e.scrollTop = 0));
    await app.screenshot({
      path: "/tmp/as11b-" + app.viewportSize()?.width + ".png",
      scale: "css",
    });
    await expect
      .poll(() => panel.evaluate((e) => e.scrollWidth - e.clientWidth))
      .toBeLessThan(3);
    await editor.getByText("Lokal prüfen").click();
    await expect(editor).toContainText("Schnitt gültig");
    await expect(editor.getByText("Approvals · Schnittplan")).toBeVisible();
    const frames = editor.getByLabel("macro · Bilder");
    const start = Number(await frames.inputValue());
    await frames.fill(String(start + 1));
    await expect(editor.getByText("Version speichern")).toBeDisabled();
    await expect(editor.getByText("Szene rendern")).toBeDisabled();
    await expect
      .poll(() => panel.evaluate((e) => e.scrollWidth - e.clientWidth))
      .toBeLessThan(3);
    await editor.getByText("Lokal prüfen").click();
    await expect(editor).toContainText("Eingaben prüfen");
    await editor.getByText("Rückgängig").click();
    await expect(frames).toHaveValue(String(start));
    await editor.getByText("Wiederholen").click();
    await editor.getByText(/Rest verteilen/).click();
    await expect(editor.getByText("Version speichern")).toBeEnabled();
    await editor.locator(".studio-strip button").nth(1).click();
    await expect(editor.getByLabel("wide · Bilder")).toBeVisible();
    await expect
      .poll(() => panel.evaluate((e) => e.scrollWidth - e.clientWidth))
      .toBeLessThan(3);
    await editor.getByText("Lokal prüfen").click();
    await expect(editor).toContainText("Schnitt gültig");
    await editor.getByText("Approvals · Schnittplan").click();
    await editor.getByText("Markenfilm · Boogu und Wan").click();
    await panel.getByText("Vorschau laden").click();
    await expect
      .poll(() =>
        panel
          .locator("video")
          .evaluate((v) => (v as HTMLVideoElement).videoWidth),
      )
      .toBe(1080);
    await panel.locator("select").selectOption({ label: "code" });
    await panel.getByText("Artikel", { exact: true }).click();
    await expect(panel.locator("details pre")).not.toBeEmpty();
    await panel.getByText("Vorschau laden").click();
    await expect
      .poll(() =>
        panel
          .locator("video")
          .evaluate((v) => (v as HTMLVideoElement).videoWidth),
      )
      .toBe(1080);
  }
  if ((app.viewportSize()?.width ?? 0) >= 1280) {
    const [own] = await Promise.all([
      app.context().waitForEvent("page"),
      app
        .getByRole("button", { name: "In eigenem Fenster öffnen" })
        .last()
        .click(),
    ]);
    await expect(own.locator(".popout-title")).toContainText("AncientStudio");
    await expect(own.locator(".studio-panel img")).toBeVisible();
    await own.close();
  }
});

test("Schnittvergleich ohne Render @desktop @tablet", async ({ app }) => {
  const fixtures = process.env.ANCIENTSTUDIO_COMPARE;
  test.skip(!fixtures, "Lokale Schnittvarianten");
  let writes = 0;
  await app.context().route("**/api/apps/studio/**", async (route) => {
    const path = route.request().url().split("/studio/").pop()!;
    if (route.request().method() === "POST") {
      writes++;
      return route.abort();
    }
    if (/^schnitt\/[12]$/.test(path))
      return route.fulfill({
        path: fixtures + "/" + path.slice(-1) + ".mp4",
        contentType: "video/mp4",
      });
    if (path === "projekt" || path === "stand") {
      const res = await route.fetch();
      return route.fulfill({ json: { ...(await res.json()), rev: 2 } });
    }
    return route.continue();
  });
  await app.reload();
  if ((app.viewportSize()?.width ?? 0) >= 1280)
    await app
      .locator("nav.sidebar")
      .getByRole("button", { name: "AncientStudio" })
      .click();
  else await dockGo(app, "AncientStudio");
  const panel = app.locator(".studio-panel");
  await panel.getByText("Versionen vergleichen").click();
  const vids = panel.locator(".studio-pair video");
  await expect
    .poll(() =>
      vids.evaluateAll((vs) =>
        vs.map((v) => (v as HTMLVideoElement).videoWidth),
      ),
    )
    .toEqual([540, 540]);
  await panel.getByText("Abspielen", { exact: true }).click();
  await expect
    .poll(() =>
      vids.evaluateAll((vs) =>
        vs.every((v) => (v as HTMLVideoElement).currentTime > 0.15),
      ),
    )
    .toBeTruthy();
  await panel.getByText("Pause", { exact: true }).click();
  await panel.getByRole("slider", { name: "Bilder", exact: true }).fill("61");
  await expect
    .poll(() =>
      vids.evaluateAll((vs) =>
        vs.map((v) => Math.floor((v as HTMLVideoElement).currentTime * 24)),
      ),
    )
    .toEqual([61, 61]);
  await panel.getByText("+1", { exact: true }).click();
  await expect
    .poll(() =>
      vids.evaluateAll((vs) =>
        vs.map((v) => Math.floor((v as HTMLVideoElement).currentTime * 24)),
      ),
    )
    .toEqual([62, 62]);
  await expect
    .poll(() => panel.evaluate((e) => e.scrollWidth - e.clientWidth))
    .toBeLessThan(3);
  await panel
    .locator(".studio-pair")
    .screenshot({
      path: "/tmp/as11-pair-" + app.viewportSize()?.width + ".png",
      scale: "css",
    });
  expect(writes).toBe(0);
});
