import { readFileSync } from "node:fs";

export interface AiderUsage {
  input: number;
  output: number;
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

/** `--analytics-log` writes one JSON object per line; `message_send` carries prompt/completion tokens (no cache). */
export function parseAnalyticsLog(text: string): AiderUsage | null {
  let input = 0;
  let output = 0;
  let seen = false;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== "object") continue;
    const row = parsed as { event?: unknown; properties?: unknown };
    if (row.event !== "message_send" || !row.properties || typeof row.properties !== "object") continue;
    const props = row.properties as Record<string, unknown>;
    const prompt = count(props.prompt_tokens);
    const completion = count(props.completion_tokens);
    if (prompt === undefined || completion === undefined) continue;
    input += prompt;
    output += completion;
    seen = true;
  }
  return seen ? { input, output } : null;
}

export function readAnalyticsLog(path: string): AiderUsage | null {
  try {
    return parseAnalyticsLog(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}
