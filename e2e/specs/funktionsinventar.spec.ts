import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GROUPS, runInventory } from "../support/inventory.ts";
import { test, expect } from "../support/fixtures.ts";
import { repoRoot } from "../support/hub.ts";

/**
 * EPIC-P43 T43.0 (AC-P43-1, Leitplanke E10): das Funktionsinventar als Gate.
 * Jede Zeile aus docs/funktionsinventar.md mit Nachweis „inventar“ hat hier
 * einen Eintrag, der die Funktion über ihren dokumentierten Weg erreicht —
 * am Handy, am Tablet und am PC. Ein Umbau ändert Weg und Eintrag im selben
 * Commit; ein Eintrag entfällt nur mit dokumentierter Nutzerentscheidung.
 *
 * Ein Eintrag ist ein `test.step` (sein Name trägt die ID); je Bereich und
 * Formfaktor läuft ein Test mit eigenem Hub, sonst kostete das Inventar das
 * Gate rund 200 Hub-Starts.
 */
const DOC = resolve(repoRoot, "docs/funktionsinventar.md");

/** Zeilen der Inventar-Tabellen: `| G01 | … | inventar |` bzw. `| X01 | … | spec:name.spec.ts |`,
 * Nachweis auch als Liste `spec:a.spec.ts, b.spec.ts` (eine Funktion, mehrere Specs — jede muss existieren). */
function docRows(): { id: string; proof: string }[] {
  return readFileSync(DOC, "utf8")
    .split("\n")
    .map((line) => /^\|\s*([A-Z]\d{2})\s*\|.*\|\s*([^|]+?)\s*\|\s*$/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ id: m[1]!, proof: m[2]! }));
}

test.describe("Funktionsinventar (EPIC-P43 T43.0, AC-P43-1)", () => {
  test("Dokument und Spec führen dieselben Einträge; fremde Nachweise existieren @desktop", () => {
    const rows = docRows();
    const here = GROUPS.flatMap((g) => g.entries.map((e) => e.id)).sort();
    expect(new Set(here).size, "doppelte ID im Spec").toBe(here.length);
    expect(rows.filter((r) => r.proof === "inventar").map((r) => r.id).sort()).toEqual(here);
    for (const row of rows.filter((r) => r.proof !== "inventar")) {
      // BUG-0343: eine Funktion kann mehrere Specs als Nachweis führen (S82: Bild + Chat-Link, P85).
      const files = /^spec:(.+)$/.exec(row.proof)?.[1]?.split(",").map((f) => f.trim()) ?? [];
      expect(files.length > 0 && files.every((f) => /^[\w.-]+\.spec\.ts$/.test(f)), `${row.id}: Nachweis „${row.proof}“ ist weder „inventar“ noch „spec:<datei>[, <datei>]“`).toBe(true);
      for (const file of files) expect(existsSync(resolve(repoRoot, "e2e/specs", file)), `${row.id}: ${file} fehlt`).toBe(true);
    }
  });

  for (const group of GROUPS) {
    test(`${group.title}: jeder Eintrag ist über seinen Weg erreichbar @tablet @desktop`, async ({ app, hub }, testInfo) => {
      const sessionId = await hub.createSession({ adapter: "claude", prompt: "Inventar-Aufgabe" });
      for (const n of [1, 2, 3, 4]) await hub.createSession({ adapter: "opencode", prompt: `Füllsession ${n}` });
      await hub.until(async () => (await hub.sessions()).every((s) => s.status === "idle"), "alle Sessions bereit");
      await runInventory(app, testInfo.project.name, group.entries, hub.origin + "/", {
        sessionId, title: "Inventar-Aufgabe", adapter: "claude", answer: /Antwort auf: Inventar-Aufgabe/,
        pin: "Füllsession 1", archive: "Füllsession 2", other: "Füllsession 3",
      });
    });
  }
});
