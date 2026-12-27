#!/usr/bin/env node
/** av-zugang — what an agent or a person calls to use the broker. */
import { homedir } from "node:os";
import { join } from "node:path";
import { finished } from "node:stream/promises";
import { brokerCheck, brokerList, DEFAULT_SOCKET, type BrokerList } from "./control-client.ts";
import { isTransfer, maskHook, masking, maskStream } from "./maske.ts";
import { checklist } from "./moving.ts";
import { runSsh } from "./ssh-client.ts";

const USAGE = `av-zugang — Zugänge nutzen, ohne sie zu sehen (EPIC-P97)

  av-zugang list                     Dienste, Namen, Probleme und Warnungen
  av-zugang check [name]             jede Regel gegen ihr Ziel ausprobieren
  av-zugang umzug [datei…]           alte Dateien: was ist schon im Vermittler belegt?
  av-zugang url <name>               lokale Adresse einer API- oder Datenbank-Regel
                                     psql "$(av-zugang url <name>)"
  av-zugang ssh <name|user@host> <befehl…>
                                     Befehl auf dem Rechner der Regel; auch für git und rsync:
                                     GIT_SSH_COMMAND="av-zugang ssh" git fetch
                                     rsync -e "av-zugang ssh" ordner/ user@host:ziel/
  av-zugang maske-hook               Claude-Code-Hook: Schlüssel in Tool-Ausgaben maskieren

AV_GEHEIMNISSE=sichtbar             nichts maskieren (lokale Modelle)
`;

function print(list: BrokerList): void {
  console.log(`Eintragen mit:  sudo av-zugang-edit secrets   (${list.secretsPath})`);
  console.log(`Regeln:         sudo av-zugang-edit rules     (${list.rulesPath})`);
  console.log(`Namen:          ${list.names.join(", ") || "keine"}`);
  const state = (ready: boolean) => (ready ? "bereit" : "nicht bereit");
  for (const s of list.http) console.log(`http      ${s.name}  ${s.url}  (${s.secret}, ${state(s.ready)}${list.device.includes(s.name) ? ", vom Gerät" : ""})`);
  for (const s of list.postgres) console.log(`postgres  ${s.name}  ${s.url}  (${s.secret}, ${state(s.ready)})`);
  for (const s of list.ssh) console.log(`ssh       ${s.name}  ${s.target}  (${state(s.ready)})`);
  for (const s of list.sudo) console.log(`sudo      ${s.name}  sudo -n ${s.command}  (${s.ready ? "gilt" : "gilt erst nach apply.sh"})`);
  for (const problem of list.problems) console.log(`Problem:  ${problem}`);
  for (const way of list.entry ? [list.entry, ...(list.entry.also ?? [])] : []) console.log(`Eingabe:  ${way.origin}  (${way.ready ? "antwortet" : "antwortet nicht"})`);
  if (list.warnings.includes("docker_group")) console.log("WARNUNG:  Ein zugelassenes Konto ist in der Gruppe docker. Damit ist es root und kann alles hier lesen.");
}

/** Text from the other machine loses what looks like a key; git and rsync pass untouched. */
async function ssh(socket: string, args: string[]): Promise<number> {
  const io = { input: process.stdin, out: process.stdout, err: process.stderr };
  if (!masking(process.env) || isTransfer(args)) return runSsh(socket, args, io);
  const [out, err] = [maskStream(), maskStream()];
  out.pipe(process.stdout, { end: false });
  err.pipe(process.stderr, { end: false });
  const code = await runSsh(socket, args, { ...io, out, err });
  out.end();
  err.end();
  await Promise.all([finished(out), finished(err)]);
  return code;
}

async function main(argv: string[]): Promise<number> {
  const socket = process.env.AV_ZUGANG_SOCKET ?? DEFAULT_SOCKET;
  const [command, ...args] = argv;
  if (command === "list") {
    print(await brokerList(socket));
    return 0;
  }
  if (command === "check") {
    const results = await brokerCheck(socket, args[0]);
    for (const r of results) console.log(`${r.ok === null ? "--  " : r.ok ? "OK  " : "FAIL"}  ${r.kind.padEnd(8)}  ${r.name}  ${r.detail}`);
    if (results.length === 0) console.log(args[0] === undefined ? "Noch keine Regeln." : `Keine Regel "${args[0]}".`);
    return results.some((r) => r.ok === false) || (args[0] !== undefined && results.length === 0) ? 1 : 0;
  }
  if (command === "umzug") {
    const home = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
    const files = args.length ? args : [join(home, "ancientvoid", "secrets.env")];
    const [list, results] = [await brokerList(socket), await brokerCheck(socket)];
    for (const line of await checklist(files, list, results)) console.log(line);
    return 0;
  }
  if (command === "url") {
    const list = await brokerList(socket);
    const rules = [...list.http, ...list.postgres];
    const found = rules.find((rule) => rule.name === args[0]);
    if (!found) {
      console.error(`Keine API- oder Datenbank-Regel "${args[0] ?? ""}". Vorhanden: ${rules.map((rule) => rule.name).join(", ") || "keine"}`);
      return 2;
    }
    console.log(found.url);
    return 0;
  }
  if (command === "ssh") return ssh(socket, args);
  if (command === "maske-hook") {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    const answer = maskHook(Buffer.concat(chunks).toString(), process.env);
    if (answer) console.log(JSON.stringify(answer));
    return 0;
  }
  console.log(USAGE);
  return command === undefined || command === "help" ? 0 : 2;
}

process.exitCode = await main(process.argv.slice(2)).catch((err: unknown) => {
  console.error(`Vermittler nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`);
  return 69;
});
