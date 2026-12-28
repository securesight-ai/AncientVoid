import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultDiagnosticsIo } from "../../../src/features/diagnostics/index.ts";
import type { FormatterSettings } from "@ancientvoid/contracts";
import { formatterView, readFormatterSettings, saveFormatterSettings } from "../../../src/features/diagnostics/application/formatters.ts";
import { formatText } from "../../../src/features/diagnostics/application/format.ts";
import { jsonIndent, layoutJson } from "../../../src/features/diagnostics/application/json-layout.ts";
import { jsonError } from "../../../src/features/diagnostics/application/run.ts";

const layout = (text: string) => layoutJson(text, jsonIndent(text), 10_000_000)!;
/** Alles außer Leerraum zwischen den Zeichenketten und Werten. */
const skeleton = (text: string) => text.replace(/("(?:[^"\\]|\\.)*")|\s+/g, "$1");

describe("JSON anordnen (EPIC-P128 T128.21)", () => {
  it("behält Zahlen, Reihenfolge, doppelte Schlüssel und Schreibweisen", () => {
    const text = '{"id":12345678901234567890,"b":1.0,"a":"\\u00e4 \\" , {","a":[1,2],"leer":{},"liste":[ ]}\n';
    const out = layout(text);
    expect(out).toBe('{ "id": 12345678901234567890, "b": 1.0, "a": "\\u00e4 \\" , {", "a": [1, 2], "leer": {}, "liste": [] }\n');
    expect(skeleton(out)).toBe(skeleton(text));
  });

  it("bricht Langes um, lässt Kurzes in der Zeile und übernimmt die Einrückung", () => {
    expect(layout('{\n\t"a":[1,2],\n "b":{"c":\ntrue}}')).toBe('{\n\t"a": [1, 2],\n\t"b": {\n\t\t"c": true\n\t}\n}');
    const long = JSON.stringify({ werte: Array.from({ length: 40 }, (_, i) => i) });
    expect(layout(long).split("\n")).toHaveLength(44);
  });

  it("ändert über alle JSON-Dateien des Repos keinen Inhalt und beim zweiten Mal nichts", () => {
    const root = resolve(import.meta.dirname, "../../../../..");
    const files = execFileSync("git", ["ls-files", "*.json"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
    let checked = 0;
    for (const file of files) {
      const text = readFileSync(join(root, file), "utf8").replace(/\r\n?/g, "\n");
      if (text.length > 512 * 1024 || jsonError(text)) continue;
      const once = layout(text);
      expect(skeleton(once), file).toBe(skeleton(text));
      expect(layoutJson(once, jsonIndent(text), 10_000_000), file).toBe(once);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("gibt bei zu großem Ergebnis auf", () => {
    expect(layoutJson("[".repeat(400) + "]".repeat(400), "  ", 1000)).toBeNull();
  });

  it("nennt die Stelle des Fehlers, auch wenn V8 sie verschweigt", () => {
    expect(jsonError('{\n  "a": 1,\n  "b": ,\n  "c": 2\n}')).toMatchObject({ line: 3, column: 8 });
    expect(jsonError('{\n  "a": 1,\n}')).toMatchObject({ line: 3, column: 1 });
    expect(jsonError('{\n  "a": 1')).toMatchObject({ line: 2, column: 9 });
    expect(jsonError('{"a": 1}')).toBeNull();
  });
});

describe("Text aus dem Editor formatieren", () => {
  let dir: string;
  let env: NodeJS.ProcessEnv;
  let settings: FormatterSettings;
  const code = { languageOf: () => "", resolveFile: async (root: string, path: string) => (path.startsWith("..") ? null : { rel: path, real: join(root, path), size: 1, revision: "r" }) };
  const run = (path: string, text: string, base = text, trusted = false) => formatText(code, dir, path, { text, base }, { trusted, env, settings, io: defaultDiagnosticsIo() });
  /** Ersatzwerkzeug: schreibt seinen Namen vor den Text; `bad` im Text bricht es ab. */
  const tool = async (path: string, mark: string) => {
    const file = join(dir, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `#!/bin/sh\ntext=$(cat)\ncase "$text" in *bad*) echo kaputt >&2; exit 1;; esac\nprintf '%s\\n' "${mark}" "$(printf '%s' "$text" | grep -v '^${mark}$')"\n`);
    await chmod(file, 0o755);
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-format-"));
    env = { PATH: `${join(dir, "hub-bin")}:/usr/bin:/bin`, HOME: dir };
    settings = { onSave: true, tools: {} };
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("JSON: formatiert ohne Freigabe und sagt, ob die Datei vorher sauber war", async () => {
    expect(await run("a.json", '{\n"a":1}\n', '{\n  "a": 0\n}\n')).toMatchObject({ state: "ok", tool: "JSON", text: '{\n  "a": 1\n}\n', applyOnSave: true });
    expect(await run("a.json", '{\n"a":1}\n', '{\n"a":0}\n')).toMatchObject({ state: "ok", applyOnSave: false });
    expect(await run("a.json", "{}", "kaputt")).toMatchObject({ state: "ok", applyOnSave: false });
  });

  it("meldet Syntaxfehler in JSON und Python mit Stelle; Kommentare in JSON sind keiner", async () => {
    expect(await run("a.json", '{\n  "a": 1,\n}')).toMatchObject({ state: "syntax", error: { line: 3, column: 1 }, text: null });
    expect(await run("a.py", 'x = 1\ns = "😀" +\n')).toMatchObject({ state: "syntax", error: { line: 2 } });
    expect(await run("tsconfig.json", '{\n  // Ziel\n  "a": 1\n}')).toMatchObject({ state: "no_tool", tool: "biome, prettier" });
    expect(await run("a.json", '{ "url": "https://x" }')).toMatchObject({ state: "ok" });
  });

  it("Python: nimmt das Werkzeug, das pyproject.toml nennt, und kein anderes", async () => {
    await tool("hub-bin/ruff", "# ruff");
    expect(await run("a.py", "x = 1\n")).toMatchObject({ state: "ok", tool: "ruff", text: "# ruff\nx = 1\n" });
    await writeFile(join(dir, "pyproject.toml"), "[tool.black]\nline-length = 120\n");
    expect(await run("a.py", "x = 1\n")).toMatchObject({ state: "no_tool", tool: "black" });
    await tool("hub-bin/black", "# black");
    expect(await run("a.py", "x = 1\n")).toMatchObject({ state: "ok", tool: "black" });
  });

  it("Werkzeug aus dem Projekt läuft erst nach Freigabe", async () => {
    await tool(".venv/bin/ruff", "# projekt");
    expect(await run("pkg/a.py", "x = 1\n")).toMatchObject({ state: "untrusted", tool: "ruff (Projekt)", text: null });
    await mkdir(join(dir, "pkg"));
    expect(await run("pkg/a.py", "x = 1\n", "# projekt\nx = 0\n", true)).toMatchObject({ state: "ok", text: "# projekt\nx = 1\n", applyOnSave: true });
  });

  it("prettier zählt nur als eigene Abhängigkeit des Projekts; Fehler bleiben Fehler", async () => {
    await tool("node_modules/.bin/prettier", "/* p */");
    await writeFile(join(dir, "package.json"), "{}");
    expect(await run("a.ts", "x\n", "x\n", true)).toMatchObject({ state: "no_tool", tool: "biome, prettier" });
    await writeFile(join(dir, "package.json"), '{ "devDependencies": { "prettier": "3" } }');
    expect(await run("a.ts", "x\n", "x\n")).toMatchObject({ state: "untrusted" });
    expect(await run("a.ts", "x\n", "x\n", true)).toMatchObject({ state: "ok", tool: "prettier (Projekt)", applyOnSave: false });
    expect(await run("a.ts", "bad\n", "x\n", true)).toMatchObject({ state: "failed", detail: "kaputt", text: null });
    expect(await run("a.json", "{}", "{}")).toMatchObject({ state: "untrusted" });
  });

  it("prettier vom Hub: ohne Projektkonfiguration sofort, mit ihr erst nach Freigabe, denn sie darf Plugins laden", async () => {
    await mkdir(join(dir, "hub-bin"));
    await writeFile(join(dir, "hub-bin/prettier"), "#!/bin/sh\ncat >/dev/null\necho \"$1\"\n", { mode: 0o755 });
    expect(await run("a.md", "x\n")).toMatchObject({ state: "ok", tool: "prettier", text: "--config\n" });
    await writeFile(join(dir, ".prettierrc.json"), "{}");
    expect(await run("a.md", "x\n")).toMatchObject({ state: "untrusted", tool: "prettier" });
    expect(await run("a.md", "x\n", "x\n", true)).toMatchObject({ state: "ok", text: "--stdin-filepath\n" });
    await rm(join(dir, ".prettierrc.json"));
    await writeFile(join(dir, "package.json"), '{ "prettier": {} }');
    expect(await run("a.md", "x\n")).toMatchObject({ state: "untrusted" });
  });

  it("die Einstellung schlägt die Automatik: Werkzeug, aus, und kein Formatieren beim Speichern", async () => {
    await tool("hub-bin/ruff", "# ruff");
    await tool("hub-bin/black", "# black");
    settings.tools = { python: "black", json: "off" };
    expect(await run("a.py", "x = 1\n", "# black\ny = 1\n")).toMatchObject({ tool: "black", applyOnSave: true });
    expect(await run("a.json", "{}")).toMatchObject({ state: "off" });
    expect(await run("a.json", "{")).toMatchObject({ state: "syntax" });
    settings.onSave = false;
    expect(await run("a.py", "x = 1\n", "# black\ny = 1\n")).toMatchObject({ state: "ok", applyOnSave: false });
  });

  it("Skripte ohne Endung nennen ihre Sprache in der ersten Zeile", async () => {
    await tool("hub-bin/shfmt", "# sh");
    await tool("hub-bin/ruff", "# py");
    expect(await run("pre-push", "#!/usr/bin/env bash\nls\n")).toMatchObject({ tool: "shfmt" });
    expect(await run("werkzeug", "#!/usr/bin/env python3\nx = 1\n")).toMatchObject({ tool: "ruff" });
    expect(await run("LICENSE", "MIT\n")).toMatchObject({ state: "unsupported" });
  });

  it("Einstellungen: Unbekanntes und Beschädigtes fällt auf Automatisch zurück, die Übersicht nennt den Fundort", async () => {
    let saved: string | null = "kaputt";
    const store = { get: () => saved, set: (_: string, value: string | null) => { saved = value; } };
    expect(readFormatterSettings(store)).toEqual({ onSave: true, tools: {} });
    saveFormatterSettings(store, { onSave: false, tools: { python: "black", json: "ruff", klingonisch: "off", css: "off" } });
    expect(readFormatterSettings(store)).toEqual({ onSave: false, tools: { python: "black", css: "off" } });
    await tool("hub-bin/ruff", "# ruff");
    const python = (await formatterView(defaultDiagnosticsIo(), { PATH: join(dir, "hub-bin") }, readFormatterSettings(store))).languages.find((l) => l.id === "python");
    expect(python).toMatchObject({ choice: "black", tools: [{ id: "ruff", path: join(dir, "hub-bin/ruff") }, { id: "black", path: null, install: "uv tool install black" }] });
  });

  it("Datei außerhalb gibt es nicht; andere Dateien haben keinen Formatter", async () => {
    expect(await run("../a.json", "{}")).toBeNull();
    expect(await run("a.txt", "x")).toMatchObject({ state: "unsupported" });
  });
});
