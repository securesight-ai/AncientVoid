import { test, expect, sessionTab } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/**
 * Nutzerauftrag 23.12.2026: drei Stufen im Chat — „Überblick“ (Nachrichten, Fragen, eine Zeile je Arbeit),
 * „Details“ (Schritte, letzte Nachricht offen), „Alles“ (der ganze Verlauf). Regeln: chat-level.test.ts.
 */
const LONG = Array.from({ length: 14 }, (_, i) => `Absatz ${i + 1} einer langen Nachricht mit genug Text zum Falten.`).join("\n\n");
const level = (app: Page, name: "overview" | "details" | "all") => app.getByTestId(`chat-level-${name}`).first();
const idle = (hub: { until: (f: () => Promise<boolean>, what: string) => Promise<unknown>; sessions: () => Promise<{ status: string }[]> }) =>
  hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "Zug fertig");
/** Sichtprüfung: CHAT_SHOT=<Ordner> legt Bilder ab; läuft in CI nicht. */
const shot = async (app: Page, name: string) => {
  if (process.env.CHAT_SHOT) await app.screenshot({ path: `${process.env.CHAT_SHOT}/${test.info().project.name}-${name}.png` });
};

test("Überblick, Details, Alles: was jede Stufe zeigt, und die Wahl übersteht ein Neuladen @tablet @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: `BREITENTEST DENKPFAD\n\n${LONG}` });
  await idle(hub);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const tail = app.locator(".tail-scroll").first();
  const answer = tail.locator(".event.assistant").last();
  const work = tail.locator(".turn-work");

  // 1. Überblick ist die Vorgabe: beide Nachrichten als Vorschau, Arbeit eine Zeile, kein Denken.
  await expect(level(app, "overview")).toHaveAttribute("aria-checked", "true");
  await expect(answer).toHaveAttribute("data-folded", "true");
  await expect(tail.locator(".event.user")).toHaveAttribute("data-folded", "true");
  await expect(answer).toContainText("Absatz 1 einer");
  await expect(answer).not.toContainText("Absatz 14");
  await expect(work).toHaveCount(1);
  await expect(work.locator(".turn-step")).toHaveCount(0);
  await expect(tail).not.toContainText("Ich lese zuerst die README.");
  await shot(app, "1-ueberblick");
  // Aufgeklappte Arbeit zeigt ihre Schritte, das Denken bleibt weg.
  await work.locator(".turn-summary").click();
  await expect(work.locator(".turn-step")).toHaveCount(2);
  await expect(work.locator(".turn-note")).toHaveCount(0);
  await work.locator(".turn-summary").click();
  // Tippen klappt auf, die Wahl bleibt.
  await answer.locator(".summary").click();
  await expect(answer).toContainText("Absatz 14");
  await app.reload();
  await expect(answer).toContainText("Absatz 14");
  await answer.getByRole("button", { name: "Nachricht einklappen" }).click();
  await expect(answer).toHaveAttribute("data-folded", "true");

  // 2. Details, mit der Tastatur gewählt: Denken ist eine Notiz der Arbeit.
  await level(app, "overview").focus();
  await app.keyboard.press("ArrowRight");
  await expect(level(app, "details")).toHaveAttribute("aria-checked", "true");
  await expect(level(app, "details")).toBeFocused();
  await work.locator(".turn-summary").click();
  await expect(work.locator(".turn-note.thinking")).toHaveCount(2);
  await expect(tail.locator(".event.thinking")).toHaveCount(0);
  await shot(app, "2-details");
  await app.reload();
  await expect(level(app, "details")).toHaveAttribute("aria-checked", "true");

  // 3. Alles: jedes Ereignis, ungefiltert.
  await level(app, "all").focus();
  await level(app, "all").click();
  const seqs = (await hub.events(id)).map((e) => e.seq);
  await expect.poll(() => tail.locator(".event[data-seq]").evaluateAll((els) => els.map((el) => Number(el.getAttribute("data-seq"))))).toEqual(seqs);
  await shot(app, "3-alles");
  await app.reload();
  await expect(level(app, "all")).toHaveAttribute("aria-checked", "true");
  await expect(tail.locator(".event.thinking").first()).toBeVisible();
});

test("Details: die letzte Nachricht steht offen, ältere sind zugeklappt", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: `BREITENTEST\n\n${LONG}` });
  await idle(hub);
  await hub.api(`/api/sessions/${id}/steer`, { body: { kind: "prompt", text: `BREITENTEST zwei\n\n${LONG}` } });
  await hub.until(async () => (await hub.events(id)).filter((e) => e.type === "assistant").length === 2, "zweite Antwort");
  await idle(hub);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await sessionTab(app, "Details");
  const answers = app.locator(".tail-scroll .event.assistant");
  await expect(answers.first()).toHaveAttribute("data-folded", "true");
  await expect(answers.last()).toContainText("Absatz 14");
});

test("eine Frage an den Nutzer ist nie zugeklappt, kurze Nachrichten haben keinen Klappknopf @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: `BREITENTEST\n\n${LONG}\n\nSoll ich das so umsetzen?` });
  await idle(hub);
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const answer = app.locator(".tail-scroll .event.assistant").last();
  await expect(answer.getByText("Soll ich das so umsetzen?")).toBeVisible();
  await expect(answer.locator(".message-fold")).toHaveCount(0);
  await expect(app.locator(".quick-confirm")).toBeVisible();
  await shot(app, "4-frage");
  const short = await hub.createSession({ adapter: "opencode", prompt: "Kurz" });
  await idle(hub);
  await app.goto(`${hub.origin}/#/sessions/${short}`);
  await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Kurz/)).toBeVisible();
  await expect(app.locator(".tail-scroll .message-fold")).toHaveCount(0);
});

test("eine Fundstelle im Denken wird sichtbar, ohne die gespeicherte Wahl zu ändern @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "DENKPFAD" });
  await idle(hub);
  const events = await hub.events(id);
  const thought = events.filter((e) => e.type === "thinking").at(-1)!;
  const result = events.filter((e) => e.type === "tool_result")[0]!;
  await app.goto(`${hub.origin}/#/sessions/${id}/seq/${thought.seq}`);
  await expect(level(app, "details")).toHaveAttribute("aria-checked", "true");
  await expect(app.locator(`.turn-note[data-seq="${thought.seq}"]`)).toBeInViewport();
  expect(await app.evaluate(() => localStorage.getItem("ancientvoid.filter"))).not.toBe("details");
  // Neu geladen gilt wieder die Wahl des Geräts; ein Werkzeugergebnis führt schon im Überblick zu seinem Schritt.
  await app.goto(`${hub.origin}/#/sessions/${id}/seq/${result.seq}`);
  await app.reload();
  await expect(level(app, "overview")).toHaveAttribute("aria-checked", "true");
  await expect(app.locator(".turn-step-io").first()).toContainText("# Alpha");
});

/** Ein Sprung innerhalb der Sitzung; die getroffene Zeile trägt kurz die Marke `hit-target`. */
async function jumpOnto(app: Page, id: string, seq: number): Promise<void> {
  await app.evaluate((hash) => void (location.hash = hash), `#/sessions/${id}/seq/${seq}`);
}

test("Details: eine Fundstelle in der offen stehenden Antwort — „einklappen“ klappt zu @desktop", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: `BREITENTEST\n\n${LONG}` });
  await idle(hub);
  const seq = (await hub.events(id)).filter((e) => e.type === "assistant").at(-1)!.seq;
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await sessionTab(app, "Details");
  const answer = app.locator(".tail-scroll .event.assistant").last();
  // Die jüngste Antwort steht von sich aus offen; die Fundstelle ändert daran nichts — ihr Klick muss trotzdem wirken.
  await expect(answer).toContainText("Absatz 14");
  await jumpOnto(app, id, seq);
  await expect(answer).toHaveClass(/\bhit-target\b/);
  await answer.getByRole("button", { name: "Nachricht einklappen" }).click();
  await expect(answer).toHaveAttribute("data-folded", "true");
  await expect(answer).not.toContainText("Absatz 14");
});

test("Überblick: eine selbst aufgeklappte Nachricht lässt sich nach einem Sprung darauf zuklappen", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: `BREITENTEST\n\n${LONG}` });
  await idle(hub);
  const seq = (await hub.events(id)).filter((e) => e.type === "assistant").at(-1)!.seq;
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  const answer = app.locator(".tail-scroll .event.assistant").last();
  await answer.locator(".summary").click();
  await expect(answer).toContainText("Absatz 14");
  await jumpOnto(app, id, seq);
  await expect(answer).toHaveClass(/\bhit-target\b/);
  await answer.getByRole("button", { name: "Nachricht einklappen" }).click();
  await expect(answer).toHaveAttribute("data-folded", "true");
  await expect(answer).not.toContainText("Absatz 14");
});

test("der Umschalter passt bei 360 px: volle Beschriftung, Tippziel, frei von Dock-Griff und Sprachknopf", async ({ app, hub }) => {
  const id = await hub.createSession({ adapter: "opencode", prompt: "Schmal" });
  await idle(hub);
  await app.setViewportSize({ width: 360, height: 740 });
  await app.goto(`${hub.origin}/#/sessions/${id}`);
  await expect(level(app, "overview")).toBeVisible();
  const problems = await app.getByTestId("chat-level").first().evaluate((group) => {
    const out: string[] = [];
    for (const button of group.querySelectorAll<HTMLElement>("[role=radio]")) {
      const box = button.getBoundingClientRect();
      if (button.scrollWidth > button.clientWidth) out.push(`${button.textContent}: abgeschnitten`);
      if (box.height < 44) out.push(`${button.textContent}: ${box.height} px hoch`);
      for (const x of [box.left + 4, box.left + box.width / 2, box.right - 4]) {
        const hit = document.elementFromPoint(x, box.top + box.height / 2);
        if (hit !== button) out.push(`${button.textContent}: verdeckt von ${hit?.className}`);
      }
    }
    return out;
  });
  expect(problems).toEqual([]);
  await shot(app, "5-schmal");
});

test.describe("Live-Denken", () => {
  test.use({ hubOptions: { dummyLiveFrames: true, dummyLiveThinkingFrames: true, dummyBlockLeadMs: 2500, dummyEventsPerSecond: 5, dummyAutoStop: 60 } });

  test("im Überblick steht nur „Denkt …“, nie der Text; die wachsende Antwort bleibt sichtbar @desktop", async ({ app, hub }) => {
    const id = await hub.createSession({ adapter: "dummy" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    const tail = app.locator(".tail-scroll").first();
    // Jeder Zwischenstand zählt, nicht nur der letzte: der Text darf nie aufblitzen.
    await app.evaluate(() => {
      const w = globalThis as unknown as { __seen: string[] };
      w.__seen = [];
      new MutationObserver(() => {
        const text = document.querySelector(".tail-scroll")?.textContent ?? "";
        if (text.includes("dummy thinking")) w.__seen.push(text.slice(-200));
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await expect(tail.getByText("Denkt …")).toBeVisible({ timeout: 20_000 });
    await shot(app, "6-denkt");
    await expect(app.getByTestId("chat-live-assistant")).toBeVisible({ timeout: 20_000 });
    await app.waitForTimeout(3000);
    expect(await app.evaluate(() => (globalThis as unknown as { __seen: string[] }).__seen)).toEqual([]);
    expect(await tail.locator(".turn-work.running").count()).toBeLessThanOrEqual(1);
  });
});
