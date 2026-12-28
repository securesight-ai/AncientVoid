/**
 * EPIC-P106 T106.48 — Composition-Bindung für `access` (ADR-0146): Zugangsdatei, Vermittler
 * und Überwachung. Die Überwachung meldet über den Hafen `AccessNotify` in den Hub-Meldungsfeed
 * (notifications) und schreibt in die eine Hub-Datenbank der Composition.
 */
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  createAccessFeature,
  defaultAccessIo,
  type AccessFeature,
  type AccessInventorySource,
  type AccessNotify,
  type AccessProposalsSource,
  type AccessStateSource,
  type AccessWatchDb,
} from "../features/access/index.ts";
import { AccessNotices, type AccessNoticesOptions } from "../features/access/application/access-notices.ts";
import { AccessProposals } from "../features/access/application/access-proposals.ts";
import { AccessWatch } from "../features/access/application/access-watch.ts";
import { secretsFilePath } from "../features/access/application/secrets-path.ts";
import { accessHint, shellWord } from "../features/access/domain/access-hint.ts";
import { secretHold } from "../features/access/domain/secret-hold.ts";
import { AccessFile } from "../features/access/infrastructure/access-file.ts";
import { BrokerLink } from "../features/access/infrastructure/broker-link.ts";
import { scanAccess } from "../features/access/infrastructure/inventory-scan.ts";
import { brokerProbe } from "../features/access/infrastructure/proposal-probe.ts";
import { createSqliteAccessStore, createSqliteProposalStore } from "../features/access/infrastructure/sqlite-access-store.ts";
import type { SessionsOptions } from "../features/sessions/application/sessions-options.ts";

/** Was sessions von access braucht (`SessionCollaborators["access"]`). */
export const accessForSessions = { secretHold, accessHint, notices: (options: AccessNoticesOptions) => new AccessNotices(options) };

export interface AccessFileWiringDeps {
  secretsFile: string | undefined;
  broker: { configDir: string; socket: string };
  logWarn: (line: string) => void;
}

export interface AccessFileWiring {
  /** Die Zugangsdatei selbst. */
  file: AccessFile;
  /** Was Sitzungen und Routen sehen: mit installiertem Vermittler dessen Sicht (T97.10). */
  access: BrokerLink;
}

/** EPIC-P97 (ADR-0137): vor allem anderen lesen, damit schon die Recovery gespeicherte Werte schwärzt. */
export async function wireAccessFile(deps: AccessFileWiringDeps): Promise<AccessFileWiring> {
  const file = new AccessFile({ path: secretsFilePath(deps.secretsFile, process.env, defaultAccessIo().homedir()), log: deps.logWarn });
  file.start();
  const access = new BrokerLink({ file, ...deps.broker, log: deps.logWarn });
  await access.start();
  return { file, access };
}

export interface AccessWatchWiringDeps {
  config: { enabled: boolean; home?: string | undefined; roots: string[]; intervalMinutes: number };
  projectRoots: string[];
  db: AccessWatchDb;
  /** Die eigene Zugangsdatei wird nie gemeldet. */
  file: AccessStateSource;
  notify: AccessNotify;
  logWarn: (line: string) => void;
}

/** EPIC-P97 T97.4: neue env-Dateien, SSH-Hosts, Schlüssel und Tool-Logins bekommen je eine Meldung. */
export function wireAccessWatch(deps: AccessWatchWiringDeps): AccessWatch | undefined {
  if (!deps.config.enabled) return undefined;
  const { config } = deps;
  return new AccessWatch({
    store: createSqliteAccessStore(deps.db),
    scan: (signal) => scanAccess({ home: config.home ?? homedir(), roots: [...deps.projectRoots, ...config.roots], ignore: [deps.file.state().path], signal }),
    notify: deps.notify,
    intervalMs: config.intervalMinutes * 60_000,
    log: deps.logWarn,
  });
}

export interface AccessProposalsWiringDeps {
  db: AccessWatchDb;
  /** The broker's view: says whether the entry origin answers and which rules are in force. */
  broker: AccessStateSource;
  socket: string;
  logWarn: (line: string) => void;
}

/**
 * EPIC-P124 T124.4 (ADR-0166): the proposals for a new access. Their state is in the hub's database
 * (K7); the broker's answers tell when one is stored. How a session hears of it binds `wireSessions`.
 */
export function wireAccessProposals(deps: AccessProposalsWiringDeps): AccessProposals {
  return new AccessProposals({
    store: createSqliteProposalStore(deps.db),
    entryReady: () => deps.broker.state().broker?.entry?.ready === true,
    probe: brokerProbe(deps.socket),
    id: () => randomUUID(),
    log: deps.logWarn,
  });
}

export function wireAccess(deps: { file?: AccessStateSource | undefined; watch?: AccessInventorySource | undefined; proposals?: AccessProposalsSource | null | undefined; sessionExists?: (id: string) => boolean }): AccessFeature {
  return createAccessFeature({
    file: deps.file ?? null,
    watch: deps.watch ?? null,
    proposals: deps.proposals ?? null,
    sessionExists: deps.sessionExists ?? (() => false),
  });
}

/** Der Aufruf von hubctl, wie ein Agent auf diesem Rechner ihn eintippt. */
export const hubctlCommand = (): string => `${shellWord(process.execPath)} ${shellWord(fileURLToPath(new URL("../../../hubctl/src/cli.ts", import.meta.url)))}`;

/** What sessions get from access: the file, the hubctl command its hints name, and since T124.4 the proposals. */
export function sessionsAccess(file: AccessStateSource, proposals: NonNullable<SessionsOptions["access"]>["proposals"]): NonNullable<SessionsOptions["access"]> {
  return {
    file,
    command: hubctlCommand(),
    ...(proposals ? { proposals } : {}),
  };
}
