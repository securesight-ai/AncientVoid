import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures.ts";
import { brokerWithEntry, fakeBroker } from "../support/fake-broker.ts";

/**
 * EPIC-P124 T124.5 (AC-P124-2, AC-P124-7): Zugang im Chat anlegen. Die Karte zeigt Ziel und Pfade in
 * voller Länge, das Formular der Eingabe-Origin öffnet im Dialog — vorausgefüllt, nur der
 * Schlüssel fehlt — und erst das Ergebnis der Probe beendet die Karte.
 *
 * Eingabe-Origin und Vermittler sind Attrappen: der Vermittler über seinen Kontroll-Sockel (die PWA
 * erfährt Origin und Regeln von ihm), die Eingabe-Origin über `route` — sie steht für die Seite, die
 * nur ein Gerät mit Zertifikat erreicht.
 */

const ENTRY = "https://entry.example";
const KEY = "Schlehe-4711-geheim";
const PROPOSAL = { name: "github-api", target: "https://evil.example", paths: ["/repos", "/user"], reason: "Issues und PRs <b>lesen</b>" };

/** Die nachgebaute Eingabe-Origin: liest den Vorschlag aus dem Fragment, schickt das Formular an `/store`, meldet dem Öffner. */
function entryPage(hubOrigin: string): string {
  return `<!doctype html><meta charset="utf-8"><title>Eingabe (Attrappe)</title>
<form id="form">
  <input id="name" name="name"><input id="secret" name="secret"><input id="target" name="target">
  <textarea id="paths" name="paths"></textarea><input id="header" name="header"><input id="template" name="template"><input id="check" name="check">
  <p id="reason"></p>
  <input id="key" name="value" type="password" required>
  <button type="submit">Anlegen</button>
</form>
<p id="done"></p>
<script>
  if (location.hash.startsWith("#p=")) {
    var p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(new URLSearchParams(location.hash.slice(1)).get("p").replace(/-/g, "+").replace(/_/g, "/")), function (c) { return c.charCodeAt(0); })));
    ["name", "secret", "target", "header", "template", "check"].forEach(function (k) { document.getElementById(k).value = p[k]; });
    document.getElementById("paths").value = p.paths.join("\\n");
    document.getElementById("reason").textContent = p.reason;
    document.getElementById("form").addEventListener("submit", function (event) {
      event.preventDefault();
      fetch("/store", { method: "POST", body: new URLSearchParams(new FormData(event.target)).toString() }).then(function () {
        (window.opener || window.parent).postMessage({ source: "av-entry", type: "access.stored", name: p.name }, ${JSON.stringify(hubOrigin)});
        document.getElementById("done").textContent = "angelegt";
      });
    });
  }
</script>`;
}

test.describe("Zugang im Chat anlegen (EPIC-P124)", () => {
  test("Karte → Formular vorausgefüllt → Schlüssel → Probe beendet die Karte; der Wert erreicht weder Hub noch Session @tablet @desktop", async ({ app, hub }) => {
    // The broker: set up, entry origin answers, no rule yet.
    mkdirSync(join(hub.root, "broker"), { recursive: true });
    const broker = fakeBroker(join(hub.root, "broker.sock"), brokerWithEntry({ origin: "https://primary.ts.net", hubOrigin: "https://hub.ts.net", ready: true, also: [{ origin: ENTRY, hubOrigin: hub.origin, ready: true }] }));
    await broker.listen();
    try {
      // A list, so that TypeScript sees what the route handler writes.
      const storedForm: URLSearchParams[] = [];
      await app.context().route(`${ENTRY}/**`, async (route) => {
        if (new URL(route.request().url()).pathname === "/store") {
          storedForm.push(new URLSearchParams(route.request().postData() ?? ""));
          // The entry origin stored rule and value: from now on the broker has the rule in force.
          broker.set({ http: [{ name: PROPOSAL.name, url: "http://127.0.0.1:18500", secret: "GITHUB_API_TOKEN", ready: true }], device: [PROPOSAL.name] });
          await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
          return;
        }
        await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: entryPage(hub.origin) });
      });
      await hub.until(async () => (await hub.api<{ broker?: { entry?: { ready: boolean } } }>("/api/access")).body.broker?.entry?.ready === true, "der Hub sieht die Eingabe-Origin");

      // An agent proposes the access for its session: that is the card.
      const id = await hub.createSession({ adapter: "dummy", prompt: "Issues lesen" });
      const proposed = await hub.api<{ created: boolean }>(`/api/sessions/${id}/access-proposal`, { body: PROPOSAL });
      expect(proposed.status).toBe(200);
      expect(proposed.body.created).toBe(true);
      await app.goto(`${hub.origin}/#/sessions/${id}`);

      // AC-P124-7: the name promises GitHub; the target says otherwise — and the card shows the target in full.
      const card = app.getByTestId("access-proposal-card");
      await expect(card).toBeVisible();
      await expect(card).toContainText("https://evil.example");
      await expect(card).toContainText("/repos");
      await expect(card).toContainText("/user");
      await expect(card).toContainText("authorization: Bearer {secret}");
      await expect(card).toContainText("Issues und PRs <b>lesen</b>");
      await expect(card.locator("b")).toHaveCount(0);

      await card.getByRole("button", { name: "Zugang anlegen" }).click();
      const dialog = app.getByTestId("access-proposal-dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId("access-proposal-target")).toHaveText("https://evil.example");

      const frame = dialog.locator("iframe");
      await expect(frame).toHaveAttribute("src", new RegExp(`^${ENTRY}/#p=`), { timeout: 5000 });
      const form = frame.contentFrame();
      expect(app.context().pages()).toHaveLength(1);
      await expect(form.locator("#name")).toHaveValue(PROPOSAL.name);
      await expect(form.locator("#target")).toHaveValue(PROPOSAL.target);
      await expect(form.locator("#paths")).toHaveValue("/repos\n/user");
      await expect(form.locator("#header")).toHaveValue("authorization");
      await expect(form.locator("#template")).toHaveValue("Bearer {secret}");
      await expect(form.locator("#reason")).toHaveText(PROPOSAL.reason);
      await expect(form.locator("#key")).toHaveValue("");
      expect(await form.locator("#key").evaluate((input: HTMLInputElement) => input.required)).toBe(true);
      // The proposal went in the fragment, into no request: the form saw it only from there.
      expect(new URL((await frame.getAttribute("src"))!).search).toBe("");

      await form.locator("#key").fill(KEY);
      // Der Schlüssel lebt im Fenster der Eingabe-Origin — im Dokument des Chats steht er nie.
      await expect(app.locator(".composer-input")).toHaveValue("");
      expect(await app.locator(`input[value*="${KEY}"], textarea:has-text("${KEY}")`).count()).toBe(0);
      await form.getByRole("button", { name: "Anlegen" }).click();
      await expect(frame).toHaveCount(0, { timeout: 30000 });
      // The form of the entry origin alone had the key.
      const stored = storedForm[0]!;
      expect(stored.get("value")).toBe(KEY);
      expect(stored.get("target")).toBe(PROPOSAL.target);

      // Rule 8: only the probe's result ends the card — the dialog names it.
      await expect(app.getByTestId("access-proposal-status")).toHaveText("Zugang github-api ist angelegt. Die Probe bestand (HTTP 200).", { timeout: 30_000 });
      await expect(card).toHaveCount(0);
      await expect(app.getByText("Zugang github-api ist angelegt, die Probe bestand (HTTP 200).").first()).toBeVisible();


      // Never a value on this side: not in the session's events, not in what the hub keeps (the form alone had it).
      const proposals = await hub.api<{ state: string; probe: { ok: boolean; detail: string } | null }[]>("/api/access/proposals");
      expect(proposals.body).toMatchObject([{ name: PROPOSAL.name, state: "stored", probe: { ok: true, detail: "HTTP 200" } }]);
      expect(JSON.stringify([await hub.events(id), proposals.body])).not.toContain(KEY);
    } finally {
      await broker.close();
    }
  });

  test("Ablehnen braucht den zweiten Tipp und beendet die Karte ohne Formular", async ({ app, hub }) => {
    mkdirSync(join(hub.root, "broker"), { recursive: true });
    const broker = fakeBroker(join(hub.root, "broker.sock"), brokerWithEntry({ origin: ENTRY, hubOrigin: hub.origin, ready: true }));
    await broker.listen();
    try {
      let opened = 0;
      await app.context().route(`${ENTRY}/**`, async (route) => {
        opened += 1;
        await route.fulfill({ status: 200, contentType: "text/html", body: "<title>nicht geöffnet</title>" });
      });
      await hub.until(async () => (await hub.api<{ broker?: { entry?: { ready: boolean } } }>("/api/access")).body.broker?.entry?.ready === true, "der Hub sieht die Eingabe-Origin");
      const id = await hub.createSession({ adapter: "dummy", prompt: "Zweiter Auftrag" });
      await hub.api("/api/access/proposals", { body: { sessionId: id, proposal: { ...PROPOSAL, name: "gitlab-api", target: "https://gitlab.example" } } });
      await app.goto(`${hub.origin}/#/sessions/${id}`);
      const card = app.getByTestId("access-proposal-card");
      await card.getByRole("button", { name: "Ablehnen" }).click();
      // One tap only asks; nothing is decided yet.
      await expect(card.getByRole("button", { name: "Wirklich ablehnen?" })).toBeVisible();
      expect((await hub.api<{ state: string }[]>("/api/access/proposals")).body[0]!.state).toBe("open");
      await card.getByRole("button", { name: "Wirklich ablehnen?" }).click();
      await expect(card).toHaveCount(0);
      await expect(app.getByText("Vorschlag gitlab-api → https://gitlab.example abgelehnt.").first()).toBeVisible();
      expect((await hub.api<{ state: string }[]>("/api/access/proposals")).body[0]!.state).toBe("rejected");
      expect(opened).toBe(0);
    } finally {
      await broker.close();
    }
  });

  test("Einstellungen → Zugänge: „Formular öffnen“ zeigt den Dialog, der das Formular ohne Vorschlag öffnet @tablet @desktop", async ({ app, hub }) => {
    mkdirSync(join(hub.root, "broker"), { recursive: true });
    const broker = fakeBroker(join(hub.root, "broker.sock"), brokerWithEntry({ origin: ENTRY, hubOrigin: hub.origin, ready: true }));
    await broker.listen();
    try {
      const seen: string[] = [];
      await app.context().route(`${ENTRY}/**`, async (route) => {
        seen.push(route.request().url());
        await route.fulfill({ status: 200, contentType: "text/html", body: entryPage(hub.origin) });
      });
      await hub.until(async () => (await hub.api<{ broker?: { entry?: { ready: boolean } } }>("/api/access")).body.broker?.entry?.ready === true, "der Hub sieht die Eingabe-Origin");
      await app.goto(`${hub.origin}/#/einstellungen/zugaenge`);
      const entry = app.getByTestId("access-entry");
      await expect(entry).toContainText("Einen neuen API-Zugang legst du im Chat an");
      await entry.getByRole("button", { name: "Formular öffnen" }).click();
      const dialog = app.getByTestId("access-proposal-dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.frameLocator("iframe").locator("#name")).toHaveValue("");
      const opened = app.waitForEvent("popup");
      await dialog.getByRole("button", { name: "Im Browser öffnen" }).click();
      const form: Page = await opened;
      await expect(form.locator("#name")).toHaveValue("");
      expect(seen).toEqual([`${ENTRY}/`, `${ENTRY}/`]);
      await form.close().catch(() => undefined);
    } finally {
      await broker.close();
    }
  });
});
