import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { accessHint } from "../../../src/features/access/domain/access-hint.ts";
import { SecretGuard } from "@ancientvoid/contracts";
import { Broker } from "../../../../broker/src/broker.ts";
import { services } from "../../../../broker/src/services.ts";
import { BrokerLink } from "../../../src/features/access/infrastructure/broker-link.ts";
import { createServer } from "node:net";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "p97-link-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

it("zeigt ohne Vermittler genau die Zugangsdatei, mit ihm dessen Pfade, und fällt nie zurück (EPIC-P97 T97.10)", async () => {
  const path = join(dir, "alt.env");
  await writeFile(path, "ALT_PW=Zierquitte-4410\n", { mode: 0o600 });
  const file = new AccessFile({ path, guard: new SecretGuard() });
  file.start();
  const configDir = join(dir, "broker");
  const socket = join(dir, "control.sock");
  const logged: string[] = [];
  const link = new BrokerLink({ file, configDir, socket, pollMs: 20, log: (line) => logged.push(line) });
  await link.start();
  expect(link.state()).toEqual(file.state());
  expect(accessHint(link.state(), "hubctl")).toContain("secrets run");

  // Installiert, aber der Dienst antwortet nicht.
  const { mkdir } = await import("node:fs/promises");
  await mkdir(configDir);
  await link.refresh();
  expect(link.state()).toMatchObject({ path: join(configDir, "secrets.env"), names: ["ALT_PW"], agentsCanRead: true, broker: { reachable: false, rules: [], filePath: path, fileNames: ["ALT_PW"] } });
  expect(logged).toHaveLength(1);

  await writeFile(join(configDir, "secrets.env"), "NEU_KEY=Scheinquitte-9921\n");
  await writeFile(join(configDir, "rules.json"), JSON.stringify({ sudo: { wer: ["/usr/bin/id", "-u"] }, ssh: { kiste: { host: "kiste.example", user: "pflege", secret: "NEU_KEY" } } }));
  await writeFile(join(dir, "group"), "");
  const broker = new Broker({ configDir, socketPath: socket, allowUids: [process.getuid!()], services: services(), groupFile: join(dir, "group") });
  await broker.start();
  await expect.poll(() => link.state().broker?.reachable).toBe(true);
  const moved = link.state();
  expect(moved.names).toEqual(["ALT_PW", "NEU_KEY"]);
  // Solange die alte Datei Einträge hat, können Agenten etwas lesen.
  expect(moved.agentsCanRead).toBe(true);
  expect(moved.broker!.rules).toEqual([
    { kind: "ssh", name: "kiste", target: "pflege@kiste.example:22", ready: true },
    { kind: "sudo", name: "wer", target: "/usr/bin/id -u", ready: false },
  ]);
  const hint = accessHint(moved, "hubctl")!;
  expect(hint).toContain("av-zugang list");
  expect(hint).toContain(`--file ${path}`);
  expect(hint).toContain("sudo av-zugang-edit secrets");

  await writeFile(path, "");
  await expect.poll(() => link.state().agentsCanRead).toBe(false);
  expect(accessHint(link.state(), "hubctl")).not.toContain("secrets run");
  expect(JSON.stringify([link.state(), hint])).not.toMatch(/Zierquitte|Scheinquitte/);

  // EPIC-P124 T124.3/T124.4: die Eingabe-Origin des Vermittlers. Antwortet sie, ist der Chat der Weg.
  const entry = createServer();
  await new Promise<void>((resolve) => entry.listen(0, "127.0.0.1", resolve));
  const entryOrigin = `https://127.0.0.1:${(entry.address() as { port: number }).port}`;
  const seen: string[] = [];
  link.onRules((rules) => seen.push(rules.map((inForce) => inForce.name).join(",")));
  await writeFile(join(configDir, "entry.conf"), `AV_ENTRY_ORIGIN=${entryOrigin}\nAV_HUB_ORIGIN=https://hub.example.org\n`);
  await expect.poll(() => link.state().broker?.entry).toEqual({ origin: entryOrigin, ready: true });
  expect(accessHint(link.state(), "hubctl")).toContain("hubctl zugang vorschlagen");
  // Der Editor bleibt im Text — für alles, was kein API-Zugang ist.
  expect(accessHint(link.state(), "hubctl")).not.toContain("sudo av-zugang-edit secrets");
  expect(seen.join("|")).toContain("kiste,wer");
  await new Promise<void>((resolve) => entry.close(() => resolve()));
  await expect.poll(() => link.state().broker?.entry).toEqual({ origin: entryOrigin, ready: false });
  expect(accessHint(link.state(), "hubctl")).toContain("sudo av-zugang-edit secrets");
  await writeFile(join(configDir, "entry.conf"), "AV_ENTRY_ORIGIN=kaputt\n");
  await expect.poll(() => link.state().broker?.entry).toBeNull();
  expect(link.state().broker!.problems).toEqual([expect.stringContaining("entry.conf")]);

  await broker.stop();
  await expect.poll(() => link.state().broker?.reachable).toBe(false);
  // Der letzte Stand bleibt sichtbar, gilt aber nicht mehr als bereit oder geschützt.
  expect(link.state()).toMatchObject({ agentsCanRead: true, names: ["NEU_KEY"], broker: { rules: [{ ready: false }, { ready: false }] } });
  // Ohne Antwort des Vermittlers wird über die Eingabe-Origin nichts behauptet.
  expect(link.state().broker).not.toHaveProperty("entry");
  link.stop();
  file.stop();
});
