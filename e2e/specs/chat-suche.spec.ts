import type { Page } from "@playwright/test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "../support/fixtures.ts";
import type { TestHub } from "../support/hub.ts";

/**
 * ADR-0191: Suche im Verlauf des Chats. Vom ungenauen Suchwort über den Treffer bis zur Nachricht im Gespräch, auf Handy,
 * Tablet und PC. Auf dem Handy verdeckt die Leiste das Gespräch und muss nach dem Tipp zugehen.
 */
const FUELLUNG = "Hier steht noch etwas zum Drumherum, das mit der Sache selbst nichts zu tun hat. ".repeat(60);

async function gespraeche(hub: TestHub): Promise<{ motor: string; suppe: string }> {
  const motor = await hub.createSession({ adapter: "opencode", prompt: `Ich baue einen alten Motor wieder zusammen. ${FUELLUNG}Welches Maß hat der Kurbelwellenträger? ${FUELLUNG}` });
  const suppe = await hub.createSession({ adapter: "opencode", prompt: "Ein Rezept für Linsensuppe mit Karotten, bitte" });
  await hub.createSession({ adapter: "opencode", prompt: "Wann schneide ich Rosen zurück?" });
  await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Züge fertig");
  return { motor, suppe };
}

async function verlauf(app: Page): Promise<void> {
  if (await app.locator(".chat-rail").isVisible()) return;
  await app.getByRole("button", { name: "Verlauf", exact: true }).click();
  await expect(app.locator(".chat-rail")).toBeVisible();
}

const bild = async (app: Page, name: string): Promise<void> => {
  if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-${name}.png` });
};
const breite = (app: Page): Promise<number> => app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.describe("Chat: Suche im Verlauf", () => {
  test.use({ hubOptions: { chat: { enabled: true, adapter: "opencode" } } });

  test("findet trotz Tippfehler, springt zur Stelle und behält die Treffer @tablet @desktop", async ({ app, hub }) => {
    const { motor } = await gespraeche(hub);
    await app.goto(`${hub.origin}/#/chat`);
    await verlauf(app);
    await expect(app.locator(".chat-history-row")).toHaveCount(3);
    const feld = app.getByRole("textbox", { name: "Gespräche durchsuchen" });

    await feld.fill("welches Maß war das beim Kurbelwelenträger");
    const treffer = app.locator(".chat-find-hit");
    await expect(treffer).toHaveCount(1);
    await expect(app.locator(".chat-find-count")).toHaveText("1 Gespräch gefunden");
    await expect(app.locator(".chat-find-hint")).toHaveText("Gesucht nach „Kurbelwellenträger“");
    await expect(treffer.locator(".chat-find-spot").first()).toContainText("Welches Maß hat der Kurbelwellenträger?");
    await expect(treffer.locator(".chat-find-spot mark").last()).toHaveText("Kurbelwellenträger");
    expect(await breite(app)).toBeLessThanOrEqual(0);
    await bild(app, "suche-treffer");

    await treffer.locator(".chat-find-spot").first().click();
    await expect(app).toHaveURL(new RegExp(`#/chat/${motor}/seq/\\d+$`));
    // Das Wort steht mitten in einer langen Nachricht: Ins Bild gehört das Wort, nicht nur ihr Anfang.
    const wort = () => app.evaluate(() => {
      const ranges = [...(CSS.highlights.get("chat-found") ?? [])] as Range[];
      const box = document.querySelector(".chat-scroll")!.getBoundingClientRect();
      const at = ranges.find((range) => /kurbelwellenträger/i.test(range.toString()))?.getBoundingClientRect();
      return !!at && at.top >= box.top && at.bottom <= box.bottom;
    });
    await expect.poll(wort).toBe(true);
    await bild(app, "suche-stelle");

    // Auf dem Handy ist die Leiste zu und die Suche beim nächsten Öffnen noch da.
    await expect(app.locator(".chat-rail")).toHaveCount(test.info().project.name === "desktop" ? 1 : 0);
    await verlauf(app);
    await expect(feld).toHaveValue("welches Maß war das beim Kurbelwelenträger");
    await expect(treffer).toHaveClass(/is-on/);

    await app.getByRole("button", { name: "Suche leeren" }).click();
    await expect(app.locator(".chat-history-row")).toHaveCount(3);
    expect(await app.evaluate(() => CSS.highlights.has("chat-found"))).toBe(false);
  });

  test("versteht Zeitangaben und sagt, wenn in der Zeit nichts war @desktop", async ({ app, hub }) => {
    await gespraeche(hub);
    await app.goto(`${hub.origin}/#/chat`);
    await verlauf(app);
    const feld = app.getByRole("textbox", { name: "Gespräche durchsuchen" });
    await feld.fill("heute");
    await expect(app.locator(".chat-find-hit")).toHaveCount(3);
    await feld.fill("Linsensuppe letzte Woche");
    await expect(app.locator(".chat-find-hit")).toHaveCount(1);
    await expect(app.locator(".chat-find-results")).toContainText("In dieser Zeit war nichts dabei.");
    await bild(app, "suche-zeit");
    await app.getByRole("button", { name: "Zeitangabe entfernen: letzte Woche" }).click();
    await expect(feld).toHaveValue("Linsensuppe");
    await expect(app.locator(".chat-find-results")).not.toContainText("In dieser Zeit war nichts dabei.");
    await feld.fill("Zahnarzttermin");
    await expect(app.locator(".chat-find-results")).toContainText("Dazu finde ich kein Gespräch.");
    await bild(app, "suche-leer");
  });

  test("lässt sich ohne Maus bedienen @desktop", async ({ app, hub }) => {
    test.skip(test.info().project.name !== "desktop", "Tastatur am PC");
    const { suppe } = await gespraeche(hub);
    await app.goto(`${hub.origin}/#/chat`);
    const feld = app.getByRole("textbox", { name: "Gespräche durchsuchen" });
    await feld.fill("Karotten");
    await expect(app.locator(".chat-find-hit")).toHaveCount(1);
    await feld.press("Enter");
    await expect(app.locator(".chat-find-title")).toBeFocused();
    await app.keyboard.press("ArrowDown");
    await expect(app.locator(".chat-find-spot").first()).toBeFocused();
    await app.keyboard.press("Enter");
    await expect(app).toHaveURL(new RegExp(`#/chat/${suppe}/seq/`));
    await app.keyboard.press("Escape");
    await expect(feld).toBeFocused();
    await app.keyboard.press("Escape");
    await expect(feld).toHaveValue("");
    await expect(app.locator(".chat-history-row")).toHaveCount(3);
  });
});

test.describe("Chat: Suche nach dem Sinn", () => {
  let modell: Server;
  let gefragt = 0;
  test.use({
    // Playwright liest die erste Angabe als Fixture-Liste; hier wird keine gebraucht.
    // eslint-disable-next-line no-empty-pattern
    hubOptions: async ({}, use) => {
      // Stand-in für das Hilfsmodell: Es sucht in der Gesprächsliste die Suppe heraus.
      modell = createServer((req, res) => {
        let body = "";
        req.on("data", (part) => { body += part; });
        req.on("end", () => {
          const nummer = /(\d+)\. [^\n]*Linsensuppe/.exec(body.replace(/\\n/g, "\n"))?.[1];
          if (nummer) gefragt += 1;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: nummer ?? "0" }, finish_reason: "stop" }] }));
        });
      });
      await new Promise<void>((ready) => modell.listen(0, "127.0.0.1", ready));
      await use({ chat: { enabled: true, adapter: "opencode" }, assistantUrl: `http://127.0.0.1:${(modell.address() as AddressInfo).port}/v1` });
      await new Promise((closed) => modell.close(closed));
    },
  });

  test("findet ein Gespräch, in dem keines der Wörter steht @desktop", async ({ app, hub }) => {
    await gespraeche(hub);
    await app.goto(`${hub.origin}/#/chat`);
    await verlauf(app);
    await app.getByRole("textbox", { name: "Gespräche durchsuchen" }).fill("etwas Warmes zum Abendessen");
    await expect(app.locator(".chat-find-part")).toHaveText("Könnte passen");
    await expect(app.locator(".chat-find-hit")).toContainText("Linsensuppe");
    expect(gefragt).toBeGreaterThan(0);
    await bild(app, "suche-sinn");
  });
});
