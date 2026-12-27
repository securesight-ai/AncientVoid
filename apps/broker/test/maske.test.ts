import { describe, expect, it } from "vitest";
import { isTransfer, MARK, mask, maskHook, maskStream } from "../src/maske.ts";

// Assembled here, so that no secret scanner trips over this file.
const value = ["Zz9q", "Lm2x", "Pp7r", "Tt4w"].join("");

const through = async (chunks: (string | Buffer)[]): Promise<Buffer> => {
  const stream = maskStream();
  const out: Buffer[] = [];
  stream.on("data", (chunk: Buffer) => out.push(chunk));
  const ended = new Promise((resolve) => stream.on("end", resolve));
  for (const chunk of chunks) stream.write(chunk);
  stream.end();
  await ended;
  return Buffer.concat(out);
};

describe("mask", () => {
  it("masks unit lines, env files, JSON and bearer headers", () => {
    for (const line of [`Environment=DEEPSEEK_API_KEY=${value}`, `GITHUB_TOKEN="${value}"`, `  POSTGRES_PASSWORD: ${value}`, `{"apiKey": "${value}"}`, `Authorization: Bearer ${value}`]) {
      expect(mask(line)).toContain(MARK);
      expect(mask(line)).not.toContain(value);
    }
  });

  it("leaves source code, references and short values alone", () => {
    for (const line of ["const token = readToken();", "ACTIVITY_TOKEN_ENV = activityToken(id)", "API_KEY=$DEEPSEEK_API_KEY", "TOKEN_FILE=/run/token", "PASSWORD=short", "export const SECRET_MIN = 4;"]) expect(mask(line)).toBe(line);
  });

  it("masks a value split across chunks and keeps other bytes", async () => {
    const out = await through([`ä ok\nAPI_KEY=${value.slice(0, 5)}`, `${value.slice(5)}\nende`]);
    expect(out.toString()).toBe(`ä ok\nAPI_KEY=${MARK}\nende`);
  });

  it("hides a private key block that arrives line by line", async () => {
    const [begin, end] = ["BEGIN", "END"].map((word) => `-----${word} OPENSSH PRIVATE KEY-----`);
    const out = (await through([`${begin}\n`, `${value}\n`, `${end}\n`])).toString();
    expect(out).not.toContain(value);
    expect(out).toContain(end);
  });

  it("passes binary data and git or rsync transfers byte for byte", async () => {
    const binary = Buffer.from(`\0API_KEY=${value}\n`);
    expect(await through([binary])).toEqual(binary);
    expect(isTransfer(["host", "git-upload-pack 'repo'"])).toBe(true);
    expect(isTransfer(["host", "rsync", "--server", "."])).toBe(true);
    expect(isTransfer(["host", "cat", "env"])).toBe(false);
  });
});

describe("maskHook", () => {
  const after = JSON.stringify({ hook_event_name: "PostToolUse", tool_response: { stdout: `TOKEN=${value}`, interrupted: false } });

  it("replaces the tool output in the same shape", () => {
    expect(maskHook(after, {})).toEqual({ hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: { stdout: `TOKEN=${MARK}`, interrupted: false } } });
  });

  it("stays silent for a local model", () => {
    expect(maskHook(after, { AV_GEHEIMNISSE: "sichtbar" })).toBeNull();
  });

  it("refuses to write the mask back into a file", () => {
    const write = JSON.stringify({ hook_event_name: "PreToolUse", tool_input: { content: `TOKEN=${MARK}` } });
    expect(maskHook(write, {})).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
  });
});
