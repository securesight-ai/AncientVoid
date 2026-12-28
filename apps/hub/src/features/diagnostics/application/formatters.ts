import { delimiter, dirname, extname, isAbsolute, join } from "node:path";
import type { FormatterSettings, FormatterView } from "@ancientvoid/contracts";
import type { DiagnosticsIo } from "./ports.ts";
import { findUp, jsonError } from "./run.ts";

interface ToolSpec {
  /** Paket im `package.json` des Projekts bzw. Programm in dessen virtueller Umgebung; fehlt: nur auf dem Hub. */
  npm?: string;
  venv?: true;
  /** Nur diese Endungen der Sprache; fehlt: alle. */
  only?: readonly string[];
  /** So kommt das Programm auf den Hub. AncientVoid installiert nichts selbst. */
  install: string | null;
  args(file: string): string[];
}

/** Jedes Programm liest die Standardeingabe und schreibt nach stdout. Alle am 28.12.2026 mit den echten Programmen geprüft. */
const TOOLS: Record<string, ToolSpec> = {
  /** JSON ordnet der Hub selbst an. */
  builtin: { only: [".json", ".webmanifest"], install: null, args: () => [] },
  biome: { npm: "@biomejs/biome", only: [".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts", ".css", ".json", ".jsonc"], install: "npm install -g @biomejs/biome", args: (file) => ["format", `--stdin-file-path=${file}`] },
  prettier: { npm: "prettier", install: "npm install -g prettier", args: (file) => ["--stdin-filepath", file] },
  ruff: { venv: true, install: "uv tool install ruff", args: (file) => ["format", "--stdin-filename", file, "-"] },
  black: { venv: true, install: "uv tool install black", args: (file) => ["-q", "--stdin-filename", file, "-"] },
  shfmt: { install: "go install mvdan.cc/sh/v3/cmd/shfmt@latest", args: (file) => ["-filename", file, "-"] },
  "clang-format": { venv: true, install: "uv tool install clang-format", args: (file) => [`--assume-filename=${file}`] },
  gofmt: { install: "https://go.dev/dl", args: () => [] },
  rustfmt: { install: "rustup component add rustfmt", args: () => ["--edition", "2021"] },
  gdformat: { venv: true, install: "uv tool install gdtoolkit", args: () => ["-"] },
  taplo: { npm: "@taplo/cli", install: "npm install -g @taplo/cli", args: (file) => ["fmt", "--stdin-filepath", file, "-"] },
  "sql-formatter": { npm: "sql-formatter", install: "npm install -g sql-formatter", args: () => [] },
};

/** Reihenfolge der Werkzeuge = Vorrang bei „Automatisch“. */
const LANGUAGES: readonly { id: string; label: string; extensions: readonly string[]; tools: readonly string[] }[] = [
  { id: "javascript", label: "JavaScript, TypeScript", extensions: [".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts"], tools: ["biome", "prettier"] },
  { id: "python", label: "Python", extensions: [".py", ".pyi"], tools: ["ruff", "black"] },
  { id: "json", label: "JSON", extensions: [".json", ".jsonc", ".json5", ".webmanifest"], tools: ["builtin", "biome", "prettier"] },
  { id: "yaml", label: "YAML", extensions: [".yaml", ".yml"], tools: ["prettier"] },
  { id: "toml", label: "TOML", extensions: [".toml"], tools: ["taplo"] },
  { id: "markdown", label: "Markdown", extensions: [".md", ".mdx"], tools: ["prettier"] },
  { id: "css", label: "CSS", extensions: [".css", ".scss", ".less"], tools: ["biome", "prettier"] },
  { id: "html", label: "HTML, Vue", extensions: [".html", ".htm", ".vue"], tools: ["prettier"] },
  { id: "shell", label: "Shell", extensions: [".sh", ".bash"], tools: ["shfmt"] },
  { id: "sql", label: "SQL", extensions: [".sql"], tools: ["sql-formatter"] },
  { id: "c", label: "C, C++", extensions: [".c", ".h", ".cc", ".cpp", ".cxx", ".hpp"], tools: ["clang-format"] },
  { id: "java", label: "Java", extensions: [".java"], tools: ["clang-format"] },
  { id: "go", label: "Go", extensions: [".go"], tools: ["gofmt"] },
  { id: "rust", label: "Rust", extensions: [".rs"], tools: ["rustfmt"] },
  { id: "gdscript", label: "GDScript", extensions: [".gd"], tools: ["gdformat"] },
];
type Language = (typeof LANGUAGES)[number];

export interface Tool {
  name: string;
  bin: string;
  args: string[];
  /** Führt Programm oder Konfiguration des Projekts aus und startet deshalb erst nach der Freigabe (ADR-0058 §9). */
  needsTrust: boolean;
}

/** Sprache nach Endung; Skripte ohne Endung (Git-Hooks) nennen sie in der ersten Zeile. */
export function formatLanguage(path: string, text: string): Language | null {
  const ext = extname(path).toLowerCase();
  const shebang = ext === "" ? /^#!.*\b(?:(python)[\d.]*|(?:ba|da|k)?sh)\b/.exec(text) : null;
  const id = shebang ? (shebang[1] ?? "shell") : null;
  return LANGUAGES.find((l) => (id ? l.id === id : l.extensions.includes(ext))) ?? null;
}

/** Programm aus dem Suchpfad des Hubs. Relative Einträge zählen nicht: sie könnten ins Projekt zeigen. */
async function onPath(io: DiagnosticsIo, env: NodeJS.ProcessEnv, name: string): Promise<string | null> {
  for (const dir of (env.PATH ?? "").split(delimiter)) {
    if (isAbsolute(dir) && (await io.exists(join(dir, name)))) return join(dir, name);
  }
  return null;
}

async function manifest(io: DiagnosticsIo, dir: string): Promise<Record<string, unknown>> {
  const text = await io.readFileUtf8(join(dir, "package.json")).catch(() => "{}");
  return jsonError(text) ? {} : (JSON.parse(text) as Record<string, unknown>);
}

/** Kopie im Projekt. Node-Pakete zählen nur, wenn das Projekt sie selbst nennt, nicht als bloßer Beifang. */
async function inProject(io: DiagnosticsIo, root: string, dir: string, name: string): Promise<string | null> {
  const spec = TOOLS[name]!;
  if (spec.npm) {
    const bin = await findUp(io, dir, root, join("node_modules", ".bin", name));
    if (!bin) return null;
    const { dependencies, devDependencies } = await manifest(io, dirname(dirname(dirname(bin))));
    return spec.npm in { ...(dependencies as object), ...(devDependencies as object) } ? bin : null;
  }
  if (!spec.venv) return null;
  return (await findUp(io, dir, root, join(".venv", "bin", name))) ?? (await findUp(io, dir, root, join("venv", "bin", name)));
}

const PRETTIER_CONFIGS = [".prettierrc", ...["json", "json5", "yaml", "yml", "toml", "js", "cjs", "mjs", "ts", "cts", "mts"].map((e) => `.prettierrc.${e}`), ...["js", "cjs", "mjs", "ts", "cts", "mts"].map((e) => `prettier.config.${e}`)];

async function hasPrettierConfig(io: DiagnosticsIo, root: string, from: string): Promise<boolean> {
  for (let dir = from; ; dir = dirname(dir)) {
    for (const name of PRETTIER_CONFIGS) if (await io.exists(join(dir, name))) return true;
    if ("prettier" in (await manifest(io, dir))) return true;
    if (dir === root || dirname(dir) === dir) return false;
  }
}

async function onHub(io: DiagnosticsIo, root: string, file: string, name: string, env: NodeJS.ProcessEnv): Promise<Tool | null> {
  const bin = await onPath(io, env, name);
  if (!bin) return null;
  const args = TOOLS[name]!.args(file);
  if (name !== "prettier") return { name, bin, args, needsTrust: false };
  // Eine prettier-Konfiguration darf Plugins laden, also Code des Projekts. Ohne sie gilt nur .editorconfig.
  if (await hasPrettierConfig(io, root, dirname(file))) return { name, bin, args, needsTrust: true };
  return { name, bin, args: ["--config", io.emptyConfig, ...args], needsTrust: false };
}

/** ruff oder black, wie das Projekt es festlegt. */
async function pythonNames(io: DiagnosticsIo, root: string, dir: string, names: readonly string[]): Promise<readonly string[]> {
  const pyproject = await findUp(io, dir, root, "pyproject.toml");
  const config = pyproject ? await io.readFileUtf8(pyproject).catch(() => "") : "";
  if (/^\s*\[tool\.ruff\b/m.test(config) || (await findUp(io, dir, root, "ruff.toml")) || (await findUp(io, dir, root, ".ruff.toml"))) return ["ruff"];
  return /^\s*\[tool\.black\b/m.test(config) ? ["black"] : names;
}

/**
 * Wählt das Werkzeug: erst das des Projekts, dann (nur strenges JSON) das eingebaute, dann das auf dem Hub.
 * `wanted` nennt, was gesucht wurde, damit die Meldung bei „nicht gefunden“ konkret ist.
 */
export async function pickTool(io: DiagnosticsIo, root: string, file: string, language: Language, opts: { choice: string | undefined; strictJson: boolean; env: NodeJS.ProcessEnv }): Promise<{ tool: Tool | "builtin" | null; wanted: readonly string[] }> {
  const dir = dirname(file);
  const ext = extname(file).toLowerCase();
  let names = language.tools.filter((name) => (opts.choice === undefined || name === opts.choice) && (TOOLS[name]!.only?.includes(ext) ?? true));
  if (language.id === "python" && opts.choice === undefined) names = [...(await pythonNames(io, root, dir, names))];
  const wanted = names.filter((name) => name !== "builtin");
  for (const name of wanted) {
    const bin = await inProject(io, root, dir, name);
    if (bin) return { tool: { name: `${name} (Projekt)`, bin, args: TOOLS[name]!.args(file), needsTrust: true }, wanted };
  }
  if (names.includes("builtin") && opts.strictJson) return { tool: "builtin", wanted };
  for (const name of wanted) {
    const tool = await onHub(io, root, file, name, opts.env);
    if (tool) return { tool, wanted };
  }
  return { tool: null, wanted };
}

const KEY = "formatters";
export interface SettingsPort {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

/** Unbekannte Sprachen und Werkzeuge fallen weg, dort gilt wieder „Automatisch“. */
function knownChoices(tools: Record<string, string>): Record<string, string> {
  return Object.fromEntries(LANGUAGES.flatMap(({ id, tools: known }) => (tools[id] === "off" || known.includes(tools[id] ?? "") ? [[id, tools[id]!]] : [])));
}

export function readFormatterSettings(settings: SettingsPort): FormatterSettings {
  const raw = settings.get(KEY) ?? "{}";
  const saved = jsonError(raw) ? {} : (JSON.parse(raw) as Partial<FormatterSettings>);
  return { onSave: saved.onSave !== false, tools: knownChoices(saved.tools ?? {}) };
}

export function saveFormatterSettings(settings: SettingsPort, next: FormatterSettings): void {
  settings.set(KEY, JSON.stringify({ onSave: next.onSave, tools: knownChoices(next.tools) }));
}

export async function formatterView(io: DiagnosticsIo, env: NodeJS.ProcessEnv, settings: FormatterSettings): Promise<FormatterView> {
  const found = new Map<string, string | null>();
  for (const name of Object.keys(TOOLS)) found.set(name, name === "builtin" ? null : await onPath(io, env, name));
  return {
    onSave: settings.onSave,
    languages: LANGUAGES.map(({ id, label, extensions, tools }) => ({
      id, label, extensions: [...extensions], choice: settings.tools[id] ?? "auto",
      tools: tools.map((name) => ({ id: name, path: found.get(name) ?? null, install: TOOLS[name]!.install })),
    })),
  };
}
