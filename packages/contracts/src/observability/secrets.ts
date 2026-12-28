/**
 * BUG-0320 / ADR-0136: nothing the hub writes to disk keeps a secret in clear
 * text. Detection is by shape (token formats, assignments, `… | sudo -S`) and,
 * for what a person types, by wording ("sudo pw ist …"). A password named that
 * way is remembered for this process, so later mentions without any hint are
 * caught too. Remembered values are never persisted.
 */
export const SECRET_MARK = "[entfernt]";

type Range = readonly [start: number, end: number];

/** Shapes that are secret wherever they stand. */
const TOKENS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----(?:[\s\S]{0,8000}?-----END [A-Z ]{0,30}PRIVATE KEY-----)?/dg,
  /\b(?<v>(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{36,})/dg,
  /\b(?<v>glpat-[A-Za-z0-9_-]{20,})/dg,
  /\b(?<v>sk-[A-Za-z0-9_-]{32,})/dg,
  /\b(?<v>sk-ant-[A-Za-z0-9_-]{20,})/dg,
  /\b(?<v>AKIA[0-9A-Z]{16})\b/dg,
  /\b(?<v>AIza[0-9A-Za-z_-]{35})/dg,
  /\b(?<v>xox[baprs]-[A-Za-z0-9-]{10,})/dg,
  /(?<![A-Za-z0-9_-])(?<v>eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/dg,
  /\bBearer\s+(?<v>[A-Za-z0-9._~+/=-]{16,})/dgi,
  // user:password@host in a URL
  /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^/\s:@'"]*:(?<v>[^/\s@'"$<{*[]{3,})@/dg,
  // NAME_TOKEN=value — upper-case variable names only, program code stays readable.
  /\b[A-Z0-9_]{0,60}(?:API_?KEY|SECRET|TOKEN)=\\?['"]?(?<v>[A-Za-z0-9._~+/=-]{12,})/dg,
];

/** A word start, also right after an escaped line break in a quoted string. */
const START = String.raw`(?:\b|(?<=\\[ntr]))`;
/** A literal value, not a variable, placeholder or substitution. */
const VALUE = String.raw`(?<v>[^\s'"\\|;&$<>(){}\x60%*[\]]{4,128})`;
const QUOTE = String.raw`(?:\\?['"])?`;
const SUDO_STDIN = String.raw`sudo\b[^\n|;&]{0,80}?\s(?:-[A-Za-z]*S[A-Za-z]*|--stdin)(?![A-Za-z-])`;

/** Commands that hand a password over. Their value is remembered. */
const COMMANDS: readonly RegExp[] = [
  // printf 'pw\n' | sudo -S   ·   echo pw | sudo -S
  new RegExp(String.raw`\b(?:printf|echo)\s+(?:-[neE]+\s+)?(?:${QUOTE}%s(?:\\+n)?${QUOTE}\s+)?${QUOTE}${VALUE}(?:\\+n[^'"|\n]{0,80}?)?${QUOTE}\s*\|\s*${SUDO_STDIN}`, "dg"),
  new RegExp(String.raw`\b${SUDO_STDIN}[^\n|;&]{0,120}?<<<\s*${QUOTE}${VALUE}`, "dg"),
  new RegExp(String.raw`\bsshpass\s+-p\s*${QUOTE}${VALUE}`, "dg"),
  new RegExp(String.raw`${START}[A-Z0-9_]{0,60}(?:PASSWORD|PASSWD|SUDO_PASS)=${QUOTE}${VALUE}`, "dg"),
];

const KEYWORD = String.raw`(?<![\p{L}\p{N}_])(?<kw>(?:(?:sudo|root)[\s_-]?)?(?:passwor[dt]|passwd|kennwort|pwd?)|sudo[\s_-]?pass)(?![\p{L}\p{N}_])`;
const OF = String.raw`(?:\s+(?:für|for|von|vom|des|der|on|of|auf)(?:\s+(?:den|dem|das|die|the))?\s+[\p{L}\p{N}_.-]+)?`;
const FILLER = String.raw`(?:\s+(?:temporär|vorübergehend|gerade|jetzt|nun|aktuell|derzeit|übrigens|kurz|mal|currently|temporarily|now|just))*`;
const TYPED = String.raw`(?:"(?<q>[^"\n]{4,128})"|'(?<s>[^'\n]{4,128})'|\x60(?<b>[^\x60\n]{4,128})\x60|(?<v>(?![$<%{*\[])[^\s'"\x60]{4,128}))`;

/** "Sudo pw ist temporär …", "Passwort: …" */
const NAMED = new RegExp(String.raw`${KEYWORD}${OF}(?:\s+(?:ist|is|lautet|wäre)(?![\p{L}])|\s*[:=])${FILLER}(?:\s*[:=])?\s*${TYPED}`, "dgiu");
/** "sudo pw abc123" — without a verb only for sudo and only for values that look like one. */
const SUDO_BARE = new RegExp(String.raw`(?<![\p{L}])(?:sudo|root)[\s_-]?(?:passwor[dt]|pass|pw|kennwort)\s+(?<v>(?=[^\s'"]*[\d!#$%&*+?@^~])[^\s'"]{4,128})`, "dgiu");

/** Words that follow "password is" in ordinary sentences. */
const ORDINARY = new Set(
  ("falsch richtig korrekt nicht kein keine leer abgelaufen gesetzt geändert ungültig unbekannt noch schon auch wird wurde sind eine einen einer mein dein unser sein ihre " +
    "erforderlich nötig notwendig falls immer wieder sicher unsicher gespeichert hinterlegt wrong incorrect correct required invalid needed expired empty changed " +
    "leider nämlich immer bereits dasselbe gleich dort hier dann sowieso vermutlich wahrscheinlich bekannt veraltet kaputt weg neu alt " +
    "your very still already missing unknown stored saved hidden masked redacted optional string null undefined none true false changeme example xxxx ****").split(" "),
);

const TRAILING = /[.,;:!?)\]}>]+$/u;
const ESCAPED_BREAK = /\\[ntr]$/;
const WORD = /[\p{L}\p{N}_]/u;
const SECRET_KEY = /^(?:password|passwd|sudo_?password|passwort|kennwort|client_?secret|api_?key|authorization)$/i;

interface Finding {
  pattern: RegExp;
  /** The whole match, e.g. `sudo pw ist …`. */
  context: string;
  value: string;
  end: number;
  quoted: boolean;
}

function findings(text: string, patterns: readonly RegExp[]): Finding[] {
  const found: Finding[] = [];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const groups = match.indices!.groups;
      const key = groups ? (["q", "s", "b", "v"] as const).find((k) => groups[k]) : undefined;
      const [start, end] = (key ? groups![key] : match.indices![0])!;
      const raw = text.slice(start, end);
      const value = pattern === NAMED || pattern === SUDO_BARE ? raw.replace(TRAILING, "") : raw;
      if (value.length < 4 || value === SECRET_MARK || ORDINARY.has(value.toLowerCase())) continue;
      found.push({ pattern, context: match[0], value, end: start + value.length, quoted: key !== undefined && key !== "v" });
    }
  }
  return found;
}

/** "password is X": X is a password if it is marked as one, looks like one, ends the clause, or concerns sudo. */
function clearlyNamed(text: string, found: Finding): boolean {
  const before = found.context.slice(0, found.context.lastIndexOf(found.value));
  if (found.quoted || /[:=]/.test(before) || /sudo|root/i.test(before)) return true;
  if (/[\d!#$%&*+?@^~]|\p{Ll}\p{Lu}/u.test(found.value)) return true;
  return /^[.,;:!?)\]]*\s*(?:$|\n|bitte\b|please\b)/i.test(text.slice(found.end));
}

function wholeWordAt(text: string, at: number, length: number): boolean {
  const end = at + length;
  const before = at === 0 || !WORD.test(text[at - 1]!) || ESCAPED_BREAK.test(text.slice(Math.max(0, at - 2), at));
  return before && (end === text.length || !WORD.test(text[end]!));
}

function wholeWord(text: string, value: string): boolean {
  for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + value.length)) {
    if (wholeWordAt(text, at, value.length)) return true;
  }
  return false;
}

const NAME_BY_PREFIX: readonly [RegExp, string][] = [
  [/^-----BEGIN/, "PRIVATE_KEY"],
  [/^(?:gh[pousr]_|github_pat_)/, "GITHUB_TOKEN"],
  [/^glpat-/, "GITLAB_TOKEN"],
  [/^sk-ant-/, "ANTHROPIC_API_KEY"],
  [/^sk-/, "OPENAI_API_KEY"],
  [/^AKIA/, "AWS_ACCESS_KEY_ID"],
  [/^AIza/, "GOOGLE_API_KEY"],
  [/^xox/, "SLACK_TOKEN"],
];

/** The entry name a found secret would get: its variable, its kind of key, or its use. */
function entryName(context: string, value: string): string {
  const variable = /([A-Z][A-Z0-9_]{2,80})=/.exec(context)?.[1];
  if (variable) return variable;
  const known = NAME_BY_PREFIX.find(([prefix]) => prefix.test(value))?.[1];
  if (known) return known;
  if (/sshpass/.test(context)) return "SSH_PASSWORD";
  if (/sudo|root/i.test(context)) return "SUDO_PASSWORD";
  if (/:\/\//.test(context)) return "URL_PASSWORD";
  if (/^Bearer/i.test(context) || /^eyJ/.test(value)) return "API_TOKEN";
  return "PASSWORT";
}

export interface RedactOptions {
  /** The text was typed by a person: also read passwords named in plain words. */
  fromUser?: boolean;
}

export class SecretGuard {
  private readonly known = new Set<string>();
  private readonly stored = new Set<string>();
  private readonly filed = new Map<string, string>();
  private stand = 0;

  /** Grows whenever this guard learns a value it did not know (ADR-0174): text
   * masked before that may hold the new secret and needs a second pass. */
  get generation(): number {
    return this.stand;
  }

  private learn(value: string): void {
    // Short or ordinary words would blank out half of every later text.
    if (value.length < 4 || ORDINARY.has(value.toLowerCase()) || this.known.has(value)) return;
    this.known.add(value);
    this.stand++;
  }

  /**
   * A value somebody stored as a secret: removed wherever it stands, also as it
   * looks inside JSON or a URL. Short ones only as whole words (EPIC-P97).
   */
  protect(value: string, name = "PASSWORT"): void {
    if (value.length < 4) return;
    const before = this.known.size + this.stored.size;
    for (const form of [value, JSON.stringify(value).slice(1, -1), encodeURIComponent(value)]) {
      this.filed.set(form, name);
      (form.length >= 8 ? this.stored : this.known).add(form);
    }
    if (this.known.size + this.stored.size !== before) this.stand++;
  }

  /**
   * Secrets in the text that nobody has stored yet, as entry names to suggest
   * (EPIC-P97). Never the value. `tokensOnly`: only shapes that are secret by
   * themselves, for output that also quotes program code.
   */
  unstored(text: string, options: RedactOptions & { tokensOnly?: boolean } = {}): string[] {
    const patterns = [...(options.tokensOnly ? [] : COMMANDS), ...(options.fromUser ? [NAMED, SUDO_BARE] : []), ...TOKENS];
    return [...new Set(findings(text, patterns).filter((f) => !this.filed.has(f.value)).map((f) => entryName(f.context, f.value)))];
  }

  /**
   * Entry names of the secrets a person is about to send (EPIC-P97 T97.3): what
   * is stored already, and what clearly is a password or key. Stricter than
   * redaction — a false alarm here stops somebody's message.
   */
  holds(text: string): string[] {
    const names = new Set<string>();
    for (const [form, name] of this.filed) {
      // Short stored values only as whole words, like redaction.
      if (form.length >= 8 ? text.includes(form) : wholeWord(text, form)) names.add(name);
    }
    for (const found of findings(text, [...COMMANDS, NAMED, SUDO_BARE, ...TOKENS])) {
      if (this.filed.has(found.value) || (found.pattern === NAMED && !clearlyNamed(text, found))) continue;
      names.add(entryName(found.context, found.value));
    }
    return [...names];
  }

  private ranges(text: string, options: RedactOptions): Range[] {
    const found: Range[] = [];
    const take = (pattern: RegExp, remember: boolean): void => {
      for (const match of text.matchAll(pattern)) {
        const groups = match.indices!.groups;
        const name = groups ? (["q", "s", "b", "v"] as const).find((key) => groups[key]) : undefined;
        const [start, matched] = (name ? groups![name] : match.indices![0])!;
        let value = text.slice(start, matched);
        // A sentence's punctuation is not part of the password.
        if (name === "v" && (pattern === NAMED || pattern === SUDO_BARE)) value = value.replace(TRAILING, "");
        if (value.length < 4 || value === SECRET_MARK || ORDINARY.has(value.toLowerCase())) continue;
        found.push([start, start + value.length]);
        if (remember) this.learn(value);
      }
    };
    for (const pattern of COMMANDS) take(pattern, true);
    if (options.fromUser) {
      take(NAMED, true);
      take(SUDO_BARE, true);
    }
    for (const pattern of TOKENS) take(pattern, false);
    for (const value of this.known) {
      for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + value.length)) {
        if (wholeWordAt(text, at, value.length)) found.push([at, at + value.length]);
      }
    }
    for (const value of this.stored) {
      for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + value.length)) found.push([at, at + value.length]);
    }
    found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged: [number, number][] = [];
    for (const [start, end] of found) {
      const last = merged[merged.length - 1];
      if (last && start <= last[1]) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
    }
    return merged;
  }

  private replace(text: string, options: RedactOptions, mark: (cut: string) => string): string {
    const ranges = this.ranges(text, options);
    if (ranges.length === 0) return text;
    let out = "";
    let done = 0;
    for (const [start, end] of ranges) {
      out += text.slice(done, start) + mark(text.slice(start, end));
      done = end;
    }
    return out + text.slice(done);
  }

  /** The text with every secret replaced by a visible mark. */
  redact(text: string, options: RedactOptions = {}): string {
    return this.replace(text, options, () => SECRET_MARK);
  }

  /** Same UTF-8 length, for bytes somebody reads by offset. */
  mask(text: string): string {
    return this.replace(text, {}, (cut) => "*".repeat(new TextEncoder().encode(cut).length));
  }

  /** Every string inside a JSON value; fields named like a password lose their whole value. */
  redactValue<T>(value: T, options: RedactOptions = {}): T {
    if (typeof value === "string") return this.redact(value, options) as T;
    if (Array.isArray(value)) return value.map((item: unknown) => this.redactValue(item, options)) as T;
    if (typeof value !== "object" || value === null) return value;
    // A Date and its like serialize themselves; walk what will be written.
    const json = (value as { toJSON?: () => unknown }).toJSON;
    if (typeof json === "function") return this.redactValue(json.call(value), options) as T;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        SECRET_KEY.test(key) && typeof item === "string" && item ? SECRET_MARK : this.redactValue(item, options),
      ]),
    ) as T;
  }
}

/** One memory per process: what one session learns protects every other one. */
export const secretGuard = new SecretGuard();
