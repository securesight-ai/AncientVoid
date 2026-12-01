/**
 * `av-zugang ssh` stands where `ssh` would (also for git and rsync). It accepts
 * ssh's command line, uses only the destination and the command, and passes
 * both to the broker. Options are dropped: the rule decides how to connect.
 */
import type { Readable, Writable } from "node:stream";
import { brokerList, request, type BrokerList } from "./control-client.ts";
import { Frame, frame, frameReader } from "./frames.ts";

/** ssh options that take an argument. */
const WITH_VALUE = "BbcDEeFIiJLlmOoPpQRSWw";

export type SshCall = { probe: true } | { probe: false; destination: string; user?: string; command: string };

export function parseSshCall(argv: string[]): SshCall | null {
  let user: string | undefined;
  let at = 0;
  for (; at < argv.length; at++) {
    const word = argv[at]!;
    if (word === "--") {
      at++;
      break;
    }
    if (!word.startsWith("-") || word.length < 2) break;
    for (let letter = 1; letter < word.length; letter++) {
      const option = word[letter]!;
      // git asks with -G whether this program understands OpenSSH's options.
      if (option === "G") return { probe: true };
      if (!WITH_VALUE.includes(option)) continue;
      const value = word.slice(letter + 1) || argv[++at];
      if (option === "l") user = value;
      break;
    }
  }
  const destination = argv[at];
  if (destination === undefined) return null;
  return { probe: false, destination, ...(user === undefined ? {} : { user }), command: argv.slice(at + 1).join(" ") };
}

/** A rule by its name, or the one rule for `user@host`. */
export function findRule(rules: BrokerList["ssh"], destination: string, user?: string): string | null {
  const byName = rules.find((rule) => rule.name === destination);
  if (byName) return byName.name;
  const match = /^(?:ssh:\/\/)?(?:([^@]+)@)?([^@]+?)(?::\d+\/?)?$/.exec(destination);
  if (!match) return null;
  const wantedUser = match[1] ?? user;
  const found = rules.filter((rule) => {
    const [, ruleUser, ruleHost] = /^([^@]+)@(.+):\d+$/.exec(rule.target) ?? [];
    return ruleHost === match[2] && (wantedUser === undefined || ruleUser === wantedUser);
  });
  return found.length === 1 ? found[0]!.name : null;
}

export interface Streams {
  input: Readable & { isTTY?: boolean };
  out: Writable;
  err: Writable;
}

export async function runSsh(socketPath: string, argv: string[], io: Streams): Promise<number> {
  const call = parseSshCall(argv);
  if (call === null) {
    io.err.write("av-zugang ssh <name|user@host> <command…>\n");
    return 2;
  }
  if (call.probe) return 1;
  const list = await brokerList(socketPath);
  const name = findRule(list.ssh, call.destination, call.user);
  if (name === null) {
    io.err.write(`av-zugang: no single ssh rule for "${call.destination}". Rules: ${list.ssh.map((rule) => `${rule.name} (${rule.target})`).join(", ") || "none"}\n`);
    io.err.write(`Add one with: sudoedit ${list.rulesPath}\n`);
    return 255;
  }
  // A terminal's input is not forwarded: there is no remote terminal to type into.
  const interactive = io.input.isTTY === true;
  if (interactive && call.command === "") {
    io.err.write("av-zugang ssh: give a command, or pipe a script in; interactive logins are not offered\n");
    return 2;
  }
  const reply = await request(socketPath, { op: "ssh", name, command: call.command });
  if (!reply.head.ok) {
    reply.socket.destroy();
    io.err.write(`av-zugang: ${reply.head.error}\n`);
    return 255;
  }
  const { socket } = reply;
  return new Promise<number>((resolve) => {
    let done = false;
    const finish = (code: number) => {
      if (done) return;
      done = true;
      io.input.destroy();
      socket.destroy();
      resolve(code);
    };
    const read = frameReader((type, payload) => {
      if (type === Frame.exit) return finish(payload[0] ?? 255);
      const sink = type === Frame.stderr ? io.err : io.out;
      if (!sink.write(Buffer.from(payload))) {
        socket.pause();
        sink.once("drain", () => socket.resume());
      }
    });
    socket.on("data", read);
    socket.on("close", () => {
      if (!done) io.err.write("av-zugang: the broker closed the connection\n");
      finish(255);
    });
    socket.on("error", () => undefined);
    if (reply.rest.length) read(reply.rest);
    socket.resume();
    if (interactive) {
      socket.write(frame(Frame.stdinEnd));
      return;
    }
    io.input.on("data", (chunk: Buffer) => {
      if (done || socket.write(frame(Frame.stdin, chunk))) return;
      io.input.pause();
      socket.once("drain", () => io.input.resume());
    });
    io.input.on("end", () => {
      if (!done) socket.write(frame(Frame.stdinEnd));
    });
    io.input.on("error", () => undefined);
  });
}
