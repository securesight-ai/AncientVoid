import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { SecretGuard } from "@ancientvoid/contracts";
import { Broker } from "../../../../broker/src/broker.ts";
import { services } from "../../../../broker/src/services.ts";
import { accessHint } from "../../../src/features/access/domain/access-hint.ts";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { BrokerLink } from "../../../src/features/access/infrastructure/broker-link.ts";

/**
 * EPIC-P124 T124.3/T124.4: die Eingabe-Origin im Zustand, den der Hub vom Vermittler sieht. Antwortet sie,
 * nennt der Hinweis den Chat als Weg für einen fehlenden API-Zugang; sonst bleibt es beim Editor. Eigene
 * Datei: die eingefrorene Testdatei des Vermittler-Links bleibt unverändert (check:core-migration, Regel 6).
 */
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "p124-entry-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

it("Eingabe-Origin des Vermittlers: antwortet sie, ist der Chat der Weg; ohne, still oder falsch eingerichtet bleibt der Editor", async () => {
  const path = join(dir, "alt.env");
  await writeFile(path, "ALT_PW=Zierquitte-4410\n", { mode: 0o600 });
  const file = new AccessFile({ path, guard: new SecretGuard() });
  file.start();
  const configDir = join(dir, "broker");
  const socket = join(dir, "control.sock");
  await mkdir(configDir);
  await writeFile(join(configDir, "secrets.env"), "NEU_KEY=Scheinquitte-9921\n");
  await writeFile(join(configDir, "rules.json"), JSON.stringify({ sudo: { wer: ["/usr/bin/id", "-u"] }, ssh: { kiste: { host: "kiste.example", user: "pflege", secret: "NEU_KEY" } } }));
  await writeFile(join(dir, "group"), "");
  const broker = new Broker({ configDir, socketPath: socket, allowUids: [process.getuid!()], services: services(), groupFile: join(dir, "group") });
  await broker.start();
  const link = new BrokerLink({ file, configDir, socket, pollMs: 20 });
  const seen: string[] = [];
  link.onRules((rules) => seen.push(rules.map((rule) => rule.name).join(",")));
  await link.start();
  await expect.poll(() => link.state().broker?.reachable).toBe(true);

  // Ohne entry.conf gibt es keine Eingabe-Origin: der Editor ist der Weg.
  expect(link.state().broker?.entry).toBeFalsy();
  expect(accessHint(link.state(), "hubctl")).toContain("sudo av-zugang-edit secrets");

  const entry = createServer();
  await new Promise<void>((resolve) => entry.listen(0, "127.0.0.1", resolve));
  const entryOrigin = `https://127.0.0.1:${(entry.address() as { port: number }).port}`;
  try {
    await writeFile(join(configDir, "entry.conf"), `AV_ENTRY_ORIGIN=${entryOrigin}\nAV_HUB_ORIGIN=https://hub.example.org\n`);
    await expect.poll(() => link.state().broker?.entry).toEqual({ origin: entryOrigin, hubOrigin: "https://hub.example.org", ready: true });
    expect(accessHint(link.state(), "hubctl")).toContain("hubctl zugang vorschlagen");
    // Der Editor bleibt im Text — für alles, was kein API-Zugang ist.
    expect(accessHint(link.state(), "hubctl")).not.toContain("sudo av-zugang-edit secrets");
    expect(seen.join("|")).toContain("kiste,wer");
  } finally {
    await new Promise<void>((resolve) => entry.close(() => resolve()));
  }
  // Steht der Dienst still, bleibt die Origin bekannt — und der Editor ist wieder der Weg.
  await expect.poll(() => link.state().broker?.entry).toEqual({ origin: entryOrigin, hubOrigin: "https://hub.example.org", ready: false });
  expect(accessHint(link.state(), "hubctl")).toContain("sudo av-zugang-edit secrets");

  // Ein sinnloser Eintrag steht als Problem des Vermittlers, nicht als Origin.
  await writeFile(join(configDir, "entry.conf"), "AV_ENTRY_ORIGIN=kaputt\n");
  await expect.poll(() => link.state().broker?.entry).toBeFalsy();
  expect(link.state().broker!.problems).toEqual([expect.stringContaining("entry.conf")]);

  await broker.stop();
  await expect.poll(() => link.state().broker?.reachable).toBe(false);
  // Ohne Antwort des Vermittlers wird über die Eingabe-Origin nichts behauptet.
  expect(link.state().broker).not.toHaveProperty("entry");
  link.stop();
  file.stop();
});
