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
