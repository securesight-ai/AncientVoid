import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "../support/fixtures.ts";
import { brokerWithEntry, fakeBroker } from "../support/fake-broker.ts";

/**
 * EPIC-P124 (AC-P124-5, PM124-2): fehlt die Eingabe-Origin oder antwortet sie nicht, bleibt der Weg
 * über den Editor — und der Zustand steht in Einstellungen → Zugänge. Keine Karte, kein Formular,
 * die Route des Agenten lehnt ab.
 */
const ENTRY = "https://entry.example:8443";
const PROPOSAL = { name: "github-api", target: "https://api.github.com", paths: ["/repos"], reason: "Issues lesen" };

test.describe("Zugang anlegen ohne Chat-Weg (AC-P124-5)", () => {
  test("ohne eingerichtete Eingabe-Origin: Einstellungen nennen Befehl und Editor, die Route lehnt ab, keine Karte", async ({ app, hub }) => {
    await app.goto(`${hub.origin}/#/einstellungen/zugaenge`);
    const entry = app.getByTestId("access-entry");
    await expect(entry).toContainText("Die Eingabe-Origin ist nicht eingerichtet.");
    await expect(entry).toContainText("install.sh --user <Konto> --entry <host:port> --hub <Adresse der PWA>");
    await expect(entry).toContainText("sudo av-zugang-edit secrets");
    await expect(entry.getByRole("button", { name: "Formular öffnen" })).toHaveCount(0);

    const id = await hub.createSession({ adapter: "dummy", prompt: "ohne Chat-Weg" });
    const refused = await hub.api<{ error: string }>("/api/access/proposals", { body: { sessionId: id, proposal: PROPOSAL } });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe("entry_not_ready");
    expect((await hub.events(id)).some((event) => String(event.payload.kind).startsWith("access.proposal"))).toBe(false);
  });

  test("eingerichtet, aber still: der Zustand steht da mit dem, was zu prüfen ist — kein Formular, die Route lehnt ab", async ({ app, hub }) => {
    mkdirSync(join(hub.root, "broker"), { recursive: true });
    const broker = fakeBroker(join(hub.root, "broker.sock"), brokerWithEntry({ origin: ENTRY, hubOrigin: hub.origin, ready: false }));
    await broker.listen();
    try {
      await hub.until(async () => (await hub.api<{ broker?: { entry?: { origin: string } | null } }>("/api/access")).body.broker?.entry?.origin === ENTRY, "der Hub sieht die stille Eingabe-Origin");
      await app.goto(`${hub.origin}/#/einstellungen/zugaenge`);
      const entry = app.getByTestId("access-entry");
      await expect(entry).toContainText(`Die Eingabe-Origin ist eingerichtet, antwortet aber nicht: ${ENTRY}`);
      await expect(entry).toContainText("systemctl status ancientvoid-enrollment.service");
      await expect(entry).toContainText("sudo av-zugang-edit secrets");
      await expect(entry.getByRole("button", { name: "Formular öffnen" })).toHaveCount(0);

      const id = await hub.createSession({ adapter: "dummy", prompt: "stille Origin" });
      const refused = await hub.api<{ error: string }>("/api/access/proposals", { body: { sessionId: id, proposal: PROPOSAL } });
      expect(refused.status).toBe(400);
      expect(refused.body.error).toBe("entry_not_ready");
      // Antwortet die Origin, steht der Weg offen — ohne Neustart von PWA oder Hub.
      broker.set({ entry: { origin: ENTRY, hubOrigin: hub.origin, ready: true } });
      await hub.until(async () => (await hub.api<{ broker?: { entry?: { ready: boolean } } }>("/api/access")).body.broker?.entry?.ready === true, "die Eingabe-Origin antwortet");
      await app.reload();
      await expect(entry.getByRole("button", { name: "Formular öffnen" })).toBeVisible();
      await expect(entry).not.toContainText("antwortet aber nicht");
    } finally {
      await broker.close();
    }
  });
});
