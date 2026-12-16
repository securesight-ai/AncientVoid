import { describe, expect, it } from "vitest";
import { ProcessRunner } from "../src/process.ts";

describe("ProcessRunner (BUG-0395)", () => {
  it("UTF-8 über die 64-KiB-Chunk-Grenze bleibt heil (stdout und stderr)", async () => {
    // 65 540 Bytes, `ä` (c3 a4) beginnt bei Byte 65 535: die Grenze (65 536) fällt hinter c3.
    const text = `${"a".repeat(65529)}ä${"b"}`;
    const line = `{"t":"${text}"}`;
    expect(Buffer.byteLength(line)).toBe(65540);
    expect(Buffer.byteLength(line.slice(0, line.indexOf("ä")))).toBe(65535);
    const worker = await new ProcessRunner().spawn({
      name: "bug-0395",
      cmd: [process.execPath, "-e", "process.stdout.write(process.argv[1]+'\\n'); process.stderr.write(process.argv[1]+'\\n')", line],
      cwd: process.cwd(),
      env: {},
    });
    const collect = () => {
      const chunks: string[] = [];
      return { chunks, cb: (c: string) => chunks.push(c) };
    };
    const out = collect();
    const err = collect();
    worker.onStdout(out.cb);
    worker.onStderr(err.cb);
    await worker.exited();
    for (const { chunks } of [out, err]) {
      expect(chunks.every((c) => c.length > 0)).toBe(true);
      const parsed = JSON.parse(chunks.join("")) as { t: string };
      expect(parsed.t).toBe(text);
    }
  });
});

describe("ProcessRunner (BUG-0119)", () => {
  it("ein gebrochenes stdin (EPIPE) wird als stderr gemeldet statt den Hub zu beenden", async () => {
    // Das Kind schließt seine Eingabe und lebt weiter — wie ein Agent, der stdin nicht mehr liest.
    const worker = await new ProcessRunner().spawn({ name: "bug-0119", cmd: ["sh", "-c", "exec 0<&-; sleep 1"], cwd: process.cwd(), env: {} });
    const stderr: string[] = [];
    worker.onStderr((chunk) => stderr.push(chunk));
    await new Promise((resolve) => setTimeout(resolve, 200));
    worker.write("x".repeat(1 << 20));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(stderr.join("")).toMatch(/^stdin: .*EPIPE/m);
    await worker.kill();
  });

  it("Schreiben an ein beendetes Kind geht nicht still verloren", async () => {
    const worker = await new ProcessRunner().spawn({ name: "bug-0119-exit", cmd: [process.execPath, "-e", ""], cwd: process.cwd(), env: {} });
    const stderr: string[] = [];
    worker.onStderr((chunk) => stderr.push(chunk));
    await worker.exited();
    worker.write("hallo");
    expect(stderr.join("")).toMatch(/^stdin: /m);
  });
});
