import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, accessSync, constants as fsConstants } from "node:fs";
import { join } from "node:path";
import {
  DEVICE_MAX_EMULATORS,
  DEVICE_EMU_BOOT_TIMEOUT_MS,
  DEVICE_LEASE_IDLE_MS
} from "@ancientvoid/contracts";
import type {
  AdbDeviceEntry,
  AvdDescriptor,
  DeviceCapabilities,
  DeviceAvdCreateInput,
  DeviceImageList,
  DeviceStatus
} from "@ancientvoid/contracts";
import {
  adbDevicesArgv,
  parseAdbDevices,
  parseAvdConfigIni
} from "../domain/adb.ts";
import { DeviceSetup, readConfiguredSdkRoot } from "./device-setup.ts";
import { DeviceError } from "../domain/errors.ts";
import type { DeviceExec } from "../application/ports.ts";
import { NodeDeviceExec } from "./device-exec.ts";
import type { ActiveTest, DeviceServiceOptions, Instance, JournalRecord } from "./device-models.ts";
import { clip } from "./device-models.ts";

/**
 * Gemeinsamer Geräte-Zustand und Inventar (EPIC-P42 / ADR-0067).
 * Lebenszyklus, Lease und Steuerung liegen in den Subklassen.
 */
export abstract class DeviceRuntime {
  protected readonly dataDir: string;
  protected sdkRoot: string | null;
  protected readonly avdHome: string;
  protected readonly allowlist: string[];
  protected readonly maxEmulators: number;
  protected readonly isActive: (sessionId: string) => boolean;
  protected readonly exec: DeviceExec;
  protected readonly kvmPath: string;
  protected readonly watchIntervalMs: number;
  protected readonly bootTimeoutMs: number;
  protected readonly leaseIdleMs: number;
  protected readonly reapIntervalMs: number;
  protected adbPath: string | null;
  protected emulatorPath: string | null;
  /** JAVA_HOME des In-App-Setups (falls installiert) — avdmanager/sdkmanager brauchen es. */
  protected jdkHome: string | null = null;
  protected readonly instances = new Map<string, Instance>();
  protected readonly generations = new Map<string, number>();
  protected readonly tests = new Map<string, ActiveTest>(); // `${serial}:${runId}`
  protected reaper: NodeJS.Timeout | null = null;
  protected avdsCache: { at: number; avds: AvdDescriptor[] } | null = null;
  protected inventoryCache: { at: number; rows: AdbDeviceEntry[] } | null = null;
  /** In-App-Setup (2026-11-24): JDK/Tools/Lizenzen/Pakete aus der PWA heraus. */
  readonly setup: DeviceSetup;

  constructor(opts: DeviceServiceOptions) {
    this.dataDir = join(opts.dataDir, "devices");
    mkdirSync(join(this.dataDir, "artifacts"), { recursive: true });
    // K7: Config/env vorziehen; sonst gilt die SDK-Wurzel des letzten erfolgreichen In-App-Setups.
    this.sdkRoot = opts.sdkRoot ?? process.env.ANDROID_SDK_ROOT ?? process.env.ANDROID_HOME ?? readConfiguredSdkRoot(join(opts.dataDir, "devices"));
    this.avdHome = opts.avdHome ?? join(this.dataDir, "avd");
    mkdirSync(this.avdHome, { recursive: true });
    this.allowlist = opts.avdAllowlist ?? [];
    this.maxEmulators = Math.max(1, opts.maxEmulators ?? DEVICE_MAX_EMULATORS);
    this.isActive = opts.isActive ?? (() => true);
    this.exec = opts.exec ?? new NodeDeviceExec();
    this.kvmPath = opts.kvmPath ?? "/dev/kvm";
    this.watchIntervalMs = opts.watchIntervalMs ?? 3_000;
    this.bootTimeoutMs = opts.bootTimeoutMs ?? DEVICE_EMU_BOOT_TIMEOUT_MS;
    this.leaseIdleMs = opts.leaseIdleMs ?? DEVICE_LEASE_IDLE_MS;
    this.reapIntervalMs = opts.reapIntervalMs ?? 15_000;
    this.adbPath = this.sdkRoot ? join(this.sdkRoot, "platform-tools", "adb") : null;
    this.emulatorPath = this.sdkRoot ? join(this.sdkRoot, "emulator", "emulator") : null;
    this.setup = new DeviceSetup({
      dataDir: this.dataDir,
      exec: this.exec,
      ...(opts.setup?.jdkUrl ? { jdkUrl: opts.setup.jdkUrl } : {}),
      ...(opts.setup?.toolsUrl ? { toolsUrl: opts.setup.toolsUrl } : {}),
      ...(opts.setup?.packages ? { packages: opts.setup.packages } : {}),
      onReady: (sdkRoot, jdkHome) => this.applySdkRoot(sdkRoot, jdkHome),
    });
  }

  /** Nach erfolgreichem In-App-Setup übernimmt der Dienst die SDK-Wurzel (ohne Neustart). */
  protected applySdkRoot(sdkRoot: string, jdkHome: string | null): void {
    this.sdkRoot = sdkRoot;
    this.jdkHome = jdkHome;
    this.adbPath = join(sdkRoot, "platform-tools", "adb");
    this.emulatorPath = join(sdkRoot, "emulator", "emulator");
    this.avdsCache = null;
  }

  // ---- Journal (K7) -----------------------------------------------------------------------------------------------
  protected journalFile(): string {
    return join(this.dataDir, "devices.jsonl");
  }

  protected journal(rec: JournalRecord): void {
    appendFileSync(this.journalFile(), `${JSON.stringify(rec)}\n`);
  }

  protected readJournal(): JournalRecord[] {
    const file = this.journalFile();
    if (!existsSync(file)) return [];
    const out: JournalRecord[] = [];
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line) as JournalRecord);
      } catch {
        // beschädigte Zeile überspringen — Rest bleibt lesbar
      }
    }
    return out;
  }

  // ---- Fähigkeiten (T42.1) ----------------------------------------------------------------------------------------
  capabilities(): DeviceCapabilities {
    const reasons: string[] = [];
    const sdkRoot = this.sdkRoot;
    if (!sdkRoot) reasons.push("Kein Android-SDK konfiguriert — devices.sdkRoot setzen oder ANDROID_SDK_ROOT exportieren.");
    else if (!existsSync(sdkRoot)) reasons.push(`Android-SDK-Wurzel existiert nicht: ${sdkRoot}`);
    if (this.adbPath && !existsSync(this.adbPath)) reasons.push(`adb fehlt: ${this.adbPath}`);
    if (this.emulatorPath && !existsSync(this.emulatorPath)) reasons.push(`emulator fehlt: ${this.emulatorPath}`);
    let kvm: { available: boolean; reason: string | null };
    try {
      accessSync(this.kvmPath, fsConstants.R_OK | fsConstants.W_OK);
      kvm = { available: true, reason: null };
    } catch {
      kvm = { available: false, reason: `${this.kvmPath} fehlt oder ist nicht lesbar/schreibbar — Emulator ohne KVM ist nicht abnahmefähig.` };
      reasons.push(kvm.reason ?? "");
    }
    if (sdkRoot && existsSync(sdkRoot) && !this.adbPath) reasons.push("adb-Pfad nicht ableitbar.");
    return { ready: reasons.length === 0, sdkRoot, adbPath: this.adbPath, emulatorPath: this.emulatorPath, kvm, reasons };
  }

  protected requireCaps(): void {
    const caps = this.capabilities();
    if (!caps.ready) throw new DeviceError("unavailable", `Android-Testgeräte nicht verfügbar: ${caps.reasons.join(" ")}`);
  }

  protected runEnv(): Record<string, string> {
    return { ANDROID_SDK_ROOT: this.sdkRoot ?? "", ANDROID_AVD_HOME: this.avdHome };
  }

  protected async runAdb(argv: string[], timeoutMs: number): Promise<{ code: number; stdout: Buffer; stderr: string }> {
    if (!this.adbPath) throw new DeviceError("unavailable", "adb nicht verfügbar (SDK-Wurzel fehlt).");
    return this.exec.run([this.adbPath, ...argv], { timeoutMs, env: this.runEnv() });
  }

  protected async runAdbChecked(argv: string[], timeoutMs: number, what: string): Promise<Buffer> {
    const res = await this.runAdb(argv, timeoutMs);
    if (res.code !== 0) throw new DeviceError("failed", `${what} fehlgeschlagen: ${clip(res.stderr.trim() || `Exit ${res.code}`, 300)}`);
    return res.stdout;
  }

  // ---- Inventar / AVDs --------------------------------------------------------------------------------------------
  protected async rawInventory(fresh = false): Promise<AdbDeviceEntry[]> {
    if (!this.adbPath) return [];
    if (!fresh && this.inventoryCache && Date.now() - this.inventoryCache.at < 1_500) return this.inventoryCache.rows;
    const res = await this.runAdb(adbDevicesArgv(), 10_000).catch(() => null);
    if (!res || res.code !== 0) return []; // capabilities nennt den Grund; Inventar bleibt ehrlich leer
    const rows = parseAdbDevices(res.stdout.toString("utf8")).map((d) => {
      const inst = this.instances.get(d.serial);
      const owned = Boolean(inst);
      return {
        serial: d.serial,
        state: d.state,
        rawState: d.rawState,
        usb: d.usb,
        product: d.product,
        model: d.model,
        transportId: d.transportId,
        owned,
        foreignEmulator: !owned && d.serial.startsWith("emulator-"),
        physical: !owned && !d.serial.startsWith("emulator-"),
        instance: inst
          ? { instanceId: inst.instanceId, avdName: inst.avdName, pid: inst.pid, startedAt: inst.startedAt, state: inst.state }
          : null,
      } satisfies AdbDeviceEntry;
    });
    this.inventoryCache = { at: Date.now(), rows };
    return rows;
  }

  async listAvds(): Promise<AvdDescriptor[]> {
    if (!this.emulatorPath) return [];
    if (this.avdsCache && Date.now() - this.avdsCache.at < 30_000) return this.avdsCache.avds;
    const res = await this.exec.run([this.emulatorPath, "-list-avds"], { timeoutMs: 10_000, env: this.runEnv() }).catch(() => null);
    if (!res || res.code !== 0) return [];
    const names = res.stdout.toString("utf8").split("\n").map((l) => l.replace(/\r$/, "").trim()).filter((l) => l.length > 0 && l.length <= 64);
    const avds = names.map((name) => {
      const iniText = existsSync(join(this.avdHome, `${name}.avd`, "config.ini")) ? readFileSync(join(this.avdHome, `${name}.avd`, "config.ini"), "utf8") : "";
      const ini = parseAvdConfigIni(iniText);
      return { name, ...ini, allowed: this.allowlist.length === 0 || this.allowlist.includes(name) } satisfies AvdDescriptor;
    });
    this.avdsCache = { at: Date.now(), avds };
    return avds;
  }

  /** Installierte System-Images als sdkmanager-IDs (`system-images;<api>;<tag>;<abi>`). */
  listImages(): DeviceImageList {
    if (!this.sdkRoot) return { images: [] };
    const root = join(this.sdkRoot, "system-images");
    if (!existsSync(root)) return { images: [] };
    const images: string[] = [];
    for (const api of readdirSync(root, { withFileTypes: true })) {
      if (!api.isDirectory()) continue;
      for (const tag of readdirSync(join(root, api.name), { withFileTypes: true })) {
        if (!tag.isDirectory()) continue;
        for (const abi of readdirSync(join(root, api.name, tag.name), { withFileTypes: true })) {
          if (abi.isDirectory()) images.push(`system-images;${api.name};${tag.name};${abi.name}`);
        }
      }
    }
    return { images };
  }

  /** Neuer AVD aus der PWA — feste avdmanager-argv-Vorlage, `no` auf die Hardware-Profil-Rückfrage. */
  async createAvd(input: DeviceAvdCreateInput): Promise<AvdDescriptor> {
    this.requireCaps();
    const avdmanager = join(this.sdkRoot!, "cmdline-tools", "latest", "bin", "avdmanager");
    if (!existsSync(avdmanager)) throw new DeviceError("unavailable", `avdmanager fehlt: ${avdmanager}`);
    const existing = (await this.listAvds()).find((a) => a.name === input.name);
    if (existing) throw new DeviceError("conflict", `AVD „${input.name}“ existiert bereits.`);
    const env = this.jdkHome ? { ...this.runEnv(), JAVA_HOME: this.jdkHome, PATH: `${join(this.jdkHome, "bin")}:${process.env.PATH ?? ""}` } : this.runEnv();
    const res = await this.exec.run([avdmanager, "create", "avd", "-n", input.name, "-k", input.image, "--device", input.profile], { timeoutMs: 120_000, env, stdin: "no\n" });
    if (res.code !== 0) throw new DeviceError("failed", `AVD-Anlage fehlgeschlagen: ${clip(res.stderr.trim() || res.stdout.toString("utf8"), 400)}`);
    this.avdsCache = null;
    const created = (await this.listAvds()).find((a) => a.name === input.name);
    if (!created) throw new DeviceError("failed", `avdmanager meldete Erfolg, aber „${input.name}“ ist nicht gelistet — Zustand prüfen.`);
    return created;
  }

  async status(): Promise<DeviceStatus> {
    return {
      capabilities: this.capabilities(),
      devices: await this.rawInventory(),
      avds: await this.listAvds(),
      leases: [...this.instances.values()]
        .filter((i) => i.lease)
        .map((i) => ({ serial: i.serial, sessionId: i.lease!.sessionId, owner: i.lease!.owner, generation: i.lease!.generation, acquiredAt: i.lease!.acquiredAt, lastSeenAt: new Date(i.lease!.lastSeenAt).toISOString() })),
    };
  }

  /** Testnähe: Zugriff auf Instanzen für Assertions. */
  instanceCount(): number {
    return this.instances.size;
  }
}
