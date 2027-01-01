/**
 * EPIC-P97 T97.10 (ADR-0139): the hub's view when the access broker is
 * installed. The broker's file is then where values are entered; the old file
 * stays readable by agents until its entries are moved. An unreachable broker
 * is shown as such — nothing falls back to reading its values.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { brokerList, type BrokerList } from "@ancientvoid/broker/client";
import type { AccessBrokerRule, AccessState } from "@ancientvoid/contracts";

export interface BrokerLinkOptions {
  file: { state(): AccessState };
  configDir: string;
  socket: string;
  pollMs?: number;
  log?: (message: string) => void;
}

function rulesOf(list: BrokerList, reachable: boolean): AccessBrokerRule[] {
  const ready = (value: boolean) => reachable && value;
  return [
    ...list.http.map((r): AccessBrokerRule => ({ kind: "http", name: r.name, target: r.url, ready: ready(r.ready) })),
    ...list.postgres.map((r): AccessBrokerRule => ({ kind: "postgres", name: r.name, target: r.url, ready: ready(r.ready) })),
    ...list.ssh.map((r): AccessBrokerRule => ({ kind: "ssh", name: r.name, target: r.target, ready: ready(r.ready) })),
    ...list.sudo.map((r): AccessBrokerRule => ({ kind: "sudo", name: r.name, target: r.command, ready: ready(r.ready) })),
  ];
}

export class BrokerLink {
  private last: BrokerList | null = null;
  private reachable = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private asking: Promise<void> | undefined;
  private readonly options: BrokerLinkOptions;
  private rulesListener: ((rules: readonly AccessBrokerRule[]) => void) | undefined;

  constructor(options: BrokerLinkOptions) {
    this.options = options;
  }

  /** EPIC-P124 T124.4: what follows every answer of the broker — the rules in force while it answers. */
  onRules(listener: (rules: readonly AccessBrokerRule[]) => void): void {
    this.rulesListener = listener;
  }

  /** Asks once, so the first answer is already right, and keeps asking. */
  async start(): Promise<void> {
    await this.refresh();
    this.timer = setInterval(() => void this.refresh(), this.options.pollMs ?? 5_000);
    this.timer.unref?.();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  private installed(): boolean {
    return existsSync(this.options.configDir) || existsSync(this.options.socket);
  }

  refresh(): Promise<void> {
    this.asking ??= this.ask().finally(() => (this.asking = undefined));
    return this.asking;
  }

  private async ask(): Promise<void> {
    if (!this.installed()) {
      this.last = null;
      this.reachable = false;
      return;
    }
    try {
      this.last = await brokerList(this.options.socket, 2_000);
      this.reachable = true;
      this.rulesListener?.(rulesOf(this.last, true));
    } catch (err) {
      if (this.reachable || this.last === null) this.options.log?.(`access broker ${this.options.socket}: ${(err as NodeJS.ErrnoException).code ?? (err as Error).message}`);
      this.reachable = false;
    }
  }

  state(): AccessState {
    const file = this.options.file.state();
    if (!this.installed()) return file;
    const list = this.last;
    const dockerGroup = list?.warnings.includes("docker_group") ?? false;
    return {
      ...file,
      path: list?.secretsPath ?? join(this.options.configDir, "secrets.env"),
      names: [...new Set([...(list?.names ?? []), ...file.names])].sort(),
      // Without an answer, nothing is claimed to be protected.
      agentsCanRead: file.names.length > 0 || dockerGroup || !this.reachable,
      broker: {
        reachable: this.reachable,
        rulesPath: list?.rulesPath ?? join(this.options.configDir, "rules.json"),
        rules: list ? rulesOf(list, this.reachable) : [],
        problems: list?.problems ?? [],
        dockerGroup,
        filePath: file.path,
        fileNames: file.names,
        // EPIC-P124 T124.3: what the broker knows of the entry origin; nothing is claimed while it does not answer.
        ...(this.reachable && list ? { entry: list.entry ? { origin: list.entry.origin, hubOrigin: list.entry.hubOrigin, ready: list.entry.ready, ...(list.entry.also ? { also: list.entry.also } : {}) } : null } : {}),
      },
    };
  }
}
