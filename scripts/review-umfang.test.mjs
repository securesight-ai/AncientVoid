import { Buffer } from "node:buffer";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { umfang } from "../.claude/skills/abschluss-review/umfang.mjs";
import { reviewSkillPath } from "../apps/hub/src/composition/review-skill.ts";

const skript = fileURLToPath(new URL("../.claude/skills/abschluss-review/umfang.mjs", import.meta.url));
let dir = "";
const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const schreibe = (name, text) => {
  mkdirSync(dirname(join(dir, name)), { recursive: true });
  writeFileSync(join(dir, name), text);
};
const sichern = () => {
  git("add", "-A");
  git("commit", "-q", "--no-verify", "-m", "stand");
};
const lauf = (...args) => spawnSync(process.execPath, [skript, ...args], { cwd: dir, encoding: "utf8" });
const pfade = (u) => u.dateien.map((d) => d.pfad);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "av-umfang-"));
  git("init", "-q", "-b", "main");
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

describe("Umfang für den Skill abschluss-review (ADR-0190)", () => {
  it("nimmt auf einem Zweig alles seit dem Abzweig, samt Ungesichertem, neuen und gelöschten Dateien", () => {
    schreibe("src/a.js", "1\n");
    schreibe("test/a.test.js", "1\n");
    sichern();
    git("checkout", "-q", "-b", "arbeit");
    schreibe("src/a.js", "1\n2\n");
    sichern();
    schreibe("src/über uns.js", "neu\n");
    unlinkSync(join(dir, "test/a.test.js"));
    const u = umfang(dir);
    expect(pfade(u)).toEqual(["src/a.js", "src/über uns.js", "test/a.test.js"]);
    expect(u.dateien.map((d) => [d.plus, d.minus, d.art])).toEqual([[1, 0, ""], [1, 0, "neu, noch nicht erfasst"], [0, 1, "gelöscht"]]);
    expect(u.hinweise).toContainEqual({ name: "Test entfernt", stellen: ["test/a.test.js"] });
  });

  it("nimmt auf dem Hauptstand das Ungesicherte, sonst den letzten Stand, im neuen Projekt alles", () => {
    expect(umfang(dir).dateien).toEqual([]);
    schreibe("a.js", "1\n");
    expect(umfang(dir).wort).toBe("neues Projekt ohne gesicherten Stand");
    sichern();
    expect(pfade(umfang(dir))).toEqual(["a.js"]);
    schreibe("b.js", "1\n");
    expect(pfade(umfang(dir))).toEqual(["b.js"]);
    sichern();
    expect(umfang(dir)).toMatchObject({ basis: "HEAD~1", dateien: [{ pfad: "b.js" }] });
  });

  it("nennt bei Schlüsseln nur die Stelle, nie den Wert, und liest Inhalt nicht als Kopfzeile", () => {
    schreibe("a.js", "0\n");
    sichern();
    schreibe("a.js", '0\n++ b/falsch.js\nconst apiKey = "geheim-12345678";\n');
    const u = umfang(dir);
    expect(u.hinweise[0]).toEqual({ name: "möglicher Schlüssel im Klartext", stellen: ["a.js:3"] });
    expect(u.tiefe).toBe("gründlich");
    expect(lauf().stdout).not.toContain("geheim");
  });

  it("schlägt die Tiefe nach Menge und Risiko vor; Hinweise in Tests und Texten heben sie nicht", () => {
    schreibe("a.js", "0\n");
    sichern();
    schreibe("a.js", "1\n");
    schreibe("test/a.test.js", 'rmSync("x");\n');
    expect(umfang(dir).tiefe).toBe("kurz");
    schreibe("b.js", "x\n".repeat(60));
    expect(umfang(dir).tiefe).toBe("normal");
    schreibe("src/login.js", "x\n");
    expect(umfang(dir).tiefe).toBe("gründlich");
    sichern();
    schreibe("README.md", "rm -rf /\n");
    expect(umfang(dir)).toMatchObject({ tiefe: "kurz", hinweise: [] });
  });

  it("schlägt bei Alltäglichem keinen Alarm, bei echten Befehlen schon", () => {
    schreibe("src/author.js", "0\n");
    sichern();
    schreibe("src/author.js", "const m = /a/.exec(text);\n");
    expect(umfang(dir)).toMatchObject({ tiefe: "kurz" });
    for (const zeile of ["execSync(eingabe);", "eval(eingabe)", 'subprocess.run(x, shell=True)']) {
      schreibe("src/author.js", `${zeile}\n`);
      expect(umfang(dir), zeile).toMatchObject({ tiefe: "gründlich", grund: "Befehl oder Code aus Text" });
    }
  });

  it("ändert nichts, folgt keinem Verweis und scheitert mit Grund", () => {
    schreibe("a.js", "0\n");
    sichern();
    symlinkSync("/etc/hostname", join(dir, "verweis"));
    schreibe("bild.bin", Buffer.from([0, 1, 2]));
    const vorher = git("status", "--porcelain");
    expect(pfade(umfang(dir))).toEqual(["bild.bin"]);
    expect(git("status", "--porcelain")).toBe(vorher);
    for (const args of [["--basis", "gibtsnicht"], ["--basis", "--output=x"], ["--basis"], ["quatsch"]]) expect(lauf(...args).status, args.join(" ")).toBe(2);
    rmSync(join(dir, ".git"), { recursive: true });
    expect(lauf()).toMatchObject({ status: 2, stdout: "" });
    expect(lauf().stderr).toContain("Kein Git-Projekt");
  });

  it("der Hub nennt die Anleitung, neben der das Skript liegt", () => {
    expect(join(dirname(reviewSkillPath()), "umfang.mjs")).toBe(skript);
  });
});
