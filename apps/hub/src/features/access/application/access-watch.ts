import { basename, dirname, join } from "node:path";
import type { AccessFinding, AccessFindingKind, AccessInventory, AccessWarning, NotificationDraft } from "@ancientvoid/contracts";
import type { ScanItem, ScanResult } from "../domain/inventory.ts";
import type { AccessNotify, AccessStore } from "./ports.ts";

/** More new places than this in one run become a single notification. */
const MAX_SINGLE = 5;
const KIND_LABEL: Record<AccessFindingKind, string> = { env_file: "Datei mit Zugängen", ssh_host: "SSH-Host", ssh_key: "Privater Schlüssel", auth_file: "Anmeldedatei" };

export interface AccessWatchOptions {
  store: AccessStore;
  scan: (signal: AbortSignal) => Promise<ScanResult>;
  notify: AccessNotify;
  intervalMs?: number;
  firstDelayMs?: number;
  now?: () => Date;
  log?: (message: string) => void;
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
    const scan = this.options.store.scan();
    const rows = this.options.store.presentItems();
    const findings = new Map<string, AccessFinding>();
    for (const row of rows) {
      const id = `${row.kind}\0${row.path}`;
      const finding = findings.get(id) ?? { kind: row.kind, path: row.path, names: [], mode: row.mode, warnings: row.warnings ? (row.warnings.split(",") as AccessWarning[]) : [], firstSeen: row.firstSeen };
      if (row.name) finding.names.push(row.name);
      if (row.firstSeen < finding.firstSeen) finding.firstSeen = row.firstSeen;
      findings.set(id, finding);
    }
    return {
      baselineAt: scan?.baselineAt ?? null,
      lastRunAt: scan?.lastRunAt ?? null,
      complete: scan?.complete ?? false,
      unreadable: scan?.unreadable ?? 0,
      findings: [...findings.values()],
    };
  }

  private async once(): Promise<void> {
    const result = await this.options.scan(this.abort.signal);
    if (this.abort.signal.aborted) return;
    const now = (this.options.now?.() ?? new Date()).toISOString();
    const store = this.options.store;
    const baseline = store.scan() === undefined;
    const known = new Set(store.knownIdentities().map(identity));
    const fresh = result.items.filter((item) => !known.has(identity(item)));
    store.recordRun(result.items, result.complete, result.unreadable, now);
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
