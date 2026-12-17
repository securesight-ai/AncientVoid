import { chmod, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SECRET_MARK, SecretGuard } from "@ancientvoid/contracts";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { parseSecrets } from "../../../src/features/access/domain/secrets-file.ts";
import { secretsFilePath } from "../../../src/features/access/application/secrets-path.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";

// Erfundene Werte.
const VALUE = "Quitte-7781-Nebel";
const posix = process.platform !== "win32";

describe("AccessFile (EPIC-P97, AC-P97-1)", () => {
  let dir: string;
  let path: string;
  const open: AccessFile[] = [];
  const access = (guard = new SecretGuard()) => {
    const file = new AccessFile({ path, guard, pollMs: 10 });
    open.push(file);
    file.start();
    return { file, guard };
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "p97-access-"));
    path = join(dir, "config", "secrets.env");
  });
  afterEach(async () => {
    for (const file of open.splice(0)) file.stop();
    await rm(dir, { recursive: true, force: true });
  });

  it("legt eine erklärte, private Datei an", async () => {
    const { file } = access();
    expect(file.state()).toMatchObject({ path, names: [], problems: [], agentsCanRead: true });
    expect(await readFile(path, "utf8")).toContain("NAME=wert");
    if (posix) {
      expect((await stat(path)).mode & 0o777).toBe(0o600);
      expect((await stat(join(dir, "config"))).mode & 0o777).toBe(0o700);
    }
  });

  it("überschreibt eine vorhandene Datei nie", async () => {
    path = join(dir, "eigene.env");
    await writeFile(path, `A_KEY=${VALUE}\n`, { mode: 0o600 });
    access();
    expect(await readFile(path, "utf8")).toBe(`A_KEY=${VALUE}\n`);
  });

  it("schwärzt neue Werte ohne Neustart und nennt nur Namen", async () => {
    const { file, guard } = access();
    expect(guard.redact(VALUE)).toBe(VALUE);
    await writeFile(path, `SERVER_PASSWORD="${VALUE}"\nEMPTY=\n`);
    await expect.poll(() => guard.redact(`x${VALUE}y`)).toBe(`x${SECRET_MARK}y`);
    expect(file.state().names).toEqual(["SERVER_PASSWORD"]);
    expect(JSON.stringify(file.state())).not.toContain(VALUE);
  });

  it("schwärzt nach einem Neustart sofort, auch das Passwort in einer URL", async () => {
    path = join(dir, "secrets.env");
    await writeFile(path, `DATABASE_URL=postgres://app:${VALUE}@db.invalid:5432/app\n`, { mode: 0o600 });
    const { guard } = access();
    expect(guard.redact(`psql meldet ${VALUE}`)).toBe(`psql meldet ${SECRET_MARK}`);
  });

  it("vergisst einen entfernten oder unlesbar gewordenen Wert nicht", async () => {
    const { file, guard } = access();
    await writeFile(path, `A_KEY=${VALUE}\n`);
    await expect.poll(() => file.state().names).toEqual(["A_KEY"]);
    await rm(path);
    await expect.poll(() => file.state().problems).toEqual([{ code: "unreadable" }]);
    expect(guard.redact(VALUE)).toBe(SECRET_MARK);
  });

  it("meldet Fehlzeilen und kurze Werte, ohne ihren Inhalt zu wiederholen", async () => {
    const { file } = access();
    await writeFile(path, `# ok\nkennwort: ${VALUE}\nPIN=123\n`);
    await expect.poll(() => file.state().problems).toEqual([
      { code: "bad_line", line: 2 },
      { code: "too_short", name: "PIN" },
    ]);
    expect(JSON.stringify(file.state())).not.toContain(VALUE);
  });

  it.runIf(posix)("meldet zu offene Rechte, auch wenn sich nur die Rechte ändern", async () => {
    const { file } = access();
    await chmod(path, 0o644);
    await expect.poll(() => file.state().problems).toEqual([{ code: "open_mode", mode: "644" }]);
  });

  it("liest weder Ordner noch Riesendateien", async () => {
    path = dir;
    expect(access().file.state().problems).toEqual([{ code: "not_a_file" }]);
    path = join(dir, "gross.env");
    await writeFile(path, `A=${"x".repeat(300_000)}\n`);
    expect(access().file.state().problems).toEqual([{ code: "too_large" }]);
  });

  it("hält hinterlegte Werte aus Journal und Blobs heraus", async () => {
    // Der EventStore nutzt das prozessweite Gedächtnis.
    path = join(dir, "secrets.env");
    const unique = `Mispel-${Date.now()}-Tau`;
    await writeFile(path, `A_KEY=${unique}\n`, { mode: 0o600 });
    const file = new AccessFile({ path });
    open.push(file);
    file.start();
    const store = new EventStore(join(dir, "data"));
    await store.initSession("s1");
    await store.append("s1", [{ seq: 1, sessionId: "s1", ts: new Date().toISOString(), type: "tool_result", summary: `Ausgabe ${unique}`, payload: { out: unique }, blobRef: null }]);
    const blob = await store.writeBlob("s1", Buffer.from(`log ${unique}`));
    expect(JSON.stringify(await store.replay("s1"))).not.toContain(unique);
    expect((await store.readBlob("s1", blob.hash)).toString("utf8")).not.toContain(unique);
  });
});

describe("Pfad und Format", () => {
  it("hält Home und XDG zweier Aufrufer getrennt", () => {
    const first = () => secretsFilePath(undefined, {}, "/first");
    const second = () => secretsFilePath(undefined, { XDG_CONFIG_HOME: "/config" }, "/second");
    expect(first()).toBe(join("/first", ".config", "ancientvoid", "secrets.env"));
    expect(second()).toBe(join("/config", "ancientvoid", "secrets.env"));
    expect(first()).toBe(join("/first", ".config", "ancientvoid", "secrets.env"));
  });

  it("löst Standard, XDG und Tilde auf", () => {
    expect(secretsFilePath(undefined, {}, "/h")).toBe(join("/h", ".config", "ancientvoid", "secrets.env"));
    expect(secretsFilePath(undefined, { XDG_CONFIG_HOME: "/x" }, "/h")).toBe(join("/x", "ancientvoid", "secrets.env"));
    expect(secretsFilePath("~/g.env", {}, "/h")).toBe(join("/h", "g.env"));
  });

  it("liest NAME=wert mit Anführungszeichen, export, BOM und Windows-Zeilenenden", () => {
    const { entries, badLines } = parseSecrets("\uFEFFA=1\r\nexport B = 'zwei # drei'\r\nC=a=b\r\n- nein\r\n");
    expect([...entries]).toEqual([["A", "1"], ["B", "zwei # drei"], ["C", "a=b"]]);
    expect(badLines).toEqual([4]);
  });
});
