import { test, expect, sessionTab } from "../support/fixtures.ts";

// ADR-0185: Der Streifen „Letzter Auftrag“ steht nur da, solange der Auftrag im Gespräch gerade nicht zu sehen ist.
test("letzter Auftrag steht oben, sobald er aus dem Bild ist, aktualisiert sich und springt zur Nachricht @tablet @desktop", async ({ app, hub }) => {
  // BREITENTEST: Der Stand-in wiederholt den Auftrag, die Antwort schiebt ihn aus dem Bild.
  const prompt = `BREITENTEST Auftrag mit langem Inhalt\n\`\`\`text\n${"sehrlangezeile".repeat(100)}\n\`\`\`\n\n${Array.from({ length: 80 }, (_, i) => `- Punkt ${i}`).join("\n")}`;
  const id = await hub.createSession({ adapter: "opencode", prompt });
  // Niedriges Fenster: Lange Nachrichten sind eingeklappt, sonst passte das ganze Gespräch ins Bild.
  await app.setViewportSize({ width: app.viewportSize()!.width, height: 560 });
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await sessionTab(app, "Chat");
  const pin = app.getByRole("button", { name: /Letzter Auftrag/ });
  const tail = app.locator(".tail-scroll").first();
  await tail.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(pin).toContainText("Auftrag mit langem Inhalt");
  await expect(pin).toBeInViewport();
  await pin.click();
  await expect(tail.locator(".event.user").first()).toBeInViewport();
  await expect(pin).toHaveCount(0);
  const overflow = await tail.evaluate((el) => [el, ...el.querySelectorAll("*")].filter((node) => {
    const style = getComputedStyle(node);
    return /auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1;
  }).map((node) => node.className));
  expect(overflow).toEqual([]);

  const reply = await hub.api<{ ok: boolean }>(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: "Neuer Auftrag" } });
  expect(reply.body.ok).toBe(true);
  await expect(pin).toContainText("Neuer Auftrag");
  await app.reload();
  await expect(tail.locator(".event.user").last()).toContainText("Neuer Auftrag");
});

test("große Werkzeugergebnisse bleiben ihrem Schritt zugeordnet @tablet @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "GROSS" });
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await sessionTab(app, "Chat");
  const work = app.locator(".turn-work");
  await expect(work.locator(".turn-summary")).toContainText("1 Schritt · 1 gelesen");
  await work.locator(".turn-summary").click();
  await expect(work.locator(".turn-step")).toHaveCount(1);
  await expect(work.locator(".turn-step")).toHaveClass(/ok/);
  await work.locator(".turn-step-head").click();
  await expect(work.locator(".turn-step-io")).toContainText("x".repeat(5000));
});

test("Auftrag vor der Live-Baseline ist auch nach Neuladen erreichbar @tablet @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "LANGER_VERLAUF: ursprünglicher Auftrag" });
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await sessionTab(app, "Chat");
  const prompt = app.locator(".tail-scroll .event.user");
  await expect(prompt).toContainText("ursprünglicher Auftrag");
  await expect(prompt).toBeInViewport();
  await app.reload();
  await expect(prompt).toContainText("ursprünglicher Auftrag");
});

test("große Eingaben und Denktexte bleiben im aufklappbaren Denkpfad lesbar @tablet @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "DENKPFAD" });
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await sessionTab(app, "Details");
  const work = app.locator(".turn-work");
  await expect(work.locator(".turn-summary")).toContainText("2 Schritte · 1 gelesen · 1 ausgeführt");
  await work.locator(".turn-summary").click();
  await expect(work.locator(".turn-step")).toHaveCount(2);
  await expect(work.locator(".turn-step-target").last()).toHaveText("echo fertig");
  await work.locator(".turn-note-toggle").last().click();
  await expect(work.locator(".turn-note .event-detail")).toContainText("ENDE DES DENKENS");
});

test("lange Codezeilen und Tabellen erzeugen keine horizontalen Scrollflächen @tablet @desktop", async ({ app, hub }) => {
  const long = "langezeile".repeat(100);
  const prompt = `BREITENTEST\n\`\`\`text\n${long}\n\`\`\`\n\n| A | B |\n| --- | --- |\n| ${long} | ${long} |`;
  const id = await hub.createSession({ adapter: "opencode", prompt });
  // Niedriges Fenster: Lange Nachrichten sind eingeklappt, sonst passte das ganze Gespräch ins Bild.
  await app.setViewportSize({ width: app.viewportSize()!.width, height: 560 });
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  for (const stufe of ["Chat", "Details"]) for (const width of [320, 412, 800, 1280]) {
    await sessionTab(app, stufe);
    if (stufe === "Details") await expect(app.locator(".tail-scroll .md-table").first()).toBeVisible();
    await app.setViewportSize({ width, height: 915 });
    const overflow = await app.locator(".tail-scroll").first().evaluate((el) => [el, ...el.querySelectorAll("*")].filter((node) => {
      const style = getComputedStyle(node);
      return /auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1;
    }).map((node) => node.className));
    expect(overflow, `${stufe} ${width}px`).toEqual([]);
  }
});
