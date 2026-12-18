import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FEATURES = join(__dirname, "../../src/features");

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const pfad = join(dir, name);
    return statSync(pfad).isDirectory() ? dateien(pfad) : /\.tsx?$/.test(name) ? [pfad] : [];
  });
}

/** T112.127 (ADR-0146): Zugang und Token gehören der App-Instanz. Ein Feature bekommt sie
 *  als `Http` herein und liest sie nie als Modul-Global. */
describe("PWA-Features ohne Modul-Global für HTTP und Token", () => {
  it("kein Wert-Import aus shared/session/http.ts oder token.ts", () => {
    const treffer = dateien(FEATURES).filter((datei) =>
      readFileSync(datei, "utf8")
        .split("\n")
        .some((zeile) => /^import (?!type\b).*shared\/session\/(http|token)\.ts"/.test(zeile)),
    );
    expect(treffer.map((t) => t.replace(FEATURES, ""))).toEqual([]);
  });
});
