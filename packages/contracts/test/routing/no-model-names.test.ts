import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * AC-P102-1: „Es steht kein Modellname im Code, nur in der Policy bzw. im Katalog."
 * Der Wächter liest den Quelltext von `routing/` — Kommentare zählen mit, denn auch ein
 * Beispiel im Kommentar wäre ein Modellname im Code. Anbieter- und Modellnamen gehören
 * allein in Fixtures und Policies.
 */
const MODEL_NAME = /glm|opus|sonnet|haiku|qwen|deepseek|claude|gpt/i;
const routingDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../src/routing");

function quelltexte(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? quelltexte(path) : name.endsWith(".ts") ? [path] : [];
  });
}

function modellnamen(text: string): string[] {
  return text.match(new RegExp(MODEL_NAME.source, "gi")) ?? [];
}

describe("Wächter: kein Modellname im Routing-Code (AC-P102-1)", () => {
  it("findet Modellnamen — die Gegenprobe beweist, dass ein leerer Fund etwas heißt", () => {
    for (const name of ["glm-5.3", "Opus", "sonnet", "HAIKU", "qwen3-coder", "DeepSeek", "claude-code", "GPT-5", "alias: sonnet-4-5"]) {
      expect(modellnamen(name), name).toHaveLength(1);
    }
    // Platzhalter und Vertragwörter bleiben ohne Fund.
    for (const name of ["fixture/local", "fixture/cloud-s", "routing", "tier", "adapter"]) expect(modellnamen(name), name).toEqual([]);
  });

  it("in packages/contracts/src/routing/ steht keiner", () => {
    const files = quelltexte(routingDir);
    expect(files.length).toBeGreaterThan(0);
    const funde = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) => modellnamen(line).map((name) => `${file.slice(routingDir.length + 1)}:${i + 1}: ${name}`)),
    );
    expect(funde).toEqual([]);
  });
});
