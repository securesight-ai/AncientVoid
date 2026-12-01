#!/usr/bin/env node
/** av-zugang — what an agent or a person calls to use the broker. */
import { brokerList, DEFAULT_SOCKET, type BrokerList } from "./control-client.ts";
import { runSsh } from "./ssh-client.ts";

const USAGE = `av-zugang — Zugänge nutzen, ohne sie zu sehen (EPIC-P97)

  av-zugang list                     Dienste, Namen, Probleme und Warnungen
  av-zugang url <name>               lokale Adresse einer API- oder Datenbank-Regel
                                     psql "$(av-zugang url <name>)"
  av-zugang ssh <name|user@host> <befehl…>
                                     Befehl auf dem Rechner der Regel; auch für git und rsync:
                                     GIT_SSH_COMMAND="av-zugang ssh" git fetch
                                     rsync -e "av-zugang ssh" ordner/ user@host:ziel/
`;

function print(list: BrokerList): void {
  console.log(`Eintragen mit:  sudoedit ${list.secretsPath}`);
  console.log(`Regeln:         sudoedit ${list.rulesPath}`);
  console.log(`Namen:          ${list.names.join(", ") || "keine"}`);
  const state = (ready: boolean) => (ready ? "bereit" : "nicht bereit");
  for (const s of list.http) console.log(`http      ${s.name}  ${s.url}  (${s.secret}, ${state(s.ready)})`);
  for (const s of list.postgres) console.log(`postgres  ${s.name}  ${s.url}  (${s.secret}, ${state(s.ready)})`);
  for (const s of list.ssh) console.log(`ssh       ${s.name}  ${s.target}  (${state(s.ready)})`);
  for (const s of list.sudo) console.log(`sudo      ${s.name}  sudo -n ${s.command}`);
  if (list.sudo.length) console.log("          (sudo-Regeln gelten erst nach apply.sh)");
  for (const problem of list.problems) console.log(`Problem:  ${problem}`);
  if (list.warnings.includes("docker_group")) console.log("WARNUNG:  Ein zugelassenes Konto ist in der Gruppe docker. Damit ist es root und kann alles hier lesen.");
}

async function main(argv: string[]): Promise<number> {
  const socket = process.env.AV_ZUGANG_SOCKET ?? DEFAULT_SOCKET;
  const [command, ...args] = argv;
  if (command === "list") {
    print(await brokerList(socket));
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
  if (command === "ssh") return runSsh(socket, args, { input: process.stdin, out: process.stdout, err: process.stderr });
  console.log(USAGE);
  return command === undefined || command === "help" ? 0 : 2;
}

process.exitCode = await main(process.argv.slice(2)).catch((err: unknown) => {
  console.error(`Vermittler nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`);
  return 69;
});
