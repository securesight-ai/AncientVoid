/**
 * T1.5-8 CLI one-shots hinter PromptsIo (EPIC-P112 T112.31).
 * Design/Messwerte: siehe enhance.ts-Kopfkommentar (Historie in Git).
 */
import { promptsIo } from "./io-defaults.ts";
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

async function claudeOneShot(prompt: string, cwd: string): Promise<OneShotOutput> {
  const { stdout } = await promptsIo().execFile(
    "claude",
    ["-p", prompt, "--output-format", "json", "--tools", "", "--dangerously-skip-permissions"],
    { timeoutMs: TIMEOUT_MS, maxBuffer: MAX_BUFFER, cwd },
  );
  return parseClaudeEnhanceOutput(stdout);
}

async function codexOneShot(prompt: string, cwd: string): Promise<OneShotOutput> {
  // 2026-10-24: offene stdin-Pipe hing; ignore ist die stabile Form.
  const { stdout } = await promptsIo().execFile(
    "codex",
    ["exec", prompt, "--json", "--skip-git-repo-check", "--sandbox", "read-only"],
    { timeoutMs: TIMEOUT_MS, maxBuffer: MAX_BUFFER, cwd, stdin: "ignore" },
  );
  return parseCodexEnhanceOutput(stdout);
}

async function opencodeOneShot(prompt: string, cwd: string): Promise<OneShotOutput> {
  let stdout: string;
  try {
    ({ stdout } = await promptsIo().execFile("opencode", opencodeArgs(prompt), {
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

async function dshOneShot(prompt: string, cwd: string): Promise<OneShotOutput> {
  let stdout: string;
  try {
    ({ stdout } = await promptsIo().execFile("dsh", ["--profile", "headless", "-"], {
      timeoutMs: OPENCODE_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      cwd,
      env: { ...process.env, DSH_PERMISSION_MODE: "read-only" },
      stdin: prompt,
    }));
  } catch (err) {
    throw enhanceFailure("DeepSeek Harness", err);
  }
  const parsed = parseDshEnhanceOutput(stdout);
  if (!parsed.enhanced) throw new Error("DeepSeek Harness hat keinen umgeschriebenen Prompt geliefert.");
  return parsed;
}

async function piOneShot(prompt: string, cwd: string, config: Registration["config"], model?: string): Promise<OneShotOutput> {
  const env = { ...process.env };
  for (const [name, value] of Object.entries(config?.env ?? {})) {
    if (typeof value === "string") env[name] = value;
  }
  for (const [name, file] of Object.entries(config?.envFiles ?? {})) {
    if (typeof file === "string") env[name] = (await promptsIo().readHomeFileUtf8(file)).trim();
  }
  const command = typeof config?.command === "string" ? config.command : "pi";
  const selectedModel = model ?? (typeof config?.model === "string" ? config.model : undefined);
  const args = ["-p", "--no-tools", "--no-extensions", "--no-mcp", "--no-skills", "--no-context-files", "--no-session"];
  if (selectedModel) args.push("--model", selectedModel);
  const { stdout } = await promptsIo().execFile(command, [...args, "--", prompt], {
    cwd,
    env,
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

export const runCliOneShot: OneShotRunner = (flavor, prompt, cwd, registration, model) => {
  if (flavor === "claude") return claudeOneShot(prompt, cwd);
  if (flavor === "codex") return codexOneShot(prompt, cwd);
  if (flavor === "dsh") return dshOneShot(prompt, cwd);
  if (flavor === "pi") return piOneShot(prompt, cwd, registration?.config, model);
  return opencodeOneShot(prompt, cwd);
};
