import { expect, openHead, test } from "../support/fixtures.ts";

/**
 * Chat-Fassade WP2 — die Fläche hängt an einem einzigen Hub-Profil (`GET /api/chat/profile`).
 *
 * Ohne `chat` in der Hub-Config bleibt die klassische Oberfläche unverändert. Mit Profil
 * belegt dieselbe Spec Frage/Antwort, Drag/Drop, Auto-Scroll und den echten Gate-Fluss
 * (Erlauben und Ablehnen) über die bestehenden Hub-Routen.
 */
test.describe("Chat-Fassade WP2 — Fläche ohne Hub-Profil", () => {
  test("AC-CHAT-1: #/chat ohne Chat-Profil zeigt den Hinweis; kein Chat-Umschalter in der klassischen Oberfläche", async ({ app }) => {
    await expect(app.getByRole("button", { name: "Chat", exact: true })).toHaveCount(0);

    await app.evaluate(() => {
      location.hash = "#/chat";
    });
    await expect(app.locator(".chat-notice")).toBeVisible();
    await expect(app.getByRole("heading", { name: "Wie kann ich Ihnen weiterhelfen?", exact: true })).toHaveCount(0);

    await app.getByRole("button", { name: /bisherige Oberfläche öffnen/ }).click();
    await expect(app).toHaveURL(/#\/$/);
    await expect(app.getByRole("button", { name: "Chat", exact: true })).toHaveCount(0);
  });
});

/** Die Sitzung aus der Chat-Adresse — die App zieht die Route nach dem Anlegen nach. */
function chatSessionId(url: string): string {
  const match = /#\/chat\/([^/?#]+)/.exec(new URL(url).hash);
  if (!match?.[1]) throw new Error(`keine Chat-Sitzung in ${url}`);
  return decodeURIComponent(match[1]);
}

test.describe("Chat-Fassade WP3–WP4 — Gespräch, Anhänge und Auto-Scroll", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "opencode" } } });

  test("AC-CHAT-2: Vorschlag, Frage, Antwort, Stil und Rückweg in die klassische Oberfläche", async ({ app, hub }) => {
    await app.getByRole("button", { name: "Chat", exact: true }).click();
    await expect(app).toHaveURL(/#\/chat$/);
    await expect(app.getByRole("heading", { name: "Wie kann ich Ihnen weiterhelfen?", exact: true })).toBeVisible();
    await expect(app.locator(".chat-suggestion")).toHaveCount(3);

    await app.locator(".chat-suggestion").first().click();
    await expect(app.locator(".chat-input")).toHaveValue("Planen Sie mit mir den nächsten Schritt");
    await app.locator(".chat-input").fill("BREITENTEST Was steht im Handbuch?");
    await app.locator(".chat-style").filter({ hasText: "Kurz" }).click();
    await expect(app.locator(".chat-style").filter({ hasText: "Kurz" })).toHaveAttribute("aria-pressed", "true");
    await app.locator(".chat-send").click();

    await expect(app).toHaveURL(/#\/chat\/[0-9a-f-]+$/);
    await expect(app.locator(".chat-question-text")).toHaveText("BREITENTEST Was steht im Handbuch?");
    await expect(app.locator(".chat-answer-text")).toContainText("BREITENTEST Was steht im Handbuch?");
    await expect(app.locator(".chat-thread")).not.toContainText("av-chat-stil");
    const id = chatSessionId(app.url());
    const prompt = (await hub.events(id)).find((event) => event.payload.kind === "session.prompt");
    expect(String(prompt?.payload.text)).toContain("[[av-chat-stil:kurz]]");

    // Die Route trägt die Sitzung über den Reload — Frage und Antwort bleiben.
    await app.reload();
    await expect(app.locator(".chat-question-text")).toHaveText("BREITENTEST Was steht im Handbuch?");
    await expect(app.locator(".chat-answer-text")).toContainText("BREITENTEST Was steht im Handbuch?");

    // Zurück in die klassische Oberfläche — die Chat-Sitzung bleibt dort sichtbar.
    await (await openHead(app)).getByTestId("chat-classic").click();
    await expect(app).toHaveURL(/#\/$/);
    await expect(app.locator(".session-card").filter({ hasText: "BREITENTEST Was steht im Handbuch?" }).first()).toBeVisible();
  });

  test("AC-CHAT-3: Datei per Drag/Drop wird hochgeladen, als Chip gezeigt und mit der Frage gesendet", async ({ app, hub }) => {
    await app.getByRole("button", { name: "Chat", exact: true }).click();
    const composer = app.locator(".chat-composer");
    await composer.evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File(["Notizinhalt"], "notiz.txt", { type: "text/plain" }));
      (window as unknown as { __chatDrag?: DataTransfer }).__chatDrag = dt;
      el.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await expect(app.locator(".chat-drop-hint")).toBeVisible();
    await composer.evaluate((el) => {
      const holder = window as unknown as { __chatDrag?: DataTransfer };
      const dt = holder.__chatDrag;
      if (!dt) throw new Error("Drag-Daten fehlen");
      el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
      delete holder.__chatDrag;
    });
    await expect(app.locator(".chat-drop-hint")).toHaveCount(0);
    await expect(app.locator(".chat-attachment")).toContainText("notiz.txt");

    await app.locator(".chat-input").fill("BREITENTEST Was steht in der Notiz?");
    await app.locator(".chat-send").click();
    await expect(app).toHaveURL(/#\/chat\/[0-9a-f-]+$/);
    await expect(app.locator(".chat-question .chat-chip")).toContainText("notiz.txt");
    await expect(app.locator(".chat-answer-text")).toContainText("BREITENTEST Was steht in der Notiz?");
    await expect(app.locator(".chat-composer .chat-attachments")).toHaveCount(0);

    const id = chatSessionId(app.url());
    const prompt = (await hub.events(id)).find((event) => event.payload.kind === "session.prompt");
    expect(prompt?.payload.attachments).toMatchObject([{ name: "notiz.txt", mimeType: "text/plain" }]);
  });

  test("AC-CHAT-4: Auto-Scroll hält eine neue Antwort am Fuß des Verlaufs", async ({ app }) => {
    await app.getByRole("button", { name: "Chat", exact: true }).click();
    const long = `BREITENTEST ${"Langer Inhalt ".repeat(220)}`;
    await app.locator(".chat-input").fill(long);
    await app.locator(".chat-send").click();
    await expect(app.locator(".chat-answer-text")).toContainText("BREITENTEST");
    await expect(app.locator(".head")).toHaveAttribute("data-state", "done");

    const distance = () => app.locator(".chat-scroll").evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
    await app.locator(".chat-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(distance).toBeLessThanOrEqual(2);

    await app.locator(".chat-input").fill("BREITENTEST Zweite Frage");
    await app.locator(".chat-send").click();
    await expect(app.locator(".chat-answer-text")).toHaveCount(2);
    await expect(app.locator(".chat-answer-text").last()).toContainText("BREITENTEST Zweite Frage");
    await expect.poll(distance).toBeLessThanOrEqual(2);
  });
});

test.describe("Chat-Fassade WP4–WP5 — echte Freigabe im Verlauf", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "claude" } } });

  test("AC-CHAT-5: Gate holt die Karte in den Blick; Erlauben lässt das Tool laufen und zeigt die Antwort", async ({ app, hub }) => {
    await app.getByRole("button", { name: "Chat", exact: true }).click();
    const long = `Bitte WERKZEUG ${"Langer Inhalt ".repeat(160)}`;
    await app.locator(".chat-input").fill(long);
    await app.locator(".chat-send").click();

    const card = app.locator(".chat-approvals .approval-card");
    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(card).toContainText("Bash");
    await expect(card.locator(".tool-input")).toHaveText("echo hallo-ancientvoid");
    await expect(app.locator(".chat-status")).toContainText("Ich brauche kurz deine Freigabe.");
    await expect(card).toBeInViewport();
    const distance = () => app.locator(".chat-scroll").evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
    await expect.poll(distance).toBeLessThanOrEqual(2);

    await card.getByRole("button", { name: "Erlauben" }).click();
    await expect(card).toHaveCount(0);
    await expect(app.locator(".chat-answer-text")).toContainText("Ausgabe hallo-ancientvoid");
    await expect(app.locator(".head")).toHaveAttribute("data-state", "done");

    const id = chatSessionId(app.url());
    const events = await hub.events(id);
    expect(events.some((event) => event.payload.kind === "session.approval_decided" && event.payload.status === "approved")).toBe(true);
    expect(events.some((event) => event.type === "tool_result")).toBe(true);
  });

  test("AC-CHAT-6: Ablehnen lässt das Tool nicht laufen und die Antwort sagt es", async ({ app, hub }) => {
    await app.getByRole("button", { name: "Chat", exact: true }).click();
    await app.locator(".chat-input").fill("Bitte WERKZEUG");
    await app.locator(".chat-send").click();

    const card = app.locator(".chat-approvals .approval-card");
    await expect(card).toBeVisible({ timeout: 20_000 });
    await card.getByRole("button", { name: "Ablehnen" }).click();
    await expect(card).toHaveCount(0);
    await expect(app.locator(".chat-answer-text")).toContainText("nicht ausgeführt: Abgelehnt von e2e");
    await expect(app.locator(".chat-answer-text")).not.toContainText("Ausgabe hallo-ancientvoid");

    const id = chatSessionId(app.url());
    const events = await hub.events(id);
    expect(events.some((event) => event.payload.kind === "session.approval_decided" && event.payload.status === "rejected")).toBe(true);
    const result = events.find((event) => event.type === "tool_result");
    expect(result?.payload.isError).toBe(true);
  });
});
