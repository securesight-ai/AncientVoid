/**
 * EPIC-P106 T106.48 — Composition-Bindung für `access` (ADR-0146): Zugangsdatei, Vermittler
 * und Überwachung. Die Überwachung meldet über den Hafen `AccessNotify` in den Hub-Meldungsfeed
 * (notifications) und schreibt in die eine Hub-Datenbank der Composition.
 */
import { homedir } from "node:os";
import {
  createAccessFeature,
  defaultAccessIo,
  type AccessFeature,
  type AccessInventorySource,
  type AccessNotify,
  type AccessStateSource,
  type AccessWatchDb,
} from "../features/access/index.ts";
import { AccessNotices, type AccessNoticesOptions } from "../features/access/application/access-notices.ts";
import { AccessWatch } from "../features/access/application/access-watch.ts";
import { secretsFilePath } from "../features/access/application/secrets-path.ts";
import { accessHint, shellWord } from "../features/access/domain/access-hint.ts";
import { secretHold } from "../features/access/domain/secret-hold.ts";
import { AccessFile } from "../features/access/infrastructure/access-file.ts";
import { BrokerLink } from "../features/access/infrastructure/broker-link.ts";
import { scanAccess } from "../features/access/infrastructure/inventory-scan.ts";
import { createSqliteAccessStore } from "../features/access/infrastructure/sqlite-access-store.ts";

export { shellWord };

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

export function wireAccess(deps: { file?: AccessStateSource | undefined; watch?: AccessInventorySource | undefined }): AccessFeature {
  return createAccessFeature({ file: deps.file ?? null, watch: deps.watch ?? null });
}
