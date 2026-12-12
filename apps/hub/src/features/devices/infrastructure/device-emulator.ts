import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  DEVICE_EMU_STOP_GRACE_MS,
  DEVICE_OWNERSHIP_ENV
} from "@ancientvoid/contracts";
import type { AdbDeviceEntry } from "@ancientvoid/contracts";
import {
  adbBootCompletedArgv,
  adbDevicesArgv,
  adbEmuAvdNameArgv,
  emulatorArgv,
  isBootCompleted,
  parseAdbDevices
} from "../domain/adb.ts";
import { DeviceError } from "../domain/errors.ts";
import { DeviceRuntime } from "./device-runtime.ts";
import type { DeviceServiceOptions, Instance, JournalRecord } from "./device-models.ts";
import { now } from "./device-models.ts";

/**
 * Emulator-Lebenszyklus, Adoption (K7) und Steuerungslease (EPIC-P42).
 */
export abstract class DeviceEmulator extends DeviceRuntime {
  constructor(opts: DeviceServiceOptions) {
    super(opts);
    this.recover();
  }

  /** K7-Wiederanlauf: Eigentum nur mit Marker belegen; Lease-Zähler bleiben, aktive Lease NICHT wiederhergestellt
   * (Eingaben werden nie wiederholt; eine alte Generation ist danach nie wieder gültig). */
  protected recover(): void {
    const candidates = new Map<string, JournalRecord>();
    for (const rec of this.readJournal()) {
      if (rec.generation && rec.serial) this.generations.set(rec.serial, Math.max(this.generations.get(rec.serial) ?? 0, rec.generation));
      if (!rec.serial) continue;
      if (rec.t === "started") candidates.set(rec.serial, rec);
      else if (rec.t === "stopped") candidates.delete(rec.serial);
    }
    for (const [serial, rec] of candidates) {
      if (!rec.pid || !rec.marker || !rec.avdName || !rec.port) continue;
      void this.exec
        .ownedAlive(rec.pid, rec.marker)
        .then(async (owned) => {
          if (!owned) {
            this.journal({ t: "stopped", at: now(), serial, reason: "nach Neustart nicht nachweisbar eigen" });
            return;
          }
          const inst: Instance = {
            instanceId: rec.instanceId ?? randomUUID(),
            avdName: rec.avdName!,
            serial,
            port: rec.port!,
            pid: rec.pid!,
            argv: rec.argv ?? [],
            marker: rec.marker!,
            startedAt: rec.at,
            state: "unknown",
            generation: 0,
            geometryVersion: 1,
            seq: 0,
            lease: null,
            lastFrame: null,
            watcher: null,
            startedAtMs: Date.now(),
          };
          this.instances.set(serial, inst);
          await this.probeAdopted(inst).catch(() => undefined);
        })
        .catch(() => undefined);
    }
  }

  /** Adoptierter Emulator: online+gebootet → ready, sonst booting-Beobachtung neu aufsetzen. */
  protected async probeAdopted(inst: Instance): Promise<void> {
    const online = (await this.runAdb(adbDevicesArgv(), 8_000)).stdout.toString("utf8");
    const row = parseAdbDevices(online).find((d) => d.serial === inst.serial);
    if (!row || row.state !== "device") {
      inst.state = "booting";
      this.journal({ t: "state", at: now(), serial: inst.serial, state: "booting", reason: "adoptiert, adb noch nicht bereit" });
      this.watchBoot(inst);
      return;
    }
    const booted = await this.bootCompleted(inst.serial);
    inst.state = booted ? "ready" : "booting";
    this.journal({ t: "state", at: now(), serial: inst.serial, state: inst.state, reason: "adoptiert" });
    if (!booted) this.watchBoot(inst);
    this.startReaper();
  }

  // ---- Emulator-Lebenszyklus (T42.2) ------------------------------------------------------------------------------
  protected ownedCount(): number {
    return [...this.instances.values()].filter((i) => i.state !== "stopped").length;
  }

  protected async pickPort(): Promise<number> {
    const rows = await this.rawInventory();
    const taken = new Set([...rows.map((r) => r.serial), ...[...this.instances.values()].map((i) => i.serial)]);
    for (let port = 5554; port <= 5572; port += 2) if (!taken.has(`emulator-${port}`)) return port;
    throw new DeviceError("busy", "Kein freier Emulator-Port (5554–5572).");
  }

  /** Startet einen AV-eigenen Emulator. Der Start wird beobachtet (adb ready → boot completed); die Route kehrt
   * sofort mit `starting` zurück. Nur AV-gestartete Emulatoren stehen später unter AV-Steuerung. */
  async startEmulator(avdName: string, sessionId: string | null): Promise<AdbDeviceEntry> {
    this.requireCaps();
    const avds = await this.listAvds();
    const avd = avds.find((a) => a.name === avdName);
    if (!avd) throw new DeviceError("not_found", `AVD „${avdName}“ existiert im AVD-Home nicht.`);
    if (!avd.allowed) throw new DeviceError("blocked", `AVD „${avdName}“ steht nicht in der Allowlist (devices.avdAllowlist).`);
    const existing = [...this.instances.values()].find((i) => i.avdName === avdName && i.state !== "stopped");
    if (existing) return this.instanceEntry(existing);
    if (this.ownedCount() >= this.maxEmulators) throw new DeviceError("quota", `Höchstens ${this.maxEmulators} AV-eigene Emulatoren gleichzeitig (devices.maxEmulators).`);
    const port = await this.pickPort();
    const serial = `emulator-${port}`;
    const instanceId = randomUUID();
    const argv = emulatorArgv(this.emulatorPath!, avdName, port);
    const logFile = join(this.dataDir, `emulator-${instanceId}.log`);
    const { pid } = this.exec.spawnDetached(argv, { env: { ...this.runEnv(), [DEVICE_OWNERSHIP_ENV]: instanceId }, logFile });
    const inst: Instance = {
      instanceId,
      avdName,
      serial,
      port,
      pid,
      argv,
      marker: instanceId,
      startedAt: now(),
      state: "starting",
      generation: 0,
      geometryVersion: 1,
      seq: 0,
      lease: null,
      lastFrame: null,
      watcher: null,
      startedAtMs: Date.now(),
    };
    this.instances.set(serial, inst);
    this.inventoryCache = null; // der neue Emulator ist sofort sichtbar, nicht erst nach Cache-Ablauf
    this.journal({ t: "started", at: now(), serial, instanceId, avdName, pid, port, argv, marker: instanceId, sessionId });
    this.startReaper();
    this.watchBoot(inst);
    return this.instanceEntry(inst);
  }

  protected instanceEntry(inst: Instance): AdbDeviceEntry {
    return {
      serial: inst.serial,
      state: "device",
      rawState: "device",
      usb: false,
      product: null,
      model: null,
      transportId: null,
      owned: true,
      foreignEmulator: false,
      physical: false,
      instance: { instanceId: inst.instanceId, avdName: inst.avdName, pid: inst.pid, startedAt: inst.startedAt, state: inst.state },
    };
  }

  protected async bootCompleted(serial: string): Promise<boolean> {
    const out = await this.runAdb(adbBootCompletedArgv(serial), 8_000).catch(() => null);
    return Boolean(out && out.code === 0 && isBootCompleted(out.stdout.toString("utf8")));
  }

  /** Beobachtet adb-online → boot completed bis zur Frist; danach Stop mit Grund (fail loud). */
  protected watchBoot(inst: Instance): void {
    if (inst.watcher) return;
    inst.watcher = setInterval(() => {
      void (async () => {
        if (inst.state === "stopped" || inst.state === "stopping") return;
        if (Date.now() - inst.startedAtMs > this.bootTimeoutMs) {
          await this.stopEmulator(inst.serial, "Boot-Zeit überschritten").catch(() => undefined);
          return;
        }
        const rows = await this.rawInventory().catch(() => [] as AdbDeviceEntry[]);
        const row = rows.find((r) => r.serial === inst.serial);
        if (!row) return; // adb sieht ihn noch nicht — weiter warten
        if (row.state === "offline" || row.state === "unauthorized") return;
        // Eigentumszuordnung prüfen: der Emulator-Konsole ihren AVD-Namen entnehmen (nur Start- und Adopt-Pfad).
        if (inst.state === "starting") {
          const name = await this.runAdb(adbEmuAvdNameArgv(inst.serial), 8_000).catch(() => null);
          const consoleName = name && name.code === 0 ? name.stdout.toString("utf8").split("\n")[0]!.replace(/\r$/, "").trim() : "";
          if (consoleName && consoleName !== inst.avdName) {
            await this.stopEmulator(inst.serial, "Serial gehört einem anderen AVD — nicht unseres").catch(() => undefined);
            return;
          }
          inst.state = "booting";
          this.journal({ t: "state", at: now(), serial: inst.serial, state: "booting" });
        }
        if (inst.state === "booting" && (await this.bootCompleted(inst.serial))) {
          inst.state = "ready";
          this.journal({ t: "state", at: now(), serial: inst.serial, state: "ready" });
          this.clearWatcher(inst);
        }
      })().catch(() => undefined);
    }, this.watchIntervalMs);
    inst.watcher.unref();
  }

  protected clearWatcher(inst: Instance): void {
    if (inst.watcher) clearInterval(inst.watcher);
    inst.watcher = null;
  }

  /** Beendet nur nachweisbar eigene Emulatoren (SIGTERM → Frist → SIGKILL). Fremde/physical: blocked. */
  async stopEmulator(serial: string, reason = "vom Nutzer beendet"): Promise<{ serial: string; stopped: boolean }> {
    const inst = this.instances.get(serial);
    if (!inst) {
      // Stop-Entscheidung braucht aktuelles Inventar — der 1,5-s-Cache könnte ein fremdes Gerät verschweigen.
      const rows = await this.rawInventory(true);
      const row = rows.find((r) => r.serial === serial);
      if (row) throw new DeviceError("blocked", row.physical ? "Physische Geräte werden nie beendet (EPIC-P42 §2 Out)." : "Fremde Emulatoren werden nie beendet — nur AV-gestartete.");
      throw new DeviceError("not_found", `Kein Gerät mit Serial „${serial}“.`);
    }
    if (inst.state === "stopped") return { serial, stopped: true };
    this.clearWatcher(inst);
    inst.state = "stopping";
    this.journal({ t: "state", at: now(), serial, state: "stopping", reason });
    if (inst.lease) this.releaseLease(serial, inst.lease.generation, "Emulator wird beendet");
    await this.exec.kill(inst.pid, "SIGTERM");
    const graceStart = Date.now();
    while (Date.now() - graceStart < DEVICE_EMU_STOP_GRACE_MS) {
      if (await this.exec.exited(inst.pid)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!(await this.exec.exited(inst.pid)) && (await this.exec.ownedAlive(inst.pid, inst.marker).catch(() => false))) {
      await this.exec.kill(inst.pid, "SIGKILL");
      await new Promise((r) => setTimeout(r, 2_000));
    }
    inst.state = "stopped";
    this.journal({ t: "stopped", at: now(), serial, reason });
    this.instances.delete(serial);
    for (const key of [...this.tests.keys()]) if (key.startsWith(`${serial}:`)) this.tests.get(key)!.controller.abort();
    return { serial, stopped: true };
  }

  // ---- Lease (AC-P42-3) --------------------------------------------------------------------------------------------
  protected nextGeneration(serial: string): number {
    const g = (this.generations.get(serial) ?? 0) + 1;
    this.generations.set(serial, g);
    return g;
  }

  /** Eine aktive Steuerungslease je Gerät; Konflikte werden verweigert, nie übernommen. */
  async acquireLease(serial: string, sessionId: string | null, owner: string): Promise<{ serial: string; generation: number }> {
    const inst = this.ownedReady(serial);
    if (inst.lease && Date.now() - inst.lease.lastSeenAt < this.leaseIdleMs) {
      throw new DeviceError("busy", `Gerät ist von „${inst.lease.owner}“ belegt (Generation ${inst.lease.generation}) — Lease läuft erst nach ${Math.round(this.leaseIdleMs / 1000)} s Ruhe ab.`);
    }
    const generation = this.nextGeneration(serial);
    inst.lease = { sessionId, owner, generation, acquiredAt: now(), lastSeenAt: Date.now() };
    this.journal({ t: "lease", at: now(), serial, sessionId, owner, generation });
    this.startReaper();
    return { serial, generation };
  }

  releaseLease(serial: string, generation: number, reason = "freigegeben"): { serial: string; released: boolean } {
    const inst = this.instances.get(serial);
    if (!inst?.lease) return { serial, released: false };
    if (inst.lease.generation !== generation) throw new DeviceError("conflict", "Generation passt nicht — die Lease gehört jemand anderem oder ist abgelaufen.");
    inst.lease = null;
    this.journal({ t: "released", at: now(), serial, generation, reason });
    return { serial, released: true };
  }

  protected ownedReady(serial: string): Instance {
    const inst = this.instances.get(serial);
    if (!inst) {
      throw new DeviceError("not_found", `Kein AV-eigenes Gerät „${serial}“ — fremde/physical Geräte stehen außerhalb der Steuerung.`);
    }
    if (inst.state !== "ready") throw new DeviceError("busy", `Gerät ist nicht bereit (Zustand: ${inst.state}).`);
    return inst;
  }

  protected requireLease(inst: Instance, generation: number): void {
    if (!inst.lease) throw new DeviceError("conflict", "Keine aktive Lease — zuerst Lease holen (Eingaben ohne Lease sind ungebunden und werden verweigert).");
    if (inst.lease.generation !== generation) throw new DeviceError("conflict", "Generation passt nicht — Lease wurde neu vergeben. Neu holen und mit aktuellem Bild wiederholen.");
    inst.lease.lastSeenAt = Date.now();
  }

  // ---- Reaper: Lease-Ruhe, tote Emulatoren, tote Sessions -----------------------------------------------------------
  protected startReaper(): void {
    if (this.reaper) return;
    this.reaper = setInterval(() => {
      for (const inst of [...this.instances.values()]) {
        if (inst.state === "stopped") continue;
        if (inst.lease) {
          const idle = Date.now() - inst.lease.lastSeenAt;
          if (idle > this.leaseIdleMs) {
            this.releaseLease(inst.serial, inst.lease.generation, "Lease ruht (Stream getrennt)");
            continue;
          }
          if (inst.lease.sessionId && !this.isActive(inst.lease.sessionId)) {
            this.releaseLease(inst.serial, inst.lease.generation, "Session beendet");
            continue;
          }
        }
        void this.exec
          .exited(inst.pid)
          .then(async (gone) => {
            if (!gone) return;
            const stillOurs = await this.exec.ownedAlive(inst.pid, inst.marker).catch(() => false);
            if (stillOurs) return; // pid lebt unter anderem Nutzer? unklar — nichts töten
            this.clearWatcher(inst);
            inst.state = "stopped";
            this.journal({ t: "stopped", at: now(), serial: inst.serial, reason: "Emulator-Prozess beendet" });
            this.instances.delete(inst.serial);
            for (const key of [...this.tests.keys()]) if (key.startsWith(`${inst.serial}:`)) this.tests.get(key)!.controller.abort();
          })
          .catch(() => undefined);
      }
    }, this.reapIntervalMs);
    this.reaper.unref();
  }
}
