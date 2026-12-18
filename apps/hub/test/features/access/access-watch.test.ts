import { createSqliteAccessStore } from "../../../src/features/access/infrastructure/sqlite-access-store.ts";
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NotificationDraft } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { AccessWatch } from "../../../src/features/access/application/access-watch.ts";
import { credentialNames, keyHasPassphrase, parseSshConfig } from "../../../src/features/access/domain/inventory.ts";
import { scanAccess } from "../../../src/features/access/infrastructure/inventory-scan.ts";


/** Invented keys: only header and cipher name matter. */
function opensshKey(cipher: string): string {
  const name = Buffer.from(cipher);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(name.length);
  const body = Buffer.concat([Buffer.from("openssh-key-v1\0"), length, name, Buffer.alloc(32)]).toString("base64");
  return `-----BEGIN ${"OPENSSH"} PRIVATE KEY-----\n${body}\n-----END ${"OPENSSH"} PRIVATE KEY-----\n`;
}

let dir: string;
let home: string;
let root: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "p97-watch-"));
  home = join(dir, "home");
  root = join(dir, "projects");
  await mkdir(home, { recursive: true });
  await mkdir(root, { recursive: true });
});
afterEach(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

async function put(path: string, text: string, mode = 0o600): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
  await chmod(path, mode);
  return path;
}

describe("scan (EPIC-P97 T97.4)", () => {
  it("names credential variables and leaves harmless or empty ones out", () => {
    const text = [
      "API_KEY=abc123def", "export DB_PASSWORD='x y z'", "REDIS_URL=redis://:pflaume@host/0", "aws_secret_access_key = abc",
      "EMPTY_TOKEN=", "REF_SECRET=$OTHER", "TOKEN_FILE=/run/x", "GIT_AUTHOR_NAME=a", "NEXT_PUBLIC_API_KEY=abc", "PORT=80", "# SECRET=nein",
    ].join("\n");
    expect(credentialNames(text)).toEqual(["API_KEY", "DB_PASSWORD", "REDIS_URL", "aws_secret_access_key"]);
  });

  it("knows whether a key has a passphrase", () => {
    expect(keyHasPassphrase(opensshKey("none"))).toBe(false);
    expect(keyHasPassphrase(opensshKey("aes256-ctr"))).toBe(true);
    expect(keyHasPassphrase(`-----BEGIN ${"RSA"} PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\n`)).toBe(true);
    expect(keyHasPassphrase("-----BEGIN PUBLIC KEY-----")).toBeNull();
  });

  it("reads concrete SSH hosts and includes, no patterns", () => {
    expect(parseSshConfig("Include config.d/*\nHost alpha beta\n  HostName x\nHost *.intern !bad\nhost=gamma\n")).toEqual({ hosts: ["alpha", "beta", "gamma"], includes: ["config.d/*"] });
  });

  it("finds env files, keys, hosts and tool logins; skips dependencies, templates and linked folders", async () => {
    const env = await put(join(root, "app/.env"), "API_KEY=abc123def\n", 0o644);
    await put(join(root, "app/.env.example"), "API_KEY=abc123def\n");
    await put(join(root, "app/node_modules/x/.env"), "API_KEY=abc123def\n");
    await put(join(root, "app/plain.env"), "PORT=1\n");
    const outside = join(dir, "outside");
    await put(join(outside, ".env"), "API_KEY=abc123def\n");
    await symlink(outside, join(root, "app/linked"));
    await put(join(home, ".ssh/config"), "Include extra\nHost alpha\n");
    await put(join(home, ".ssh/extra"), "Host beta\n");
    await put(join(home, ".ssh/deploy"), opensshKey("none"));
    await put(join(home, ".ssh/deploy.pub"), "ssh-ed25519 AAAA");
    await put(join(home, ".netrc"), "machine x login y password z\n");
    await put(join(home, ".tool/.env"), "TOOL_TOKEN=abc123def\n");
    await put(join(home, ".config/app/credentials"), "password=abc123def\n");
    await put(join(home, ".aws/credentials"), "[default]\naws_secret_access_key = abc\n");
    await put(join(home, ".npmrc"), "registry=https://x.invalid/\n");
    const own = await put(join(home, ".config/ancientvoid/secrets.env"), "OWN_PASSWORD=abc123def\n");

    const result = await scanAccess({ home, roots: [root], ignore: [own] });
    const found = result.items.map((i) => `${i.kind} ${i.path.slice(dir.length + 1)} ${i.name}`.trim()).sort();
    expect(found).toEqual([
      "auth_file home/.aws/credentials",
      "auth_file home/.netrc",
      "env_file home/.config/app/credentials password",
      "env_file home/.tool/.env TOOL_TOKEN",
      "env_file projects/app/.env API_KEY",
      "ssh_host home/.ssh/config alpha",
      "ssh_host home/.ssh/extra beta",
      "ssh_key home/.ssh/deploy",
    ]);
    expect(result.complete).toBe(true);
    expect(result.items.find((i) => i.path === env)).toMatchObject({ mode: "644", warnings: ["open_mode"] });
    expect(result.items.find((i) => i.kind === "ssh_key")?.warnings).toEqual(["no_passphrase"]);
    expect(JSON.stringify(result)).not.toContain("abc123def");
  });

  it("says so when a limit ends the run", async () => {
    await put(join(root, "a/b/.env"), "API_KEY=abc123def\n");
    expect((await scanAccess({ home, roots: [root], maxDirs: 3 })).complete).toBe(false);
    expect((await scanAccess({ home, roots: [root], maxDepth: 1 })).complete).toBe(false);
  });
});

describe("watch (AC-P97-4)", () => {
  it("takes stock first, then reports each new place exactly once, also after a restart", async () => {
    const db = new HubDatabase(join(dir, "hub.db"));
    const sent: NotificationDraft[] = [];
    const make = (maxDirs?: number) => new AccessWatch({ store: createSqliteAccessStore(db), scan: (signal) => scanAccess({ home, roots: [root], signal, ...(maxDirs ? { maxDirs } : {}) }), notify: (draft) => sent.push(draft) });
    await put(join(root, "app/.env"), "API_KEY=abc123def\n");
    const watch = make();
    expect(watch.inventory()).toMatchObject({ baselineAt: null, findings: [] });

    await watch.run();
    expect(sent.map((d) => d.kind)).toEqual(["access.baseline"]);
    expect(sent[0]?.params).toEqual({ files: 1, hosts: 0, keys: 0 });
    await watch.run();
    expect(sent).toHaveLength(1);

    await put(join(root, "neu/.env"), "DB_PASSWORD=abc123def\n", 0o644);
    await put(join(home, ".ssh/config"), "Host neuer-host\n");
    await put(join(home, ".ssh/id_neu"), opensshKey("none"));
    await watch.run();
    expect(sent.slice(1).map((d) => d.params?.what).sort()).toEqual([".ssh/id_neu", "neu/.env", "neuer-host"]);
    expect(sent.find((d) => d.params?.what === "neu/.env")?.detail).toContain("(DB_PASSWORD) · Rechte 644");

    // A further variable in a known file is new too; nothing else repeats.
    await put(join(root, "app/.env"), "API_KEY=abc123def\nSECOND_TOKEN=abc123def\n");
    await make().run();
    expect(sent.at(-1)?.detail).toContain("(SECOND_TOKEN)");
    expect(sent).toHaveLength(5);

    // A partial run forgets nothing; a file that comes back stays known.
    await make(1).run();
    expect(watch.inventory().complete).toBe(false);
    expect(watch.inventory().findings.map((f) => f.kind).sort()).toEqual(["env_file", "env_file", "ssh_host", "ssh_key"]);
    await rm(join(root, "neu"), { recursive: true });
    await watch.run();
    expect(watch.inventory().findings.filter((f) => f.kind === "env_file")).toHaveLength(1);
    await put(join(root, "neu/.env"), "DB_PASSWORD=abc123def\n");
    await watch.run();
    expect(sent).toHaveLength(5);
    expect(JSON.stringify([sent, watch.inventory(), db.prepare("SELECT * FROM access_items").all()])).not.toContain("abc123def");
    db.close();
  });

  it("bundles a flood into one notification", async () => {
    const db = new HubDatabase(join(dir, "hub.db"));
    const sent: NotificationDraft[] = [];
    const watch = new AccessWatch({ store: createSqliteAccessStore(db), scan: () => scanAccess({ home, roots: [root] }), notify: (draft) => sent.push(draft) });
    await watch.run();
    for (let i = 0; i < 8; i++) await put(join(root, `p${i}/.env`), "API_KEY=abc123def\n");
    await watch.run();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ messageKey: "notification.access_found_many", params: { count: 8 } });
    db.close();
  });
});
