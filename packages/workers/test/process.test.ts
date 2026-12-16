import { afterEach, describe, expect, it } from "vitest";
import { setTimeout as delay } from "node:timers/promises";
import { ProcessRunner } from "../src/process.ts";

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Wird `false`, wenn der Prozess mit der PID nicht binnen `ms` verschwindet (echter Abgang, kein Timer-Beweis). */
async function gone(pid: number, ms = 2000): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end; await delay(25)) {
    if (!alive(pid)) return true;
  }
  return !alive(pid);
}

describe("ProcessRunner (BUG-0396)", () => {
  const started: number[] = [];
  afterEach(() => {
    // Nur eigene Kinder — PIDs beim Start gemerkt.
    for (const pid of started.splice(0)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // schon weg
      }
    }
  });

  async function start(name: string, script: string) {
    const worker = await new ProcessRunner().spawn({ name, cmd: [process.execPath, "-e", script], cwd: process.cwd(), env: {} });
    if (worker.pid === undefined) throw new Error("Kind ohne PID");
    started.push(worker.pid);
    return { worker, pid: worker.pid };
  }

  it("kill() beendet ein Kind, das SIGTERM ignoriert, und wartet auf den Exit", async () => {
    const { worker, pid } = await start(
      "bug-0396",
      'process.on("SIGTERM", () => process.stdout.write("ignored\\n")); process.stdout.write("ready\\n"); setInterval(() => {}, 1000)',
    );
    const out: string[] = [];
    // Bereitschaft ist das echte Signal des Kindes (SIGTERM-Handler installiert), kein geratenes Warten.
    const ready = new Promise<void>((resolve) => {
      worker.onStdout((c) => {
        out.push(c);
        if (out.join("").includes("ready")) resolve();
      });
    });
    await ready;
    await worker.kill();
    // SIGTERM wurde zugestellt und ignoriert — nur die Eskalation kann das Kind beendet haben.
    expect(out.join("")).toContain("ignored");
    expect(await gone(pid)).toBe(true);
  });

  it("kill() mit SIGKILL beendet das Kind sofort", async () => {
    const { worker, pid } = await start("bug-0396-sigkill", "setInterval(() => {}, 1000)");
    await worker.kill("SIGKILL");
    expect(await gone(pid)).toBe(true);
  });

  it("exited() löst auch nach einem Exit mit Signal (exitCode null, signalCode gesetzt)", async () => {
    const { worker } = await start("bug-0396-signal", 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000)');
    const exit = new Promise<number | null>((resolve) => worker.onExit(resolve));
    await worker.kill("SIGKILL");
    await exit;
    // Der Exit ist schon gefeuert (mit Signal): exited() darf nicht auf ein zweites warten.
    expect(await worker.exited()).toEqual({ code: null });
  });
});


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
