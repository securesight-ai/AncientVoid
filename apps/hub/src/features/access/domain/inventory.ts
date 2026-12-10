import type { AccessFindingKind, AccessWarning } from "@ancientvoid/contracts";

/**
 * EPIC-P97 T97.4: what the scan of this machine finds, and how file contents
 * are read for names and passphrases. Nothing but names leaves these rules.
 */
export interface ScanItem {
  kind: AccessFindingKind;
  path: string;
  /** Variable name or host alias; "" for a key or tool file. */
  name: string;
  mode: string;
  warnings: AccessWarning[];
}

export interface ScanResult {
  items: ScanItem[];
  /** False: a limit or a stop ended the run early. */
  complete: boolean;
  unreadable: number;
}

/** Variable names that name a credential. */
const CREDENTIAL_NAME = /PASS(?:WORD|WD|PHRASE)?|PWD|SECRET|TOKEN|API_?KEY|ACCESS_?KEY|_KEY(?![a-z])|CREDENTIAL|AUTH(?!OR)|DATABASE_URL|(?:^|_)DSN(?:_|$)|PRIVATE/i;
const HARMLESS_NAME = /^(?:OLD)?PWD$|BYPASS|COMPASS|PUBLIC|_(?:FILE|PATH|DIR|ENABLED|TIMEOUT|TTL|NAME|HOST|PORT|MODE|TYPE|LENGTH|EXPIRY|EXPIRES|EXPIRES_IN|ENDPOINT|METHOD)$/i;
const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*?)\s*$/;
const URL_WITH_PASSWORD = /^["']?[a-z][a-z0-9+.-]*:\/\/[^/\s:@]*:[^/\s@]+@/i;
const KEY_HEADER = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/;

/** Names of assignments that carry a credential and have a value. */
export function credentialNames(text: string): string[] {
  const names = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const match = ASSIGNMENT.exec(line);
    if (!match) continue;
    const [, name, value] = match as unknown as [string, string, string];
    if (value === "" || value === '""' || value === "''" || value.startsWith("$")) continue;
    if ((CREDENTIAL_NAME.test(name) && !HARMLESS_NAME.test(name)) || URL_WITH_PASSWORD.test(value)) names.add(name);
  }
  return [...names].sort();
}

/** null: not a private key; true: protected by a passphrase. */
export function keyHasPassphrase(text: string): boolean | null {
  if (!KEY_HEADER.test(text)) return null;
  if (text.includes("BEGIN ENCRYPTED PRIVATE KEY") || /^Proc-Type:\s*4,ENCRYPTED/m.test(text)) return true;
  const openssh = /-----BEGIN OPENSSH PRIVATE KEY-----([\s\S]*?)-----END/.exec(text);
  if (!openssh) return false;
  // "openssh-key-v1\0", then the cipher name as a length-prefixed string.
  const data = Buffer.from(openssh[1]!, "base64");
  if (data.length < 19) return false;
  const length = data.readUInt32BE(15);
  return data.subarray(19, 19 + Math.min(length, 64)).toString("latin1") !== "none";
}

/** Concrete aliases of `Host` lines, and the files an `Include` names. */
export function parseSshConfig(text: string): { hosts: string[]; includes: string[] } {
  const hosts: string[] = [];
  const includes: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(host|include)(?:\s*=\s*|\s+)(.+?)\s*$/i.exec(line);
    if (!match) continue;
    const words = match[2]!.split(/\s+/).map((word) => word.replace(/^"|"$/g, ""));
    if (match[1]!.toLowerCase() === "include") includes.push(...words);
    else hosts.push(...words.filter((word) => !/[*?!]/.test(word) && !word.startsWith("#")));
  }
  return { hosts, includes };
}
