import { basename, dirname, join } from "node:path";
import type { AccessFinding, AccessFindingKind, AccessInventory, AccessWarning } from "@ancientvoid/contracts";
import type { HubDatabase } from "../../platform/db.ts";
import type { NotificationDraft } from "../notifications/notifications.ts";
import type { ScanItem, ScanResult } from "./inventory-scan.ts";

/** More new places than this in one run become a single notification. */
const MAX_SINGLE = 5;
const KIND_LABEL: Record<AccessFindingKind, string> = { env_file: "Datei mit Zugängen", ssh_host: "SSH-Host", ssh_key: "Privater Schlüssel", auth_file: "Anmeldedatei" };

export interface AccessWatchOptions {
  db: HubDatabase;
  scan: (signal: AbortSignal) => Promise<ScanResult>;
  notify: (draft: NotificationDraft) => void;
  intervalMs?: number;
  firstDelayMs?: number;
  now?: () => Date;
  log?: (message: string) => void;
}

interface ItemRow {
  kind: AccessFindingKind;
  path: string;
  name: string;
  mode: string;
  warnings: string;
  first_seen: string;
}

/**
 * EPIC-P97 T97.4: remembers which accesses exist on this machine and tells the
 * person about each new one once. The first run only takes stock.
 */
export class AccessWatch {
  private readonly options: AccessWatchOptions;
  private readonly abort = new AbortController();
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | null = null;

  constructor(options: AccessWatchOptions) {
    this.options = options;
  }

  start(): void {
    const tick = () => void this.run().catch((err) => this.options.log?.(`access watch failed: ${err instanceof Error ? err.message : String(err)}`));
    this.timer = setTimeout(() => {
      tick();
      this.timer = setInterval(tick, this.options.intervalMs ?? 15 * 60_000);
      this.timer.unref();
    }, this.options.firstDelayMs ?? 5_000);
    this.timer.unref();
  }

  stop(): void {
    clearTimeout(this.timer);
    this.abort.abort();
  }

  /** One run; a call during a run waits for that run. */
  run(): Promise<void> {
    this.running ??= this.once().finally(() => (this.running = null));
    return this.running;
  }

  inventory(): AccessInventory {
    const scan = this.options.db.prepare("SELECT baseline_at, last_run_at, complete, unreadable FROM access_scans WHERE id = 1").get() as
      | { baseline_at: string; last_run_at: string; complete: number; unreadable: number }
      | undefined;
    const rows = this.options.db.prepare("SELECT kind, path, name, mode, warnings, first_seen FROM access_items WHERE present = 1 ORDER BY kind, path, name").all() as unknown as ItemRow[];
    const findings = new Map<string, AccessFinding>();
    for (const row of rows) {
      const id = `${row.kind}\0${row.path}`;
      const finding = findings.get(id) ?? { kind: row.kind, path: row.path, names: [], mode: row.mode, warnings: row.warnings ? (row.warnings.split(",") as AccessWarning[]) : [], firstSeen: row.first_seen };
      if (row.name) finding.names.push(row.name);
      if (row.first_seen < finding.firstSeen) finding.firstSeen = row.first_seen;
      findings.set(id, finding);
    }
    return {
      baselineAt: scan?.baseline_at ?? null,
      lastRunAt: scan?.last_run_at ?? null,
      complete: scan ? scan.complete === 1 : false,
      unreadable: scan?.unreadable ?? 0,
      findings: [...findings.values()],
    };
  }

  private async once(): Promise<void> {
    const result = await this.options.scan(this.abort.signal);
    if (this.abort.signal.aborted) return;
    const now = (this.options.now?.() ?? new Date()).toISOString();
    const db = this.options.db;
    const baseline = db.prepare("SELECT 1 FROM access_scans WHERE id = 1").get() === undefined;
    const known = new Set((db.prepare("SELECT kind, path, name FROM access_items").all() as unknown as ItemRow[]).map(identity));
    const fresh = result.items.filter((item) => !known.has(identity(item)));
    db.exec("BEGIN");
    try {
      // A complete run knows what is gone; a partial one must not forget anything.
      if (result.complete) db.exec("UPDATE access_items SET present = 0");
      const upsert = db.prepare(
        "INSERT INTO access_items (kind, path, name, mode, warnings, first_seen, present) VALUES (?, ?, ?, ?, ?, ?, 1) " +
          "ON CONFLICT (kind, path, name) DO UPDATE SET mode = excluded.mode, warnings = excluded.warnings, present = 1",
      );
      for (const item of result.items) upsert.run(item.kind, item.path, item.name, item.mode, item.warnings.join(","), now);
      db.prepare(
        "INSERT INTO access_scans (id, baseline_at, last_run_at, complete, unreadable) VALUES (1, ?, ?, ?, ?) " +
          "ON CONFLICT (id) DO UPDATE SET last_run_at = excluded.last_run_at, complete = excluded.complete, unreadable = excluded.unreadable",
      ).run(now, now, result.complete ? 1 : 0, result.unreadable);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    for (const draft of baseline ? [summary(result)] : news(fresh)) this.options.notify(draft);
  }
}

function identity(item: { kind: string; path: string; name: string }): string {
  return `${item.kind}\0${item.path}\0${item.name}`;
}

/** `directory/file`, enough to recognise a place in a title. */
function short(path: string): string {
  return join(basename(dirname(path)), basename(path));
}

function count(items: ScanItem[], kind: AccessFindingKind): number {
  return new Set(items.filter((item) => item.kind === kind).map((item) => (kind === "ssh_host" ? item.name : item.path))).size;
}

function summary(result: ScanResult): NotificationDraft {
  const files = count(result.items, "env_file") + count(result.items, "auth_file");
  const hosts = count(result.items, "ssh_host");
  const keys = count(result.items, "ssh_key");
  const warned = (warning: AccessWarning) => new Set(result.items.filter((item) => item.warnings.includes(warning)).map((item) => item.path)).size;
  return {
    level: "info",
    title: `Zugänge erfasst: ${files} Dateien, ${hosts} SSH-Hosts, ${keys} Schlüssel`,
    detail: `${warned("open_mode")} Dateien sind für andere Konten lesbar, ${warned("no_passphrase")} Schlüssel haben keine Passphrase. Neues wird ab jetzt gemeldet.${result.complete ? "" : " Der Lauf war unvollständig."}`,
    kind: "access.baseline",
    messageKey: "notification.access_baseline",
    params: { files, hosts, keys },
  };
}

function news(fresh: ScanItem[]): NotificationDraft[] {
  const places = new Map<string, ScanItem[]>();
  for (const item of fresh) {
    const id = `${item.kind}\0${item.path}${item.kind === "ssh_host" ? `\0${item.name}` : ""}`;
    places.set(id, [...(places.get(id) ?? []), item]);
  }
  const describe = (items: ScanItem[]): string => {
    const first = items[0]!;
    const names = items.map((item) => item.name).filter(Boolean);
    const warnings = [
      ...(first.warnings.includes("open_mode") ? [`Rechte ${first.mode}: für andere Konten lesbar`] : []),
      ...(first.warnings.includes("no_passphrase") ? ["ohne Passphrase"] : []),
    ];
    return [`${KIND_LABEL[first.kind]}: ${first.path}${names.length ? ` (${names.join(", ")})` : ""}`, ...warnings].join(" · ");
  };
  if (places.size > MAX_SINGLE) {
    const shown = [...places.values()].slice(0, MAX_SINGLE).map(describe).join("\n");
    return [{ level: "warning", title: `${places.size} neue Zugänge auf dem Rechner`, detail: `${shown}\n…`, kind: "access.found", messageKey: "notification.access_found_many", params: { count: places.size } }];
  }
  return [...places.values()].map((items) => {
    const what = items[0]!.kind === "ssh_host" ? items[0]!.name : short(items[0]!.path);
    return { level: "warning", title: `Neuer Zugang: ${what}`, detail: describe(items), kind: "access.found", messageKey: "notification.access_found", params: { what } };
  });
}
