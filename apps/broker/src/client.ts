#!/usr/bin/env node
/** av-zugang — what an agent or a person calls to use the broker. */
import { brokerList, DEFAULT_SOCKET, type BrokerList } from "./control-client.ts";

const USAGE = `av-zugang — Zugänge nutzen, ohne sie zu sehen (EPIC-P97)

  av-zugang list                     Dienste, Namen, Probleme und Warnungen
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
  for (const problem of list.problems) console.log(`Problem:  ${problem}`);
  if (list.warnings.includes("docker_group")) console.log("WARNUNG:  Ein zugelassenes Konto ist in der Gruppe docker. Damit ist es root und kann alles hier lesen.");
}

async function main(argv: string[]): Promise<number> {
  const socket = process.env.AV_ZUGANG_SOCKET ?? DEFAULT_SOCKET;
  const [command] = argv;
  if (command === "list") {
    print(await brokerList(socket));
    return 0;
  }
  console.log(USAGE);
  return command === undefined || command === "help" ? 0 : 2;
}

process.exitCode = await main(process.argv.slice(2)).catch((err: unknown) => {
  console.error(`Vermittler nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`);
  return 69;
});
