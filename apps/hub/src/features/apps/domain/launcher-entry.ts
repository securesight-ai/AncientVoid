import { DESKTOP_APP_ID, type DesktopApp } from "@ancientvoid/contracts";

/**
 * EPIC-P125 (ADR-0167): Auswertung der Starter-Einträge — dieselben Regeln wie der Starter von
 * Omarchy (`services/AppLibrary.qml` und `services/desktop-entries.sh`). Reine Funktionen: Dateien
 * kommen herein, die Liste geht heraus.
 */

/** Was der Starter an Umgebung sieht: Home und XDG, die Sprache der Sitzung, seine Ausblendungen. */
export interface LauncherEnv {
  home: string;
  /** `XDG_DATA_HOME`, ohne Angabe `$HOME/.local/share`. */
  dataHome: string;
  /** `XDG_DATA_DIRS`, ohne Angabe `/usr/local/share:/usr/share`. */
  dataDirs: readonly string[];
  /** Namen der laufenden Sitzung: `XDG_CURRENT_DESKTOP`, `XDG_SESSION_DESKTOP`, `DESKTOP_SESSION`. */
  desktops: readonly string[];
  /** Sprache aus `LC_ALL`, `LC_MESSAGES` oder `LANG`, etwa `de`; null ohne Angabe. */
  language: string | null;
  /** Kennungen, die der Starter ausblendet. */
  hides: readonly string[];
}

/** Eine gelesene `.desktop`-Datei mit ihrer Kennung. */
export interface LauncherFile {
  id: string;
  content: string;
}

/** Ein Eintrag des Starters; `exec` und `terminal` bleiben im Hub, der Vertrag trägt sie nicht. */
export interface LauncherApp extends DesktopApp {
  exec: string | null;
  terminal: boolean;
}

interface EntryFields {
  type: string | null;
  name: string | null;
  comment: string | null;
  icon: string | null;
  exec: string | null;
  terminal: boolean;
  hidden: boolean;
  noDisplay: boolean;
  onlyShowIn: string[];
  notShowIn: string[];
}

/** Die Verzeichnisse des Starters in seiner Reihenfolge; der Nix-Profil-Ordner nur, wo es ihn gibt. */
export function applicationDirs(env: LauncherEnv, exists: (path: string) => boolean): string[] {
  const dirs = [`${env.dataHome}/applications`, ...env.dataDirs.map((dir) => `${dir}/applications`)];
  const nix = `${env.home}/.nix-profile/share/applications`;
  if (exists(nix)) dirs.push(nix);
  return dirs;
}

/** Aus einem Pfad unter einem `applications`-Verzeichnis: ohne `.desktop`, `/` wird `-`. */
export function launcherId(relative: string): string {
  return relative.replace(/\.desktop$/, "").replaceAll("/", "-");
}

const unescape = (value: string): string =>
  value.replace(/\\(.)/g, (_, char: string) => ({ s: " ", t: "\t", n: "\n", r: "\r", "\\": "\\" })[char] ?? `\\${char}`);

/**
 * Die Gruppe `[Desktop Entry]` einer Datei. Sprachvarianten (`Name[de]`) gewinnen über den
 * Grundwert, wenn sie die Sprache der Sitzung treffen: Land vor Sprache.
 */
export function parseDesktopEntry(text: string, language: string | null): EntryFields | null {
  const plain = new Map<string, string>();
  const localized = new Map<string, { lang: string; country: string; text: string }[]>();
  let inEntry = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[") && line.endsWith("]")) {
      inEntry = line === "[Desktop Entry]";
      continue;
    }
    if (!inEntry || line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const value = unescape(line.slice(eq + 1));
    const key = line.slice(0, eq);
    const bracket = key.indexOf("[");
    if (bracket === -1) {
      plain.set(key, value);
      continue;
    }
    if (!key.endsWith("]")) continue;
    const tag = key.slice(bracket + 1, -1).split("@")[0] ?? "";
    const match = /^([A-Za-z]+)(?:[_-]([A-Za-z]+))?(?:\.[^_]*)?$/.exec(tag);
    if (!match) continue;
    const base = key.slice(0, bracket);
    const list = localized.get(base) ?? [];
    list.push({ lang: match[1]!.toLowerCase(), country: (match[2] ?? "").toLowerCase(), text: value });
    localized.set(base, list);
  }
  const pick = (key: string): string | null => {
    const best = (localized.get(key) ?? [])
      .filter((entry) => language !== null && entry.lang === language)
      .sort((a, b) => Number(b.country !== "") - Number(a.country !== ""))[0];
    return best?.text || plain.get(key) || null;
  };
  const flag = (key: string): boolean => (plain.get(key) ?? "").toLowerCase() === "true";
  const list = (key: string): string[] => (plain.get(key) ?? "").split(";").filter((item) => item !== "");
  return {
    type: plain.get("Type") ?? null,
    name: pick("Name"),
    comment: pick("Comment"),
    icon: pick("Icon"),
    exec: plain.get("Exec") ?? null,
    terminal: flag("Terminal"),
    hidden: flag("Hidden"),
    noDisplay: flag("NoDisplay"),
    onlyShowIn: list("OnlyShowIn"),
    notShowIn: list("NotShowIn"),
  };
}

/** `true`, wenn der Eintrag im Starter nicht auftaucht — dieselben vier Gründe wie bei ihm. */
function launcherHidden(entry: EntryFields, env: LauncherEnv): boolean {
  if (entry.hidden || entry.noDisplay) return true;
  if (entry.onlyShowIn.length > 0 && !entry.onlyShowIn.some((name) => env.desktops.includes(name))) return true;
  return entry.notShowIn.length > 0 && entry.notShowIn.some((name) => env.desktops.includes(name));
}

/** `Exec` in Worte: Anführungszeichen und der Rückstrich wie in der Spezifikation, Whitespace trennt. */
export function execWords(exec: string): string[] {
  const words: string[] = [];
  let word = "";
  let quote: "'" | '"' | null = null;
  let started = false;
  for (let i = 0; i < exec.length; i += 1) {
    const char = exec[i]!;
    if (quote === "'") {
      if (char === "'") quote = null;
      else word += char;
    } else if (char === "\\") {
      word += exec[i + 1] ?? "";
      i += 1;
      started = true;
    } else if (quote === '"') {
      if (char === '"') quote = null;
      else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started || word !== "") words.push(word);
      word = "";
      started = false;
    } else {
      word += char;
      started = true;
    }
  }
  if (started || word !== "") words.push(word);
  return words;
}

const WEBAPP = /(^|[\s"';])omarchy-launch-webapp([\s"';]|$)|omarchy-webapp-handler-|--app=/;

/** Der Startweg des Starters; `no-launcher`, wenn dieser Rechner keinen hat. */
export type LaunchArgv = string[] | "no-launcher";

/** Wie `AppLibrary.launch`: Terminal-Eintrag über `omarchy-launch-tui` mit `Exec` ohne Feldcodes, sonst `gtk-launch`. */
export function launchArgv(app: LauncherApp, commands: { uwsmApp: boolean; gtkLaunch: boolean; tui: boolean }): LaunchArgv {
  if (app.terminal && commands.tui && app.exec !== null) {
    return ["omarchy-launch-tui", ...execWords(app.exec).filter((word) => !/^%[a-zA-Z]$/.test(word))];
  }
  if (!commands.gtkLaunch) return "no-launcher";
  return commands.uwsmApp ? ["uwsm-app", "--", "gtk-launch", "--", `${app.id}.desktop`] : ["gtk-launch", app.id];
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * Die Liste des Starters: erste Fundstelle einer Kennung gewinnt, auch wenn sie leer oder
 * ausgeblendet ist; nur `Type=Application`; alphabetisch nach Namen.
 */
export function collectLauncherApps(files: readonly LauncherFile[], env: LauncherEnv): LauncherApp[] {
  const claimed = new Set<string>();
  const apps: LauncherApp[] = [];
  for (const file of files) {
    if (claimed.has(file.id) || !DESKTOP_APP_ID.test(file.id) || env.hides.includes(file.id)) {
      claimed.add(file.id);
      continue;
    }
    const entry = parseDesktopEntry(file.content, env.language);
    if (entry === null || entry.type !== "Application" || launcherHidden(entry, env)) {
      claimed.add(file.id);
      continue;
    }
    claimed.add(file.id);
    apps.push({
      id: file.id,
      name: entry.name ?? file.id,
      comment: entry.comment,
      icon: entry.icon,
      // Terminal vor Web-App: Der Startweg entscheidet sich an `Terminal=true` zuerst, wie beim Starter.
      kind: entry.terminal ? "terminal" : entry.exec !== null && WEBAPP.test(entry.exec) ? "webapp" : "app",
      exec: entry.exec,
      terminal: entry.terminal,
    });
  }
  return apps.sort((a, b) => byName.compare(a.name, b.name));
}

/** Den Teil eines Eintrags, den der Vertrag trägt: ohne `Exec`, ohne Terminal-Kennzeichen. */
export function toDesktopApp(app: LauncherApp): DesktopApp {
  return { id: app.id, name: app.name, comment: app.comment, icon: app.icon, kind: app.kind };
}
