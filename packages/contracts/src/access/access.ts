import { z } from "zod";

/** EPIC-P97 / ADR-0137: the file a person writes secrets into. Only names and paths cross this boundary. */
export const accessPath = "/api/access";

/** T97.3: the hub holds a message containing a secret; this request header is the person's "send anyway". */
export const ALLOW_SECRETS_HEADER = "x-ancientvoid-allow-secrets";
/** Error code of a held request (HTTP 428). */
export const SECRET_HELD = "secret_held";
export interface SecretHold {
  /** The secrets file to enter the value into. */
  path: string;
  /** Entry names: the stored one, or a suggestion. */
  names: string[];
}

/** Die Antwort „nichts übergeben“: Pfad, Namen, Code und Text — nie der Wert (EPIC-P97 T97.3).
 *  EPIC-P106 T106.46: die Form liegt in contracts, weil `sessions` (Kern) und die
 *  approvals-Fläche (Hub) sie beide brauchen — kein Modul importiert sie aus dem anderen. */
export interface SecretHoldReport extends SecretHold {
  readonly code: string;
  readonly message: string;
}

export const AccessProblem = z.object({
  code: z.enum(["unreadable", "not_a_file", "too_large", "open_mode", "bad_line", "too_short"]),
  /** 1-based line of the file; the line itself is never repeated. */
  line: z.number().int().positive().optional(),
  name: z.string().optional(),
  /** File mode in octal, e.g. "644". */
  mode: z.string().optional(),
});
export type AccessProblem = z.infer<typeof AccessProblem>;

/** One thing the access broker can do (ADR-0139). */
export const AccessBrokerRule = z.object({
  kind: z.enum(["http", "postgres", "ssh", "sudo"]),
  name: z.string(),
  /** Local address, `user@host:port` or the command; never a value. */
  target: z.string(),
  ready: z.boolean(),
});
export type AccessBrokerRule = z.infer<typeof AccessBrokerRule>;

/** T97.10: present when the access broker is installed. */
export const AccessBroker = z.object({
  /** False: it does not answer; its accesses fail until it does. */
  reachable: z.boolean(),
  /** The file saying what each value may be used for. */
  rulesPath: z.string(),
  rules: z.array(AccessBrokerRule),
  problems: z.array(z.string()),
  /** The hub's account is in the docker group: it is root and can read everything. */
  dockerGroup: z.boolean(),
  /** The older file and the names still in it — agents can read those. */
  filePath: z.string(),
  fileNames: z.array(z.string()),
  /** EPIC-P124 T124.3: the entry origin when it is set up; `ready` when it answers. */
  entry: z
    .object({
      origin: z.string().min(1),
      hubOrigin: z.string().min(1).optional(),
      ready: z.boolean(),
      /** Further ways to the same machine; the app takes the one whose hub address it was opened with. */
      also: z.array(z.object({ origin: z.string().min(1), hubOrigin: z.string().min(1), ready: z.boolean() }).strict()).optional(),
    })
    .strict()
    .nullable()
    .optional(),
});
export type AccessBroker = z.infer<typeof AccessBroker>;

export const AccessState = z.object({
  /** Absolute path of the file to edit. */
  path: z.string(),
  /** Entry names that currently have a value. */
  names: z.array(z.string()),
  problems: z.array(AccessProblem),
  /** When the file was last read successfully; null: never. */
  readAt: z.string().nullable(),
  /** Whether agents can read at least one stored value (always without the broker). */
  agentsCanRead: z.boolean(),
  broker: AccessBroker.optional(),
});
export type AccessState = z.infer<typeof AccessState>;

/** T97.4: what the hub's watch found on the machine — names, paths and modes only. */
export const accessInventoryPath = "/api/access/inventory";
/** Runs the watch now and answers with the new inventory. */
export const accessScanPath = "/api/access/scan";
/** EPIC-P124 T124.4: the proposals the hub keeps — `GET` lists them, `POST` takes one from an agent. */
export const accessProposalsPath = "/api/access/proposals";
/** Where the person refuses a proposal; its card ends. */
export const accessProposalRejectPath = (id: string): string => `${accessProposalsPath}/${encodeURIComponent(id)}/reject`;
export const AccessFindingKind = z.enum(["env_file", "ssh_host", "ssh_key", "auth_file"]);
export type AccessFindingKind = z.infer<typeof AccessFindingKind>;
export const AccessWarning = z.enum(["open_mode", "no_passphrase"]);
export type AccessWarning = z.infer<typeof AccessWarning>;
export const AccessFinding = z.object({
  kind: AccessFindingKind,
  /** The file: the env or key file, or the SSH config naming the hosts. */
  path: z.string(),
  /** Variable names or host aliases; empty for key and tool files. */
  names: z.array(z.string()),
  mode: z.string(),
  warnings: z.array(AccessWarning),
  firstSeen: z.string(),
});
export type AccessFinding = z.infer<typeof AccessFinding>;
export const AccessInventory = z.object({
  /** First run; null: the watch has not finished a run yet. */
  baselineAt: z.string().nullable(),
  lastRunAt: z.string().nullable(),
  /** False: the last run stopped at a limit, so something may be missing. */
  complete: z.boolean(),
  /** Directories the last run could not read. */
  unreadable: z.number().int().nonnegative(),
  findings: z.array(AccessFinding),
});
export type AccessInventory = z.infer<typeof AccessInventory>;

export const sessionProposalPath = (id: string): string => `/api/sessions/${encodeURIComponent(id)}/access-proposal`;
