import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Pfade, die relativ zur Quelldatei gebildet werden (`new URL("../x", import.meta.url)`,
 * `resolve(import.meta.dirname, "../x")`), brechen beim Verschieben der Datei still:
 * kein Typfehler, kein Import. Der Feature-Umbau (P101) hat so drei Pfade verschoben
 * (hubctl, Messlauf-Skript, Repo-Wurzel für die Auslieferung) — dieser Test fängt das.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src");

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (path.endsWith(".ts")) out.push(path);
  }
  return out;
}

const URL_FORM = /new URL\(\s*["'`]([^"'`$]+)["'`]\s*,\s*import\.meta\.url\s*\)/g;
const DIR_FORM = /resolve\(\s*import\.meta\.dirname\s*,\s*["'`]([^"'`$]+)["'`]/g;

describe("Pfade relativ zur Quelldatei zeigen auf etwas, das es gibt", () => {
  for (const file of sources(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const [form, re] of [["URL", URL_FORM], ["dirname", DIR_FORM]] as const) {
      for (const match of text.matchAll(re)) {
        const rel = match[1]!;
        it(`${file.slice(SRC.length + 1)}: ${rel} (${form})`, () => {
          expect(existsSync(resolve(dirname(file), rel)), `${rel} von ${file}`).toBe(true);
        });
      }
    }
  }
});
