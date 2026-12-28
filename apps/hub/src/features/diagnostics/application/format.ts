import { dirname, extname } from "node:path";
import { FILE_EDIT_MAX_BYTES, type FormatRequest, type FormatResult, type FormatterSettings } from "@ancientvoid/contracts";
import { formatLanguage, pickTool, type Tool } from "./formatters.ts";
import { jsonIndent, layoutJson } from "./json-layout.ts";
import type { CodeProbePort, DiagnosticsIo } from "./ports.ts";
import { codepointToUtf16Column, jsonError, toolEnv, type RunOptions } from "./run.ts";

const TIMEOUT_MS = 15_000;

type SyntaxFault = { line: number; column: number; message: string };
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
 * sonst läuft das gewählte Werkzeug; was Code des Projekts ausführt, nur nach Freigabe.
 */
export async function formatText(code: CodeProbePort, root: string, path: string, draft: FormatRequest, opts: RunOptions & { settings: FormatterSettings }): Promise<FormatResult | null> {
  const { io, env } = opts;
  const file = await code.resolveFile(root, path);
  if (!file) return null;
  const realRoot = await io.realpath(root);
  const result = (extra: Partial<FormatResult> & Pick<FormatResult, "state">): FormatResult => ({ tool: null, text: null, applyOnSave: false, error: null, detail: null, ...extra });
  const language = formatLanguage(file.real, draft.text);
  if (!language) return result({ state: "unsupported" });

  // JSON mit Kommentaren (tsconfig, .vscode) ist kein Fehler: ohne Aussage über die Syntax, nur mit einem Werkzeug.
  const strictJson = [".json", ".webmanifest"].includes(extname(file.real).toLowerCase()) && !/\/[/*]/.test(draft.text.replace(/"(?:[^"\\\n]|\\.)*"/g, '""'));
  const error = strictJson ? jsonError(draft.text) : language.id === "python" ? await pythonError(io, draft.text, env) : null;
  if (error) return result({ state: "syntax", error });

  const choice = opts.settings.tools[language.id];
  if (choice === "off") return result({ state: "off" });
  const { tool, wanted } = await pickTool(io, realRoot, file.real, language, { choice, strictJson, env });
  if (!tool) return result({ state: wanted.length > 0 ? "no_tool" : "unsupported", tool: wanted.join(", ") || null });
  if (tool !== "builtin" && tool.needsTrust && !opts.trusted) return result({ state: "untrusted", tool: tool.name });

  const indent = jsonIndent(draft.base);
  const format = async (text: string): Promise<string> => {
    if (tool !== "builtin") return runTool(io, tool, dirname(file.real), env, text);
    const laidOut = layoutJson(text, indent, FILE_EDIT_MAX_BYTES);
    if (laidOut === null) throw new ToolFailure("failed", "Formatiert wäre die Datei größer als 512 KiB.");
    return laidOut;
  };
  const name = tool === "builtin" ? "JSON" : tool.name;
  try {
    const text = await format(draft.text);
    const applyOnSave = opts.settings.onSave && !(strictJson && jsonError(draft.base)) && (await format(draft.base).then((base) => base === draft.base, () => false));
    return result({ state: "ok", tool: name, text, applyOnSave });
  } catch (err) {
    if (err instanceof ToolFailure) return result({ state: err.state, tool: name, detail: err.message || null });
    throw err;
  }
}
