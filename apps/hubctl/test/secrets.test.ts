import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formsOf, redactor } from "@ancientvoid/broker/redact";
import { parseSelection, secretsCommand } from "../src/secrets.ts";

const VALUE = "Preiselbeere-7741/Au";
const OTHER = "Moosbeere-0093";
let dir: string;
let file: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "p97-run-"));
  file = join(dir, "secrets.env");
  await writeFile(file, `API_KEY=${VALUE}\nOTHER_TOKEN=${OTHER}\nEMPTY=\nPIN=12\n`, { mode: 0o600 });
});
afterAll(() => rm(dir, { recursive: true, force: true }));

async function run(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out = new PassThrough();
  const err = new PassThrough();
  const texts = ["", ""];
  out.on("data", (c: Buffer) => (texts[0] += c.toString()));
  err.on("data", (c: Buffer) => (texts[1] += c.toString()));
  const code = await secretsCommand([...args], { out, err, env: { PATH: process.env.PATH } });
  return { code, out: texts[0]!, err: texts[1]! };
}
const node = (script: string) => ["--", process.execPath, "-e", script];

describe("hubctl secrets (EPIC-P97 AC-P97-5)", () => {
  it("names entries without values", async () => {
    const listed = await run("list", "--file", file);
    expect(listed).toMatchObject({ code: 0, out: "API_KEY\nOTHER_TOKEN\nPIN\n" });
    expect((await run("path", "--file", file)).out).toBe(`${file}\n`);
  });

  it("gives only the named values to the command and removes them from its output", async () => {
    const script = "const e=process.env; console.log(e.API_KEY.length, e.RENAMED.length, e.OTHER_TOKEN ?? 'fehlt'); console.log(e.API_KEY, Buffer.from(e.API_KEY).toString('base64'), encodeURIComponent(e.API_KEY)); console.error(JSON.stringify({k:e.RENAMED})); process.exit(7)";
    const result = await run("run", "API_KEY,RENAMED=OTHER_TOKEN", "--file", file, ...node(script));
    expect(result.code).toBe(7);
    expect(result.out).toContain(`${VALUE.length} ${OTHER.length} fehlt\n`);
    expect(result.out).toContain("***API_KEY*** ***API_KEY***");
    expect(result.err).toContain('{"k":"***OTHER_TOKEN***"}');
    expect(result.out + result.err).not.toContain(VALUE);
    expect(result.out).not.toContain("Preiselbeere");
    expect(result.err).not.toContain(OTHER);
  });

  it("redacts other stored values too, also when a command reads the file", async () => {
    const result = await run("run", "API_KEY", "--file", file, "--", "cat", file);
    expect(result.out).toContain("OTHER_TOKEN=***OTHER_TOKEN***");
    expect(result.out).not.toContain(OTHER);
  });

  it("starts nothing for an unknown, empty or too short entry and names the file", async () => {
    for (const name of ["NIRGENDS", "EMPTY", "PIN"]) {
      const result = await run("run", name, "--file", file, ...node("console.log('gestartet')"));
      expect(result.code).toBe(2);
      expect(result.err).toContain(file);
      expect(result.out).toBe("");
    }
    expect((await run("run", "API_KEY", "--file", file)).code).toBe(2);
    expect((await run("run", "API_KEY", "--file", join(dir, "fehlt"), ...node("1"))).err).toContain("ENOENT");
    expect(parseSelection("A B")).toBeNull();
  });

  it("catches a value split across chunks and keeps bytes intact", () => {
    const forms = formsOf([["K", "Wacholder-55"], ["L", "Wacholder-55-lang"]]);
    const input = Buffer.concat([Buffer.from([0, 255, 128]), Buffer.from("a Wacholder-55-lang b Wacholder-55 c Wach")]);
    for (let size = 1; size <= 9; size++) {
      const filter = redactor(forms);
      const parts: Buffer[] = [];
      for (let at = 0; at < input.length; at += size) parts.push(filter.push(input.subarray(at, at + size)));
      parts.push(filter.end());
      expect(Buffer.concat(parts)).toEqual(Buffer.concat([Buffer.from([0, 255, 128]), Buffer.from("a ***L*** b ***K*** c Wach")]));
    }
  });

  it("lets a prompt without newline through at once", () => {
    const filter = redactor(formsOf([["K", "Wacholder-55"]]));
    expect(filter.push(Buffer.from("Weiter? ")).toString()).toBe("Weiter? ");
  });

  it("works as a real process; flags behind -- belong to the command", () => {
    const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
    const result = spawnSync(process.execPath, [cli, "secrets", "run", "API_KEY", "--file", file, "--", "sh", "-c", 'echo "$API_KEY $1"', "sh", "--lang=xx"], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("***API_KEY*** --lang=xx\n");
  });
});
