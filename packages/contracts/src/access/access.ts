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

export const AccessProblem = z.object({
  code: z.enum(["unreadable", "not_a_file", "too_large", "open_mode", "bad_line", "too_short"]),
  /** 1-based line of the file; the line itself is never repeated. */
  line: z.number().int().positive().optional(),
  name: z.string().optional(),
  /** File mode in octal, e.g. "644". */
  mode: z.string().optional(),
});
export type AccessProblem = z.infer<typeof AccessProblem>;

export const AccessState = z.object({
  /** Absolute path of the file to edit. */
  path: z.string(),
  /** Entry names that currently have a value. */
  names: z.array(z.string()),
  problems: z.array(AccessProblem),
  /** When the file was last read successfully; null: never. */
  readAt: z.string().nullable(),
  /** Stage 1: hub and agents share one account, so agents can read the file. */
  agentsCanRead: z.boolean(),
});
export type AccessState = z.infer<typeof AccessState>;

/** T97.4: what the hub's watch found on the machine — names, paths and modes only. */
export const accessInventoryPath = "/api/access/inventory";
/** Runs the watch now and answers with the new inventory. */
export const accessScanPath = "/api/access/scan";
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
