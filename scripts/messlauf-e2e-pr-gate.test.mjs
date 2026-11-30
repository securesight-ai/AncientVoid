// Tier A. EPIC-P94 T94.8: Auswertung des Messlaufs zum PR-Gate `e2e-pr` (ADR-0134).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { auswerten, e2ePrErgebnis, formatiere, ladeZeitfenster, median, quantil, trefferBereiche } from "./messlauf-e2e-pr-gate.mjs";

const fixture = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/messlauf-e2e-pr-gate/prs.json"), "utf8"));
const FENSTER = { since: "2026-11-23", until: "2026-11-30" };

describe("messlauf-e2e-pr-gate: Lagemaße und Seitenabfrage", () => {
  it("Median bei ungerader und gerader Anzahl", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it("p90 nach Nearest-Rank, leer → null", () => {
    expect(quantil([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(quantil([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95)).toBe(10);
    expect(quantil([5], 0.9)).toBe(5);
    expect(quantil([], 0.9)).toBeNull();
  });

  it("eine volle Seite wird zeitlich halbiert, bis keine Abfrage mehr überläuft", () => {
    const alle = Array.from({ length: 90 }, (_, i) => ({ number: i + 1, mergedAt: new Date(Date.parse("2026-11-24") + i * 15 * 60_000).toISOString() }));
    const aufgerufen = [];
    const abfragen = (args) => {
      const [von, bis] = /merged:(\S+)\.\.(\S+)/.exec(args.find((a) => a.startsWith("is:merged"))).slice(1).map(Date.parse);
      aufgerufen.push([von, bis]);
      return alle.filter((pr) => Date.parse(pr.mergedAt) >= von && Date.parse(pr.mergedAt) <= bis).slice(0, 40);
    };
    const prs = ladeZeitfenster({ since: "2026-11-24", until: "2026-11-24" }, abfragen);
    expect(prs).toHaveLength(90);
    expect(aufgerufen.length).toBeGreaterThan(1);
  });

  it("undichte Minute: bricht laut ab statt still zu kürzen", () => {
    const abfragen = () => Array.from({ length: 40 }, (_, i) => ({ number: i + 1 }));
    expect(() => ladeZeitfenster({ since: "2026-11-24", until: "2026-11-24" }, abfragen)).toThrow(/mehr als 40 PRs in einer Minute/);
  });
});

describe("messlauf-e2e-pr-gate: Pfadfilter", () => {
  it("trefft apps/pwa/src, e2e und packages/contracts/src, nicht tests, docs oder package.json", () => {
    const pfade = (...paths) => ({ files: paths.map((path) => ({ path })) });
    expect(trefferBereiche(pfade("apps/pwa/src/App.tsx"))).toEqual(["apps/pwa/src/"]);
    expect(trefferBereiche(pfade("e2e/specs/x.spec.ts", "packages/contracts/src/a.ts"))).toEqual(["e2e/", "packages/contracts/src/"]);
    expect(trefferBereiche(pfade("docs/a.md", "apps/pwa/test/a.test.ts", "packages/contracts/package.json", "apps/pwa/srcx/a.ts"))).toEqual([]);
  });
});

describe("messlauf-e2e-pr-gate: Check e2e-pr", () => {
  it("ohne Check → null, nie grün", () => {
    expect(e2ePrErgebnis({ statusCheckRollup: [] })).toBeNull();
    expect(e2ePrErgebnis({})).toBeNull();
  });

  it("Erfolg ohne roten Schritt → grün; Erfolg mit rotem Schritt (continue-on-error) → rot", () => {
    const check = (conclusion) => ({ statusCheckRollup: [{ name: "e2e-pr", conclusion }] });
    expect(e2ePrErgebnis(check("SUCCESS"))).toBe("gruen");
    expect(e2ePrErgebnis({ ...check("SUCCESS"), e2ePrSchritte: { steps: [{ conclusion: "failure" }] } })).toBe("rot");
    expect(e2ePrErgebnis({ ...check("SUCCESS"), e2ePrSchritte: { conclusion: "failure", steps: [] } })).toBe("rot");
  });

  it("roter Job, Zeitlimit und Abbruch unterscheiden sich vom Rest", () => {
    const check = (conclusion) => ({ statusCheckRollup: [{ name: "e2e-pr", conclusion }] });
    expect(e2ePrErgebnis(check("FAILURE"))).toBe("rot");
    expect(e2ePrErgebnis(check("TIMED_OUT"))).toBe("rot");
    expect(e2ePrErgebnis(check("CANCELLED"))).toBe("sonst");
    expect(e2ePrErgebnis(check("SKIPPED"))).toBe("sonst");
    expect(e2ePrErgebnis({ statusCheckRollup: [{ name: "e2e-pr", conclusion: "", status: "IN_PROGRESS" }] })).toBe("sonst");
  });

  it("der Shard-Check ist nicht der Aggregations-Check", () => {
    expect(e2ePrErgebnis({ statusCheckRollup: [{ name: "e2e-pr-shards (2)", conclusion: "SUCCESS" }] })).toBeNull();
  });
});

describe("messlauf-e2e-pr-gate: auswerten", () => {
  const erg = auswerten(fixture, FENSTER);

  it("zählt nur das Fenster und nur Pfad-PRs", () => {
    expect(erg.gemergt).toBe(7);
    expect(erg.ausserhalb).toBe(1);
    expect(erg.pfad.n).toBe(6);
    expect(erg.pfad.anteil).toBe(85.7);
    expect(erg.pfad.bereiche).toEqual({ "apps/pwa/src/": 1, "e2e/": 5, "packages/contracts/src/": 1 });
    expect(erg.zeilen.map((z) => z.nummer)).toEqual([1, 2, 4, 6, 7, 8]);
  });

  it("(a) Öffnung → Merge: Median über zwei Mittwerte, p90, Ausreißer benannt", () => {
    expect(erg.oeffnungZuMerge).toMatchObject({ n: 6, medianMin: 150, p90Min: 2160, minMin: 5, maxMin: 2160, langsamster: 5 });
    expect(erg.zeilen[0].aMin).toBe(240);
  });

  it("(b) letzter Commit → Merge: Median bei ungerader Anzahl, PR ohne Commit gezählt und übergangen", () => {
    expect(erg.letzterCommitZuMerge).toMatchObject({ n: 5, medianMin: 60, p90Min: 120, minMin: 5, maxMin: 120 });
    expect(erg.ohneCommit).toBe(1);
    expect(erg.zeilen.find((z) => z.nummer === 6).bMin).toBeNull();
  });

  it("Check-Auswertung: ohne Check gezählt, nicht grün; rot bei verify grün", () => {
    expect(erg.checks).toEqual({ mit: 5, gruen: 1, rot: 3, sonst: 1, rotBeiVerifyGruen: 3 });
  });

  it("leere Menge liefert n/a statt 0", () => {
    const leer = auswerten([], FENSTER);
    expect(leer.pfad).toEqual({ n: 0, anteil: null, bereiche: { "apps/pwa/src/": 0, "e2e/": 0, "packages/contracts/src/": 0 } });
    expect(leer.oeffnungZuMerge).toMatchObject({ n: 0, medianMin: null, p90Min: null, langsamster: null });
  });
});

describe("messlauf-e2e-pr-gate: Markdown", () => {
  const pruefstand = { zeitpunkt: "2026-11-30T20:00:00.000Z", gh: "gh version 2.105.0", commit: "abc1234", kommando: "node scripts/messlauf-e2e-pr-gate.mjs --since 2026-11-23 --until 2026-11-30" };
  const text = formatiere(auswerten(fixture, FENSTER), pruefstand);

  it("Prüfstand, Rohzahlen, Prüfstand-Spalten und PR-Liste", () => {
    expect(text).toContain("gh version 2.105.0");
    expect(text).toContain("@ `abc1234`");
    expect(text).toContain("| Gemergte PRs im Fenster | 7 |");
    expect(text).toContain("| (a) Öffnung → Merge | 6 | 2,5 h | 36,0 h | 0,1 h | 36,0 h (PR #8) |");
    expect(text).toContain("| (b) letzter Commit → Merge | 5 | 1,0 h | 2,0 h | 0,1 h | 2,0 h (PR #1) |");
    expect(text).toContain("| `e2e-pr` rot bei `verify` grün | 3 |");
    expect(text).toContain("| #4 | 1,0 h | 0,5 h | SUCCESS | kein Check |");
    expect(text).toContain("| #6 | 0,2 h | n/a | FAILURE | sonst |");
    expect(text).toContain("e2e: Spec \\| mit \\| Röhren");
  });

  it("leere Menge: n/a statt 0", () => {
    const leer = formatiere(auswerten([], FENSTER), pruefstand);
    expect(leer).toContain("| (a) Öffnung → Merge | 0 | n/a | n/a | n/a | n/a |");
  });
});
