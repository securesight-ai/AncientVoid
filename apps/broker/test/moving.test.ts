import { chmod, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseSecrets } from "../src/config.ts";
import { brokerCheck, brokerList, type BrokerList, type CheckResult } from "../src/control-client.ts";
import { importSecrets } from "../src/import.ts";
import { checklist, movedState } from "../src/moving.ts";
import { sudoersLine, sudoService } from "../src/sudoers.ts";
import { testBroker } from "./support.ts";

const uid = process.getuid!();
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "p97-moving-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("moving into the broker (EPIC-P97 AC-P97-10)", () => {
  it("adds only new names, keeps every value as it was and leaves the old file", async () => {
    const old = join(dir, "alt.env");
    const text = `NEU='mit "Anführung" # und Raute'\nSCHON=gleich-1234\nANDERS=alt-wert-77\nLEER=\nVORLAGE=jetzt-da-88\n  export  RAND="  mit Rand  "\n`;
    await writeFile(old, text);
    const target = join(dir, "secrets.env");
    await writeFile(target, "SCHON=gleich-1234\nANDERS=bleibt-wert-99\nVORLAGE=");
    const result = await importSecrets(dir, old, uid, new Date("2030-01-02T00:00:00Z"));
    expect(result).toEqual({ added: ["NEU", "VORLAGE", "RAND"], same: ["SCHON"], differing: ["ANDERS"] });
    const after = parseSecrets(await readFile(target, "utf8"));
    expect(Object.fromEntries(after.entries)).toEqual({ SCHON: "gleich-1234", ANDERS: "bleibt-wert-99", VORLAGE: "jetzt-da-88", NEU: 'mit "Anführung" # und Raute', RAND: "  mit Rand  " });
    expect(after.badLines).toEqual([]);
    expect(await readFile(old, "utf8")).toBe(text);
    // A second run changes nothing.
    const first = await readFile(target, "utf8");
    expect((await importSecrets(dir, old, uid)).added).toEqual([]);
    expect(await readFile(target, "utf8")).toBe(first);
  });

  it("reads neither through a link nor another account's file", async () => {
    await writeFile(join(dir, "secrets.env"), "");
    await writeFile(join(dir, "echt.env"), "A=wert-1234\n");
    await symlink(join(dir, "echt.env"), join(dir, "verweis.env"));
    await expect(importSecrets(dir, join(dir, "verweis.env"), uid)).rejects.toMatchObject({ code: "ELOOP" });
    await expect(importSecrets(dir, join(dir, "echt.env"), uid + 1)).rejects.toThrow("keine eigene Datei");
    await expect(importSecrets(dir, dir, uid)).rejects.toThrow("keine eigene Datei");
    expect(await readFile(join(dir, "secrets.env"), "utf8")).toBe("");
  });

  it("calls an entry proven only when every rule using it was tried successfully", () => {
    const list = {
      names: ["OK", "HALB", "LOSE", "UNGEPRUEFT"],
      http: [{ name: "a", url: "", secret: "OK", ready: true }, { name: "ohne", url: "", secret: "UNGEPRUEFT", ready: true }],
      postgres: [{ name: "b", url: "", secret: "HALB", ready: true }],
      ssh: [{ name: "c", target: "", secret: "HALB", ready: true }],
    } as unknown as BrokerList;
    const results: CheckResult[] = [
      { kind: "http", name: "a", ok: true, detail: "" },
      { kind: "http", name: "ohne", ok: null, detail: "" },
      { kind: "postgres", name: "b", ok: true, detail: "" },
      { kind: "ssh", name: "c", ok: false, detail: "" },
    ];
    expect(["OK", "HALB", "LOSE", "UNGEPRUEFT", "FEHLT"].map((name) => movedState(name, list, results))).toEqual(["proven", "unproven", "unused", "unproven", "missing"]);
  });

  it("writes the checklist with names only", async () => {
    await writeFile(join(dir, "alt.env"), "FEHLT=Sauerdorn-5541\n");
    await chmod(join(dir, "alt.env"), 0o600);
    const lines = await checklist([join(dir, "alt.env"), join(dir, "weg.env")], { names: [], http: [], postgres: [], ssh: [] } as unknown as BrokerList, []);
    expect(lines).toEqual([join(dir, "alt.env"), expect.stringContaining("FEHLT: [ ] noch nicht"), join(dir, "weg.env"), "  nicht lesbar (ENOENT)"]);
    expect(lines.join()).not.toContain("Sauerdorn");
  });

  it("shows a sudo rule as in force only after apply.sh wrote it", async () => {
    const broker = await testBroker([sudoService()]);
    try {
      await broker.secrets({});
      await broker.rules({ sudo: { wer: ["/usr/bin/id", "-u"] } });
      await writeFile(join(broker.dir, "user"), "agent\n");
      await broker.broker.start();
      expect((await brokerList(broker.socketPath)).sudo).toEqual([{ name: "wer", command: "/usr/bin/id -u", ready: false }]);
      await writeFile(join(broker.dir, "sudo-applied"), `# wer\n${sudoersLine("agent", { command: ["/usr/bin/id", "-u"], allowExec: false })}\n`);
      expect((await brokerList(broker.socketPath)).sudo[0]!.ready).toBe(true);
      expect(await brokerCheck(broker.socketPath)).toEqual([{ kind: "sudo", name: "wer", ok: true, detail: "in force" }]);
    } finally {
      await broker.close();
    }
  });
});
