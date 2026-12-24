import { describe, it, expect } from "vitest";
import { chmod, mkdir, mkdtemp, readFile, symlink, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getSessionDiff } from "../../../src/features/sessions/infrastructure/session-diff.ts";
import { realGitDiff } from "../../../src/features/sessions/infrastructure/git-diff.ts";

const execFileAsync = promisify(execFile);

async function initRepo(): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-gitdiff-"));
  await execFileAsync("git", ["init", "-q", dir]);
  await execFileAsync("git", ["-C", dir, "config", "user.email", "test@example.com"]);
  await execFileAsync("git", ["-C", dir, "config", "user.name", "Test"]);
  await writeFile(join(dir, "a.txt"), "line1\nline2\n");
  await execFileAsync("git", ["-C", dir, "add", "a.txt"]);
  await execFileAsync("git", ["-C", dir, "commit", "-q", "-m", "init"]);
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}

/** Git-Shim am PATH: zählt jeden Aufruf in `GIT_COUNT_FILE` und reicht an das echte Git weiter. */
async function withCountingGit<T>(fn: (gitCalls: () => Promise<string[]>) => Promise<T>): Promise<T> {
  const bin = await mkdtemp(join(tmpdir(), "ancientvoid-diff-shim-"));
  const countFile = join(bin, "calls.log");
  await writeFile(countFile, "");
  const realGit = (await execFileAsync("which", ["git"])).stdout.trim();
  await writeFile(
    join(bin, "git"),
    `#!/bin/sh\necho "$*" >> "$GIT_COUNT_FILE"\nexec '${realGit}' "$@"\n`,
  );
  await chmod(join(bin, "git"), 0o755);
  const previous = { PATH: process.env.PATH, GIT_COUNT_FILE: process.env.GIT_COUNT_FILE };
  process.env.PATH = `${bin}:${previous.PATH}`;
  process.env.GIT_COUNT_FILE = countFile;
  try {
    return await fn(async () => (await readFile(countFile, "utf8")).split("\n").filter(Boolean));
  } finally {
    process.env.PATH = previous.PATH;
    if (previous.GIT_COUNT_FILE === undefined) delete process.env.GIT_COUNT_FILE;
    else process.env.GIT_COUNT_FILE = previous.GIT_COUNT_FILE;
    await rm(bin, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

describe("getSessionDiff — Commits werden einmal gelesen", () => {
  it("der zweite Abruf fragt git nicht noch einmal nach jedem Commit, ein neuer Commit erscheint", async () => {
    const { dir, cleanup } = await initRepo();
    const commit = async (n: number) => {
      await writeFile(join(dir, "a.txt"), `stand ${n}\n`);
      await execFileAsync("git", ["-C", dir, "commit", "-qam", `c${n}`]);
    };
    try {
      const base = (await execFileAsync("git", ["-C", dir, "rev-parse", "HEAD"])).stdout.trim();
      for (let n = 0; n < 12; n++) await commit(n);
      const first = await getSessionDiff(dir, base);
      expect(first.commits!.map((c) => c.subject)).toEqual(Array.from({ length: 12 }, (_, n) => `c${n}`));
      expect(first.commits!.every((c) => c.files[0]?.path === "a.txt")).toBe(true);
      await withCountingGit(async (gitCalls) => {
        expect(await getSessionDiff(dir, base)).toEqual(first);
        expect((await gitCalls()).length).toBeLessThanOrEqual(6);
      });
      await commit(12);
      expect((await getSessionDiff(dir, base)).commits).toHaveLength(13);
    } finally {
      await cleanup();
    }
  });
});

describe("realGitDiff — Git-Prozesse je Abruf (BUG-0399)", () => {
  it("200 untracked Dateien: höchstens fünf Git-Prozesse, egal wie viele Dateien es sind", async () => {
    const { dir, cleanup } = await initRepo();
    try {
      for (let i = 0; i < 200; i++) await writeFile(join(dir, `neu-${i}.txt`), `eins ${i}\nzwei\n`);
      await withCountingGit(async (gitCalls) => {
        const result = await realGitDiff(dir, "HEAD");
        expect(result.numstat.trim().split("\n")).toHaveLength(200);
        expect((await gitCalls()).length).toBeLessThanOrEqual(5);
      });
      // Die Grenze hängt nicht an der Zahl der Dateien: mit einer Datei dieselbe Zahl.
      await withCountingGit(async (gitCalls) => {
        await realGitDiff(dir, "HEAD", "neu-7.txt");
        expect((await gitCalls()).length).toBeLessThanOrEqual(5);
      });
    } finally {
      await cleanup();
    }
  });

  it("liefert denselben numstat und Patch wie das frühere Je-Datei-Verfahren (Text, binär, leer, CRLF, 0 Zeilen, ausführbar, Symlink)", async () => {
    const { dir, cleanup } = await initRepo();
    try {
      const files: Record<string, string | Buffer> = {
        "text.txt": "alpha\nbeta\ngamma\n",
        "bin.dat": Buffer.from([0x61, 0x00, 0x62, 0x0a]),
        "leer.txt": "",
        "crlf.txt": "eins\r\nzwei\r\n",
        "ohne-newline.txt": "ende",
        "umlaut-ä.txt": "Umlaut ä\n",
        "a-neu.txt": "eins\n",
      };
      await mkdir(join(dir, "sub"));
      files["sub/x.txt"] = "x\n";
      for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), content);
      await writeFile(join(dir, "ausfuehrbar.sh"), "#!/bin/sh\necho hi\n");
      await chmod(join(dir, "ausfuehrbar.sh"), 0o755);
      await symlink("text.txt", join(dir, "link.txt"));
      await writeFile(join(dir, ".gitignore"), "ignored.log\n");
      await writeFile(join(dir, "ignored.log"), "noise\n");

      const expected = await withCountingGit(async (gitCalls) => {
        // `git diff --no-index` beendet mit 1, wenn sich die Dateien unterscheiden — sein Erfolgsfall.
        const noIndex = async (args: string[]) =>
          execFileAsync("git", ["-C", dir, "diff", "--no-index", ...args]).then(
            ({ stdout }) => stdout,
            (err: { stdout?: string }) => err.stdout ?? "",
          );
        const { stdout: listed } = await execFileAsync("git", ["-C", dir, "ls-files", "--others", "--exclude-standard", "-z"]);
        const names = listed.split("\0").filter(Boolean);
        let numstat = "";
        let patch = "";
        for (const file of names) {
          const stat = await noIndex(["--numstat", "--", "/dev/null", file]);
          const [add = "0", del = "0"] = stat.split("\t");
          numstat += `${add}\t${del}\t${file}\n`;
          const body = await noIndex(["--src-prefix=a/", "--dst-prefix=b/", "--", "/dev/null", file]);
          patch += body.replace(/^diff --git .*$/m, `diff --git a/${file} b/${file}`);
        }
        expect((await gitCalls()).length).toBeGreaterThan(2 * names.length);
        return { numstat, patch };
      });

      const actual = await realGitDiff(dir, "HEAD");
      // Die Reihenfolge der Dateien ist nicht Teil des Vertrags; verglichen wird je Datei.
      const byFile = (numstat: string) => Object.fromEntries(
        numstat.trim().split("\n").map((line) => {
          const [add, del, ...path] = line.split("\t");
          return [path.join("\t"), `${add}\t${del}`];
        }),
      );
      expect(byFile(actual.numstat)).toEqual(byFile(expected.numstat));
      const blocks = (patch: string) =>
        Object.fromEntries(
          patch.split(/^(?=diff --git )/m).filter(Boolean).map((block) => [block.slice(0, block.indexOf("\n")), block.slice(block.indexOf("\n") + 1)]),
        );
      expect(blocks(actual.patch)).toEqual(blocks(expected.patch));
      expect(actual.patch).toContain("new file mode 120000");
      expect(actual.patch).toContain("Binary files /dev/null and b/bin.dat differ");
      expect(actual.patch).toContain("+eins\r\n+zwei\r");
      expect(actual.numstat).not.toMatch(/\tignored\.log\n/);
    } finally {
      await cleanup();
    }
  });
});
