import type { PromptsIo } from "./ports.ts";
/**
 * T1.5-8 CLI one-shots hinter PromptsIo (EPIC-P112 T112.31).
 * Design/Messwerte: siehe enhance.ts-Kopfkommentar (Historie in Git).
 */
import {
  enhanceFailure,
  MAX_BUFFER,
  OPENCODE_TIMEOUT_MS,
  opencodeArgs,
  parseClaudeEnhanceOutput,
  parseCodexEnhanceOutput,
  parseDshEnhanceOutput,
  parseOpencodeEnhanceOutput,
  TIMEOUT_MS,
  type EnhanceFlavor,
  type OneShotOutput,
  type Registration,
  cleanLocalAnswer,
} from "./enhance-parse.ts";

async function claudeOneShot(io: PromptsIo, prompt: string, cwd: string): Promise<OneShotOutput> {
  const { stdout } = await io.execFile(
    "claude",
    ["-p", prompt, "--output-format", "json", "--tools", "", "--dangerously-skip-permissions"],
    { timeoutMs: TIMEOUT_MS, maxBuffer: MAX_BUFFER, cwd },
  );
  return parseClaudeEnhanceOutput(stdout);
}

async function codexOneShot(io: PromptsIo, prompt: string, cwd: string): Promise<OneShotOutput> {
  // 2026-10-24: offene stdin-Pipe hing; ignore ist die stabile Form.
  const { stdout } = await io.execFile(
    "codex",
    ["exec", prompt, "--json", "--skip-git-repo-check", "--sandbox", "read-only"],
    { timeoutMs: TIMEOUT_MS, maxBuffer: MAX_BUFFER, cwd, stdin: "ignore" },
  );
  return parseCodexEnhanceOutput(stdout);
}

async function opencodeOneShot(io: PromptsIo, prompt: string, cwd: string): Promise<OneShotOutput> {
  let stdout: string;
  try {
    ({ stdout } = await io.execFile("opencode", opencodeArgs(prompt), {
      timeoutMs: OPENCODE_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      cwd,
      stdin: "",
    }));
  } catch (err) {
    throw enhanceFailure("OpenCode", err);
  }
  const parsed = parseOpencodeEnhanceOutput(stdout);
  if (!parsed.enhanced) throw new Error("OpenCode hat keinen umgeschriebenen Prompt geliefert.");
  return parsed;
}

async function dshOneShot(io: PromptsIo, env: NodeJS.ProcessEnv, prompt: string, cwd: string): Promise<OneShotOutput> {
  let stdout: string;
  try {
    ({ stdout } = await io.execFile("dsh", ["--profile", "headless", "-"], {
      timeoutMs: OPENCODE_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      cwd,
      env: { ...env, DSH_PERMISSION_MODE: "read-only" },
      stdin: prompt,
    }));
  } catch (err) {
    throw enhanceFailure("DeepSeek Harness", err);
  }
  const parsed = parseDshEnhanceOutput(stdout);
  if (!parsed.enhanced) throw new Error("DeepSeek Harness hat keinen umgeschriebenen Prompt geliefert.");
  return parsed;
}

async function piOneShot(
  io: PromptsIo,
  env: NodeJS.ProcessEnv,
  prompt: string,
  cwd: string,
  config: Registration["config"],
  model?: string,
): Promise<OneShotOutput> {
  const childEnv = { ...env };
  for (const [name, value] of Object.entries(config?.env ?? {})) {
    if (typeof value === "string") childEnv[name] = value;
  }
  for (const [name, file] of Object.entries(config?.envFiles ?? {})) {
    if (typeof file === "string") childEnv[name] = (await io.readHomeFileUtf8(file)).trim();
  }
  const command = typeof config?.command === "string" ? config.command : "pi";
  const selectedModel = model ?? (typeof config?.model === "string" ? config.model : undefined);
  const args = ["-p", "--no-tools", "--no-extensions", "--no-mcp", "--no-skills", "--no-context-files", "--no-session"];
  if (selectedModel) args.push("--model", selectedModel);
  const { stdout } = await io.execFile(command, [...args, "--", prompt], {
    cwd,
    env: childEnv,
    timeoutMs: OPENCODE_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    stdin: "",
  });
  return { enhanced: cleanLocalAnswer(stdout) };
}

export type OneShotRunner = (
  flavor: EnhanceFlavor,
  prompt: string,
  cwd: string,
  registration?: Registration,
  model?: string,
) => Promise<OneShotOutput>;

/** Der Standard-Runner: startet die CLIs über das I/O und die Umgebung dieser Instanz. */
export const createCliOneShot = (io: PromptsIo, env: NodeJS.ProcessEnv): OneShotRunner => (flavor, prompt, cwd, registration, model) => {
  if (flavor === "claude") return claudeOneShot(io, prompt, cwd);
  if (flavor === "codex") return codexOneShot(io, prompt, cwd);
  if (flavor === "dsh") return dshOneShot(io, env, prompt, cwd);
  if (flavor === "pi") return piOneShot(io, env, prompt, cwd, registration?.config, model);
  return opencodeOneShot(io, prompt, cwd);
};
