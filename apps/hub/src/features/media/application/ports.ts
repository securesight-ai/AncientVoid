// ADR-0146 (Regel 7): Spiegel der Plattform-Form — das Feature importiert nicht nach `core`,
// die Komposition reicht die echte Implementierung durch dieselbe Form ins Feature.
// EPIC-P112 T112.25: node:fs/crypto/child_process/net hinter MediaIo (infrastructure).

/** Minimale DB-Oberfläche (HubDatabase-kompatibel). */
export interface MediaDb {
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
  exec(sql: string): void;
}

interface MediaPforteGesuch {
  readonly endpoint: string;
  readonly inhaber: string;
  readonly warum: string;
  /** Erwartete Prompt-Größe; null = unbekannt (dann kein Budget-Block). */
  readonly promptToken: number | null;
  readonly maxToken: number | null;
}

/** Minimale Pforten-Oberfläche (inference/pforte-kompatibel, Muster: gatekeeper/ports). */
export interface MediaPforte {
  /** Zu welchem Pforten-Eintrag ein Modell/eine URL gehört (null = ungeöffnet). */
  schluessel(endpoint: string): string | null;
  /** Lässt `fn` nur auf einem freien Platz laufen; lehnt sichtbar ab, sonst nie. */
  durchlassen<T>(gesuch: MediaPforteGesuch & { priorität: "hintergrund" }, fn: () => Promise<T>): Promise<T>;
}

/** Minimale Einstellungs-Oberfläche (SettingsStore-kompatibel). */
export interface MediaSettings {
  gemini(): { apiKey: string; model: string } | undefined;
}

/** Doppelgang aus inference/pforte (Regel 7: kopieren statt `core`-Import): Hintergrundanfrage durch die Pforte. */
export function hintergrundAnfrage<T>(
  pforte: MediaPforte | undefined,
  modell: string | undefined,
  url: string,
  inhaber: string,
  warum: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!pforte) return fn();
  const endpoint = modell != null && pforte.schluessel(modell) != null ? modell : url;
  return pforte.durchlassen({ endpoint, inhaber, priorität: "hintergrund", warum, promptToken: null, maxToken: null }, fn);
}

/** Optionen für externe Programme (yt-dlp, ffmpeg, …) hinter MediaIo.runTool. */
export interface MediaToolOptions {
  signal?: AbortSignal | undefined;
  timeoutMs?: number;
  /** Every stdout/stderr line as it comes (progress). */
  onLine?: (line: string) => void;
  /** Collect stdout as bytes (e.g. raw pixels). */
  binary?: boolean;
  cwd?: string;
}

export type MediaToolResult = { stdout: string; stderr: string; bytes?: Buffer };

/**
 * Hafen für Job-Dateien, Upload-Stream und externe Tools —
 * application/presentation kennen nur diesen Griff; infrastructure bindet node:* (P112 T112.25).
 */
export interface MediaIo {
  randomHex(bytes: number): string;
  existsSync(path: string): boolean;
  mkdir(path: string, opts?: { recursive?: boolean; mode?: number }): Promise<void>;
  readdir(path: string): Promise<string[]>;
  readFileUtf8(path: string): Promise<string>;
  readFileBytes(path: string): Promise<Buffer>;
  writeFile(path: string, data: string | Uint8Array, opts?: { mode?: number }): Promise<void>;
  copyFile(src: string, dest: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  rm(path: string, opts?: { recursive?: boolean; force?: boolean }): Promise<void>;
  statSize(path: string): Promise<number>;
  /**
   * Schreibt den Request-Body auf Disk; Bytes über maxBytes werden gelesen und verworfen
   * (Response bleibt erhalten — siehe media.routes Upload).
   */
  pipeToFile(
    source: NodeJS.ReadableStream,
    path: string,
    opts: { mode?: number; maxBytes: number },
  ): Promise<{ bytes: number }>;
  /** 0 = kein IP, 4 = IPv4, 6 = IPv6 (node:net isIP). */
  isIP(host: string): 0 | 4 | 6;
  runTool(cmd: string, args: readonly string[], opts?: MediaToolOptions): Promise<MediaToolResult>;
}

/** Fachlicher Speicher der Medien-Aufträge: der Zustand liegt als JSON je Auftrag (T112.125). */
export interface MediaJobRepository {
  insert(id: string, createdAt: string, state: string): void;
  state(id: string): string | undefined;
  /** Neueste zuerst. */
  recentStates(limit: number): string[];
  /** Alle Aufträge, älteste zuerst. */
  allStates(): string[];
  saveState(id: string, state: string): void;
  remove(id: string): void;
}
