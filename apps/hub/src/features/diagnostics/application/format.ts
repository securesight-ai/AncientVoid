import { delimiter, dirname, extname, isAbsolute, join } from "node:path";
import { FILE_EDIT_MAX_BYTES, type FormatRequest, type FormatResult } from "@ancientvoid/contracts";
import { jsonIndent, layoutJson } from "./json-layout.ts";
import type { CodeProbePort, DiagnosticsIo } from "./ports.ts";
import { codepointToUtf16Column, findUp, jsonError, toolEnv, type RunOptions } from "./run.ts";

const TIMEOUT_MS = 15_000;
const PRETTIER_EXT = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts", ".css", ".scss", ".less", ".html", ".vue", ".md", ".mdx", ".yaml", ".yml", ".json", ".jsonc", ".json5", ".graphql"]);
const BIOME_EXT = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts", ".css", ".json", ".jsonc"]);

type SyntaxFault = { line: number; column: number; message: string };
interface Tool {
  name: string;
  bin: string;
  args: string[];
  /** Kommt das Programm aus dem Projekt, startet es erst nach der Freigabe (ADR-0058 §9). */
  fromProject: boolean;
}

/** Nur lesen und zerlegen, nichts importieren oder ausführen; -I hält Projektpfade und Umgebung fern. */
const PY_CHECK = [
  "import ast, json, sys",
  "try:",
  "    ast.parse(sys.stdin.buffer.read())",
  "    print('null')",
  "except SyntaxError as e:",
  "    print(json.dumps({'line': e.lineno or 1, 'column': e.offset or 1, 'message': e.msg}))",
  "except Exception as e:",
  "    print(json.dumps({'line': 1, 'column': 1, 'message': str(e)}))",
].join("\n");

async function pythonError(io: DiagnosticsIo, text: string, env: NodeJS.ProcessEnv): Promise<SyntaxFault | null> {
  let found: SyntaxFault | null;
  try {
    found = JSON.parse((await io.execFile("python3", ["-I", "-c", PY_CHECK], { input: text, timeout: TIMEOUT_MS, env: toolEnv(env) })).stdout) as SyntaxFault | null;
  } catch {
    return null; // Ohne python3 keine Aussage; das Formatieren entscheidet dann selbst.
  }
  if (!found) return null;
  const line = Math.max(1, found.line);
  return { ...found, line, column: codepointToUtf16Column(text.split("\n")[line - 1] ?? "", Math.max(1, found.column)) };
}

/** Programm aus dem Suchpfad des Hubs. Relative Einträge zählen nicht: sie könnten ins Projekt zeigen. */
async function onPath(io: DiagnosticsIo, env: NodeJS.ProcessEnv, name: string): Promise<string | null> {
  for (const dir of (env.PATH ?? "").split(delimiter)) {
    if (isAbsolute(dir) && (await io.exists(join(dir, name)))) return join(dir, name);
  }
  return null;
}

/** ruff oder black, wie das Projekt es festlegt; ohne Festlegung ruff vor black. Erst die Umgebung des Projekts, dann der Hub. */
async function pythonTool(io: DiagnosticsIo, root: string, file: string, env: NodeJS.ProcessEnv): Promise<Tool | null> {
  const dir = dirname(file);
  const pyproject = await findUp(io, dir, root, "pyproject.toml");
  const config = pyproject ? await io.readFileUtf8(pyproject).catch(() => "") : "";
  const ruff = /^\s*\[tool\.ruff\b/m.test(config) || (await findUp(io, dir, root, "ruff.toml")) !== null || (await findUp(io, dir, root, ".ruff.toml")) !== null;
  const names = ruff ? ["ruff"] : /^\s*\[tool\.black\b/m.test(config) ? ["black"] : ["ruff", "black"];
  const argsOf = (name: string) => (name === "ruff" ? ["format", "--stdin-filename", file, "-"] : ["-q", "--stdin-filename", file, "-"]);
  for (const name of names) {
    for (const venv of [".venv", "venv"]) {
      const bin = await findUp(io, dir, root, join(venv, "bin", name));
      if (bin) return { name: `${name} (Projekt)`, bin, args: argsOf(name), fromProject: true };
    }
  }
  for (const name of names) {
    const bin = await onPath(io, env, name);
    if (bin) return { name, bin, args: argsOf(name), fromProject: false };
  }
  return null;
}

/** prettier oder biome, wenn das Projekt sie selbst als Abhängigkeit nennt — nicht, wenn sie nur mitinstalliert wurden. */
async function webTool(io: DiagnosticsIo, root: string, file: string, ext: string): Promise<Tool | null> {
  const known = [
    { name: "biome", pkg: "@biomejs/biome", exts: BIOME_EXT, args: ["format", `--stdin-file-path=${file}`] },
    { name: "prettier", pkg: "prettier", exts: PRETTIER_EXT, args: ["--stdin-filepath", file] },
  ];
  for (const { name, pkg, exts, args } of known) {
    if (!exts.has(ext)) continue;
    const bin = await findUp(io, dirname(file), root, join("node_modules", ".bin", name));
    if (!bin) continue;
    const manifest = await io.readFileUtf8(join(dirname(dirname(dirname(bin))), "package.json")).catch(() => "{}");
    if (jsonError(manifest)) continue;
    const { dependencies, devDependencies } = JSON.parse(manifest) as { dependencies?: object; devDependencies?: object };
    if (pkg in { ...dependencies, ...devDependencies }) return { name: `${name} (Projekt)`, bin, args, fromProject: true };
  }
  return null;
}

class ToolFailure extends Error {
  readonly state: "failed" | "timeout";
  constructor(state: "failed" | "timeout", detail: string) {
    super(detail);
    this.state = state;
  }
}

async function runTool(io: DiagnosticsIo, tool: Tool, cwd: string, env: NodeJS.ProcessEnv, input: string): Promise<string> {
  let stdout: string;
  try {
    stdout = (await io.execFile(tool.bin, tool.args, { cwd, input, timeout: TIMEOUT_MS, maxBuffer: 4 * FILE_EDIT_MAX_BYTES, env: toolEnv(env) })).stdout;
  } catch (err) {
    const failure = err as { killed?: boolean; code?: unknown; stderr?: string; message?: string };
    if (failure.killed && failure.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") throw new ToolFailure("timeout", "");
    throw new ToolFailure("failed", (failure.stderr || failure.message || "").trim().slice(0, 500));
  }
  if (!stdout.trim() && input.trim()) throw new ToolFailure("failed", "Leere Ausgabe");
  return stdout.replace(/\r\n?/g, "\n");
}

/**
 * EPIC-P128 T128.21: prüft und formatiert den Text aus dem Editor. Schreibt nichts. JSON ordnet der Hub selbst an,
 * sonst läuft das Werkzeug des Projekts, und zwar nur nach Freigabe.
 */
export async function formatText(code: CodeProbePort, root: string, path: string, draft: FormatRequest, opts: RunOptions): Promise<FormatResult | null> {
  const { io, env } = opts;
  const file = await code.resolveFile(root, path);
  if (!file) return null;
  const realRoot = await io.realpath(root);
  const ext = extname(file.real).toLowerCase();
  const result = (extra: Partial<FormatResult> & Pick<FormatResult, "state">): FormatResult => ({ tool: null, text: null, baseClean: false, error: null, detail: null, ...extra });

  // JSON mit Kommentaren (tsconfig, .vscode) ist kein Fehler: ohne Aussage über die Syntax, nur mit Projektwerkzeug.
  const commented = ext === ".json" && /\/[/*]/.test(draft.text.replace(/"(?:[^"\\\n]|\\.)*"/g, '""'));
  const strictJson = ext === ".json" && !commented;
  const error = strictJson ? jsonError(draft.text) : ext === ".py" ? await pythonError(io, draft.text, env) : null;
  if (error) return result({ state: "syntax", error });

  const tool = ext === ".py" ? await pythonTool(io, realRoot, file.real, env) : await webTool(io, realRoot, file.real, ext);
  if (!tool && ext === ".py") return result({ state: "no_tool" });
  if (!tool && !strictJson) return result({ state: "unsupported" });
  if (tool?.fromProject && !opts.trusted) return result({ state: "untrusted", tool: tool.name });

  const indent = jsonIndent(draft.base);
  const format = async (text: string): Promise<string> => {
    if (tool) return runTool(io, tool, dirname(file.real), env, text);
    const laidOut = layoutJson(text, indent, FILE_EDIT_MAX_BYTES);
    if (laidOut === null) throw new ToolFailure("failed", "Formatiert wäre die Datei größer als 512 KiB.");
    return laidOut;
  };
  const name = tool?.name ?? "JSON";
  try {
    const text = await format(draft.text);
    const baseClean = strictJson && jsonError(draft.base) ? false : await format(draft.base).then((base) => base === draft.base, () => false);
    return result({ state: "ok", tool: name, text, baseClean });
  } catch (err) {
    if (err instanceof ToolFailure) return result({ state: err.state, tool: name, detail: err.message || null });
    throw err;
  }
}
