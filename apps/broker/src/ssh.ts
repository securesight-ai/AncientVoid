/**
 * SSH: the broker logs in with the rule's key or password and runs the caller's
 * command on the rule's host. Host, user and every ssh option are fixed here;
 * the command is the only thing the caller chooses, and it runs remotely.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Socket } from "node:net";
import { fileURLToPath } from "node:url";
import { answer, chosen, refuse, type Service } from "./broker.ts";
import { type BrokerConfig, type SshRule } from "./config.ts";
import { Frame, frame, frameReader, type FrameType } from "./frames.ts";
import { formsOf, redactor } from "./redact.ts";

const ASKPASS = fileURLToPath(new URL("../install/askpass.sh", import.meta.url));

export function sshArguments(directory: string, rule: SshRule, command: string): string[] {
  const options = [
    "ForwardAgent=no",
    "IdentityAgent=none",
    "IdentitiesOnly=yes",
    "StrictHostKeyChecking=yes",
    `UserKnownHostsFile=${join(directory, "known_hosts")}`,
    "GlobalKnownHostsFile=/dev/null",
    "PermitLocalCommand=no",
    "ClearAllForwardings=yes",
    "ForwardX11=no",
    "UpdateHostKeys=no",
    "ControlMaster=no",
    "ControlPath=none",
    "ConnectTimeout=20",
    "ServerAliveInterval=30",
    // With a key the secret is its passphrase; it must never be offered as a password.
    ...(rule.key === undefined ? ["PubkeyAuthentication=no"] : ["PasswordAuthentication=no", "KbdInteractiveAuthentication=no"]),
    ...(rule.secret === undefined ? ["BatchMode=yes"] : ["NumberOfPasswordPrompts=1"]),
  ];
  return [
    "-F",
    "/dev/null",
    "-T",
    ...options.flatMap((option) => ["-o", option]),
    ...(rule.key === undefined ? [] : ["-i", join(directory, rule.key)]),
    "-p",
    String(rule.port),
    // After "--" ssh reads no further options, so the command cannot add one.
    "--",
    `${rule.user}@${rule.host}`,
    ...(command === "" ? [] : [command]),
  ];
}

function start(program: string, config: BrokerConfig, rule: SshRule, command: string) {
  const secret = rule.secret === undefined ? undefined : config.secrets.get(rule.secret);
  const child = spawn(program, sshArguments(config.directory, rule, command), {
    // Nothing of the service's environment travels along.
    env: {
      PATH: "/usr/bin:/bin",
      LANG: "C.UTF-8",
      ...(secret === undefined ? {} : { SSH_ASKPASS: ASKPASS, SSH_ASKPASS_REQUIRE: "force", AV_ASKPASS_SECRET: secret }),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  return { child, forms: formsOf(secret === undefined ? [] : [[rule.secret!, secret]]) };
}

/** Logs in and runs `true`. */
function tryRule(program: string, config: BrokerConfig, rule: SshRule): Promise<{ ok: boolean; detail: string }> {
  if (rule.secret !== undefined && !config.secrets.has(rule.secret)) return Promise.resolve({ ok: false, detail: `${rule.secret} has no value` });
  return new Promise((resolve) => {
    const { child, forms } = start(program, config, rule, "true");
    const filter = redactor(forms);
    let said = "";
    child.stderr.on("data", (chunk: Buffer) => (said = (said + filter.push(chunk).toString()).slice(-2000)));
    child.stdout.resume();
    child.stdin.on("error", () => undefined);
    child.stdin.end();
    const timer = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.on("error", (err: NodeJS.ErrnoException) => resolve({ ok: false, detail: `ssh did not start (${err.code ?? "error"})` }));
    child.on("close", (code) => {
      clearTimeout(timer);
      const last = (said + filter.end().toString()).trim().split("\n").pop();
      // 255 is ssh's own failure. Any other status came from the other side after the login — git hosts refuse "true".
      if (code === 0) resolve({ ok: true, detail: "login and command worked" });
      else if (code !== null && code !== 255) resolve({ ok: true, detail: `login worked, the host answered the test command with ${code}` });
      else resolve({ ok: false, detail: last || "ssh ended without a status" });
    });
  });
}

function run(program: string, config: BrokerConfig, rule: SshRule, command: string, socket: Socket, rest: Buffer): void {
  const { child, forms } = start(program, config, rule, command);
  const waiting = new Set<NodeJS.ReadableStream>();
  const send = (type: FrameType, payload: Buffer, source?: NodeJS.ReadableStream) => {
    if (socket.destroyed || (payload.length === 0 && type !== Frame.exit)) return;
    if (socket.write(frame(type, payload)) || !source) return;
    source.pause();
    if (waiting.size === 0) {
      socket.once("drain", () => {
        for (const stream of waiting) stream.resume();
        waiting.clear();
      });
    }
    waiting.add(source);
  };
  const filters = [
    { type: Frame.stdout, source: child.stdout, filter: redactor(forms) },
    { type: Frame.stderr, source: child.stderr, filter: redactor(forms) },
  ];
  for (const { type, source, filter } of filters) source.on("data", (chunk: Buffer) => send(type, filter.push(chunk), source));

  let finished = false;
  const finish = (code: number) => {
    if (finished) return;
    finished = true;
    for (const { type, filter } of filters) send(type, filter.end());
    send(Frame.exit, Buffer.from([code]));
    socket.end();
  };
  child.on("error", (err: NodeJS.ErrnoException) => {
    send(Frame.stderr, Buffer.from(`av-zugang: ssh did not start (${err.code ?? "error"})\n`));
    finish(127);
  });
  child.on("close", (code) => finish(code ?? 255));
  // The remote side may stop reading before the input is through.
  child.stdin.on("error", () => undefined);

  const read = frameReader((type, payload) => {
    if (type === Frame.stdinEnd) child.stdin.end();
    else if (type === Frame.stdin && child.stdin.writable && !child.stdin.write(payload) && !socket.isPaused()) {
      socket.pause();
      child.stdin.once("drain", () => socket.resume());
    }
  });
  const feed = (chunk: Buffer) => {
    try {
      read(chunk);
    } catch {
      socket.destroy();
    }
  };
  socket.on("close", () => {
    if (!finished) child.kill("SIGTERM");
  });
  socket.on("data", feed);
  if (rest.length) feed(rest);
  socket.resume();
}

export function sshService(program = "/usr/bin/ssh"): Service {
  return {
    check: async (config, name) => {
      const results = [];
      for (const [key, rule] of chosen(config.rules.ssh, name)) results.push({ kind: "ssh" as const, name: key, ...(await tryRule(program, config, rule)) });
      return results;
    },
    operations: {
      ssh: async ({ config, body, socket, rest }) => {
        const rule = config.rules.ssh.get(String(body.name));
        if (!rule) return refuse(socket, `no ssh rule "${String(body.name).slice(0, 60)}"`);
        const command = body.command ?? "";
        if (typeof command !== "string" || command.includes("\0")) return refuse(socket, "command must be text");
        if (rule.secret !== undefined && !config.secrets.has(rule.secret)) {
          return refuse(socket, `${rule.secret} has no value — enter it with: sudo av-zugang-edit secrets`);
        }
        answer(socket, { ok: true });
        run(program, config, rule, command, socket, rest);
      },
    },
    describe: (config) => ({
      ssh: [...config.rules.ssh].map(([name, rule]) => ({
        name,
        target: `${rule.user}@${rule.host}:${rule.port}`,
        ...(rule.secret === undefined ? {} : { secret: rule.secret }),
        ready:
          (rule.key === undefined || existsSync(join(config.directory, rule.key))) &&
          (rule.secret === undefined || config.secrets.has(rule.secret)),
      })),
    }),
  };
}
