import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures.ts";

/**
 * ADR-0193: Standort im Chat, bedient wie am Handy. Der Hub hat hier keine Verbindung nach draußen; was die Kartendienste
 * liefern, prüft `apps/hub/test/features/nearby/`. Hier zählt, was der Mensch sieht und was das Gerät verlässt.
 */
const DOM = { latitude: 51.963417, longitude: 7.625698, accuracy: 14 };
const bild = async (app: Page, name: string): Promise<void> => {
  if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-standort-${name}.png` });
};
/** Der Rumpf der nächsten Frage an den Hub. */
const gesendet = (app: Page) => app.waitForRequest((req) => req.method() === "POST" && /\/api\/sessions(\/[^/]+\/steer)?$/.test(new URL(req.url()).pathname)).then((req) => req.postDataJSON() as { position?: { lat: number; accuracyM: number } | null; prompt?: string; text?: string });

test.describe("Chat: Standort", () => {
  test.use({ hubOptions: { offline: true, chat: { enabled: true, adapter: "opencode" } } });

  test("bietet sich bei einer Nähe-Frage an, geht einmal mit und wieder aus @desktop", async ({ app, hub }) => {
    await app.context().grantPermissions(["geolocation"], { origin: hub.origin });
    await app.context().setGeolocation(DOM);
    await app.goto(`${hub.origin}/#/chat`);
    const eingabe = app.locator(".chat-input");
    const nadel = app.locator(".chat-pin");
    await eingabe.fill("Erklär mir die Photosynthese");
    await expect(app.locator(".chat-place")).toHaveCount(0);

    await eingabe.fill("Wo gibt es hier den besten Döner?");
    const angebot = app.locator(".chat-place.is-offer");
    await expect(angebot).toContainText("Suchst du etwas in deiner Nähe?");
    await expect(angebot).toContainText("Die KI erfährt Gegend, Adresse und Entfernungen; den genauen Punkt sehen nur Kartendienste");
    expect(await app.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await bild(app, "angebot");
    await angebot.getByRole("button", { name: "Einschalten" }).click();
    await expect(app.locator(".chat-place.is-on")).toHaveText("Standort an, auf 15 m genau");
    await expect(nadel).toHaveAttribute("aria-pressed", "true");
    await bild(app, "an");

    let frage = gesendet(app);
    await app.locator(".chat-send").click();
    expect(await frage).toMatchObject({ position: { lat: DOM.latitude, accuracyM: 14 } });
    await expect(app.locator(".chat-question-text")).toHaveText("Wo gibt es hier den besten Döner?");
    await expect(app.locator(".chat-thread")).not.toContainText("51.96");
    // Der nachgestellte Agent gibt den Prompt wieder: Er enthält die Gegend und den Befehl, nicht den Punkt.
    const id = /chat\/([^/]+)/.exec(app.url())![1]!;
    expect(JSON.stringify(await hub.events(id))).not.toMatch(/51\.9634|7\.62569/);

    // Nach dem Neuladen bleibt die Freigabe, bis sie jemand ausschaltet.
    await app.reload();
    await expect(app.locator(".chat-place.is-on")).toBeVisible();
    await app.getByRole("button", { name: "Standort ausschalten" }).first().click();
    await expect(app.locator(".chat-place")).toHaveCount(0);
    await eingabe.fill("Danke");
    frage = gesendet(app);
    await app.locator(".chat-send").click();
    expect((await frage).position).toBeNull();
  });

  test("ohne Erlaubnis des Geräts hilft ein Satz weiter, und die Frage geht trotzdem hinaus", async ({ app, hub }) => {
    await app.context().clearPermissions();
    await app.goto(`${hub.origin}/#/chat`);
    await app.locator(".chat-pin").click();
    await expect(app.locator(".chat-place.is-offer")).toContainText("Standort mitschicken");
    await app.getByRole("button", { name: "Einschalten" }).click();
    await expect(app.locator(".chat-place.is-problem")).toContainText("Erlaube ihn in den Einstellungen des Geräts");
    await bild(app, "abgelehnt");
    await app.locator(".chat-input").fill("Wo ist die nächste Apotheke?");
    const frage = gesendet(app);
    await app.locator(".chat-send").click();
    expect(await frage).not.toHaveProperty("position");
    await expect(app.locator(".chat-answer-text")).toBeVisible();

    // Inzwischen erlaubt: ein Tipp genügt.
    await app.context().grantPermissions(["geolocation"], { origin: hub.origin });
    await app.context().setGeolocation({ ...DOM, accuracy: 1800 });
    await app.getByRole("button", { name: "Nochmal versuchen" }).click();
    await expect(app.locator(".chat-place.is-on")).toContainText("nur auf rund 2 km genau");
  });

  test("einmal abgelehnt fragt der Chat nicht bei jedem Wort neu", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/chat`);
    await app.locator(".chat-input").fill("Restaurants in der Nähe");
    await app.getByRole("button", { name: "Nein danke" }).click();
    await expect(app.locator(".chat-place")).toHaveCount(0);
    await app.locator(".chat-input").fill("Restaurants in der Nähe mit Terrasse");
    await expect(app.locator(".chat-place")).toHaveCount(0);
  });
});
