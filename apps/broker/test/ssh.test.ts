import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { userInfo } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { brokerCheck, brokerList } from "../src/control-client.ts";
import { findRule, parseSshCall, runSsh } from "../src/ssh-client.ts";
import { sshArguments, sshService } from "../src/ssh.ts";
import { freePort, testBroker } from "./support.ts";

describe("av-zugang ssh command line (EPIC-P97 AC-P97-8)", () => {
  it("takes destination and command, drops every option", () => {
    expect(parseSshCall(["-o", "SendEnv=GIT_PROTOCOL", "-p2222", "-vT", "git@forge.example", "git-upload-pack", "'a/b.git'"])).toEqual({ probe: false, destination: "git@forge.example", command: "git-upload-pack 'a/b.git'" });
    expect(parseSshCall(["-l", "pflege", "kiste", "rsync", "--server", "-e.x"])).toEqual({ probe: false, destination: "kiste", user: "pflege", command: "rsync --server -e.x" });
    expect(parseSshCall(["-oProxyCommand=boese", "--", "-kiste"])).toEqual({ probe: false, destination: "-kiste", command: "" });
    expect(parseSshCall(["-G", "git@forge.example"])).toEqual({ probe: true });
    expect(parseSshCall(["-v"])).toBeNull();
  });

  it("finds a rule by name or by its unique target", () => {
    const rules = [
      { name: "forge", target: "git@forge.example:22", ready: true },
      { name: "kiste", target: "pflege@kiste.example:2222", ready: true },
      { name: "kiste-root", target: "verwalter@kiste.example:2222", ready: true },
    ];
    expect(findRule(rules, "forge")).toBe("forge");
    expect(findRule(rules, "git@forge.example")).toBe("forge");
    expect(findRule(rules, "forge.example")).toBe("forge");
    expect(findRule(rules, "kiste.example", "pflege")).toBe("kiste");
    expect(findRule(rules, "kiste.example")).toBeNull();
    expect(findRule(rules, "root@forge.example")).toBeNull();
    expect(findRule(rules, "fremd.example")).toBeNull();
  });

  it("fixes how ssh connects and puts the command behind the destination", () => {
    const args = sshArguments("/conf", { host: "h", user: "u", port: 22, key: "keys/k" }, "-oProxyCommand=x");
    expect(args.slice(-3)).toEqual(["--", "u@h", "-oProxyCommand=x"]);
    expect(args).toEqual(expect.arrayContaining(["StrictHostKeyChecking=yes", "BatchMode=yes", "ForwardAgent=no", "ClearAllForwardings=yes", "/conf/keys/k"]));
    // A passphrase is never offered to the host as a password.
    expect(sshArguments("/conf", { host: "h", user: "u", port: 22, key: "k", secret: "PHRASE" }, "")).toEqual(expect.arrayContaining(["PasswordAuthentication=no", "KbdInteractiveAuthentication=no"]));
    const password = sshArguments("/conf", { host: "h", user: "u", port: 22, secret: "PW" }, "");
    expect(password).toEqual(expect.arrayContaining(["PubkeyAuthentication=no", "NumberOfPasswordPrompts=1"]));
    expect(password).not.toContain("BatchMode=yes");
    expect(password.at(-1)).toBe("u@h");
  });
});

async function over(socketPath: string, argv: string[], input = ""): Promise<{ code: number; out: string; err: string }> {
  const io = { input: new PassThrough(), out: new PassThrough(), err: new PassThrough() };
  const text = { out: [] as Buffer[], err: [] as Buffer[] };
  io.out.on("data", (chunk: Buffer) => text.out.push(chunk));
  io.err.on("data", (chunk: Buffer) => text.err.push(chunk));
  io.input.end(input);
  const code = await runSsh(socketPath, argv, io);
  return { code, out: Buffer.concat(text.out).toString("latin1"), err: Buffer.concat(text.err).toString() };
}

describe("ssh action with a stand-in program", () => {
  let broker: Awaited<ReturnType<typeof testBroker>> | undefined;
  afterEach(async () => {
    await broker?.close();
    broker = undefined;
  });

  it("hands the password only to ssh's environment and removes it from the output", async () => {
    broker = await testBroker([sshService(join(import.meta.dirname, "fixtures/fake-ssh.sh"))]);
    await broker.secrets({ KISTE_PW: "Mispel-4471" });
    await broker.rules({ ssh: { kiste: { host: "kiste.example", user: "pflege", secret: "KISTE_PW" } } });
    await broker.broker.start();
    const result = await over(broker.socketPath, ["kiste", "los"], "eingabe");
    expect(result.code).toBe(3);
    expect(result.out).toContain("pw=***KISTE_PW***");
    expect(result.out).toContain("stdin=eingabe");
    expect(result.out + result.err).not.toContain("Mispel");
  });

  it("counts a login as working when only the test command is refused", async () => {
    broker = await testBroker([sshService(join(import.meta.dirname, "fixtures/fake-ssh.sh"))]);
    await broker.secrets({ KISTE_PW: "Mispel-4471" });
    await broker.rules({ ssh: { forge: { host: "forge.example", user: "git", secret: "KISTE_PW" } } });
    await broker.broker.start();
    expect(await brokerCheck(broker.socketPath)).toEqual([{ kind: "ssh", name: "forge", ok: true, detail: "login worked, the host answered the test command with 3" }]);
  });

  it("says what is missing instead of connecting", async () => {
    broker = await testBroker([sshService("/bin/false")]);
    await broker.secrets({});
    await broker.rules({ ssh: { kiste: { host: "kiste.example", user: "pflege", secret: "KISTE_PW" } } });
    await broker.broker.start();
    const missing = await over(broker.socketPath, ["kiste", "los"]);
    expect(missing).toMatchObject({ code: 255, out: "" });
    expect(missing.err).toMatch(/KISTE_PW has no value .* sudo av-zugang-edit secrets/);
    expect((await over(broker.socketPath, ["fremd.example", "los"])).err).toContain("Rules: kiste (pflege@kiste.example:22)");
    expect((await brokerList(broker.socketPath)).ssh).toEqual([{ name: "kiste", target: "pflege@kiste.example:22", secret: "KISTE_PW", ready: false }]);
  });
});

const SSHD = "/usr/bin/sshd";

describe.skipIf(!existsSync(SSHD))("ssh action against a real sshd of the test's own", () => {
  let broker: Awaited<ReturnType<typeof testBroker>>;
  let sshd: ChildProcess;
  let port: number;
  let log = "";

  beforeAll(async () => {
    broker = await testBroker([sshService()]);
    const dir = broker.dir;
    for (const path of ["keys/host", "keys/user", "keys/other"]) {
      expect(spawnSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", join(dir, path)]).status).toBe(0);
    }
    port = await freePort();
    await writeFile(join(dir, "authorized"), await readFile(join(dir, "keys/user.pub")));
    await chmod(join(dir, "authorized"), 0o600);
    await writeFile(
      join(dir, "sshd_config"),
      [`Port ${port}`, "ListenAddress 127.0.0.1", `HostKey ${join(dir, "keys/host")}`, `AuthorizedKeysFile ${join(dir, "authorized")}`, "PasswordAuthentication no", "KbdInteractiveAuthentication no", "UsePAM no", "StrictModes no", "PidFile none", ""].join("\n"),
    );
    sshd = spawn(SSHD, ["-D", "-e", "-f", join(dir, "sshd_config")], { stdio: ["ignore", "ignore", "pipe"] });
    sshd.stderr!.on("data", (chunk: Buffer) => (log += chunk));
    await vi.waitFor(
      () =>
        new Promise<void>((resolve, reject) => {
          const probe = connect(port, "127.0.0.1", () => {
            probe.destroy();
            resolve();
          });
          probe.once("error", reject);
        }),
    );
    const hostKey = (await readFile(join(dir, "keys/host.pub"), "utf8")).split(" ").slice(0, 2).join(" ");
    await writeFile(join(dir, "known_hosts"), `[127.0.0.1]:${port} ${hostKey}\n`);
    await broker.secrets({});
    const rule = { host: "127.0.0.1", user: userInfo().username, port };
    await broker.rules({ ssh: { selbst: { ...rule, key: "keys/user" }, fremd: { ...rule, key: "keys/other" } } });
    await broker.broker.start();
  });
  afterAll(async () => {
    sshd.kill();
    await broker.close();
  });

  it("runs the command remotely with input, both outputs and the exit code", async () => {
    const result = await over(broker.socketPath, ["selbst", "cat; echo daneben >&2; exit 7"], "hinein\n");
    expect({ ...result, log: result.code === 7 ? "" : log }).toMatchObject({ code: 7, out: "hinein\n", log: "" });
    expect(result.err).toContain("daneben");
  });

  it("keeps large binary data intact", async () => {
    const data = "ab\u0000ÿ".repeat(700_000);
    const result = await over(broker.socketPath, ["selbst", "cat"], data);
    expect(result.code).toBe(0);
    expect(Buffer.from(result.out, "latin1").equals(Buffer.from(data))).toBe(true);
  });

  it("tries each rule and says which one fails", async () => {
    const results = await brokerCheck(broker.socketPath);
    expect(results).toEqual([
      { kind: "ssh", name: "selbst", ok: true, detail: "login and command worked" },
      { kind: "ssh", name: "fremd", ok: false, detail: expect.stringContaining("Permission denied") as string },
    ]);
    expect(await brokerCheck(broker.socketPath, "selbst")).toHaveLength(1);
  });

  it("never lets the command change how ssh connects", async () => {
    const mark = join(broker.dir, "lokal-ausgefuehrt");
    const result = await over(broker.socketPath, ["selbst", "--", `-oProxyCommand=touch ${mark}`]);
    expect(result.code).not.toBe(0);
    expect(existsSync(mark)).toBe(false);
  });

  it("fails for a key the host does not know and for a changed host key", async () => {
    const denied = await over(broker.socketPath, ["fremd", "true"]);
    expect(denied.code).toBe(255);
    expect(denied.err).toContain("Permission denied");
    const other = (await readFile(join(broker.dir, "keys/other.pub"), "utf8")).split(" ").slice(0, 2).join(" ");
    await writeFile(join(broker.dir, "known_hosts"), `[127.0.0.1]:${port} ${other}\n`);
    const changed = await over(broker.socketPath, ["selbst", "true"]);
    expect(changed.code).toBe(255);
    expect(changed.err).toMatch(/HOST IDENTIFICATION HAS CHANGED|Host key verification failed/);
  });
});
