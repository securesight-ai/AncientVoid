import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  DEVICE_FRAME_MAX_BYTES,
  DEVICE_FRAME_MIN_INTERVAL_MS,
  DEVICE_INPUT_TIMEOUT_MS,
  DEVICE_INSTALL_TIMEOUT_MS,
  DEVICE_LOGCAT_DEFAULT_BYTES,
  DEVICE_LOGCAT_MAX_BYTES,
  DEVICE_STEP_TIMEOUT_MAX_MS,
  DEVICE_TEST_TOTAL_TIMEOUT_MS,
  DEVICE_TREE_MAX_BYTES
} from "@ancientvoid/contracts";
import type {
  DeviceAction,
  DeviceTestEnv,
  DeviceTestRun,
  DeviceTestStep,
  DeviceTestCase
} from "@ancientvoid/contracts";
import {
  adbGetpropArgv,
  adbInstallArgv,
  adbKeyArgv,
  adbLogcatArgv,
  adbOpenUrlArgv,
  adbPermissionArgv,
  adbRotateArgv,
  adbScreencapArgv,
  adbSwipeArgv,
  adbTapArgv,
  adbTextArgv,
  adbTreeArgv,
  adbWmSizeArgv,
  checkDeviceUrl,
  encodeInputText,
  parsePngSize,
  parseWmSize
} from "../domain/adb.ts";
import { DeviceError, maskDeviceLog } from "../domain/errors.ts";
import { DeviceEmulator } from "./device-emulator.ts";
import type { Instance } from "./device-models.ts";
import { clip, escapeXml, now } from "./device-models.ts";

/**
 * EPIC-P42 (ADR-0067): Android-Device-Dienst. AV-eigene Emulatoren werden mit Ownership-Marker (pid + argv +
 * Umgebungsvariable, Muster wie ServiceSupervisor) gestartet und adoptiert; nur nachweisbar eigene Prozesse werden
 * beendet. Eine Steuerungslease je Gerät mit monotoner Generation; Eingaben sind an Generation UND Geometrie-Version
 * gebunden (veraltete Frames treffen nie den falschen Punkt). Frames/Logs/Bäume sind Bytes mit Grenzen, nie Events
 * (K5). Der Zustand faltet aus dem Journal (K7); Eingaben werden nach Neustart nie wiederholt.
 */
export class DeviceService extends DeviceEmulator {
  // ---- Eingaben (T42.3) --------------------------------------------------------------------------------------------
  /** Eingabe ist an Lease-Generation UND Geometrie-Version gebunden: veraltete Bilder treffen nie falsche Punkte. */
  async act(input: { serial: string; generation: number; geometryVersion: number; action: DeviceAction }): Promise<{ serial: string; geometryVersion: number; seq: number }> {
    const inst = this.ownedReady(input.serial);
    this.requireLease(inst, input.generation);
    if (input.geometryVersion !== inst.geometryVersion) {
      throw new DeviceError("conflict", "Das Bild ist veraltet (Rotation/Neustart) — aktualisieren und mit dem neuen Bild erneut eingeben.");
    }
    await this.execAction(inst, input.action, DEVICE_INPUT_TIMEOUT_MS);
    inst.lastFrame = null; // nächster Frame-Poll holt frisch
    inst.seq += 1;
    return { serial: inst.serial, geometryVersion: inst.geometryVersion, seq: inst.seq };
  }

  protected async execAction(inst: Instance, action: DeviceAction, timeoutMs: number): Promise<void> {
    switch (action.type) {
      case "tap":
        await this.runAdbChecked(adbTapArgv(inst.serial, action.x, action.y), timeoutMs, "Tap");
        return;
      case "swipe":
        await this.runAdbChecked(adbSwipeArgv(inst.serial, action.x1, action.y1, action.x2, action.y2, action.durationMs), timeoutMs, "Swipe");
        return;
      case "text": {
        const enc = encodeInputText(action.text);
        if (!enc.ok) throw new DeviceError("blocked", enc.reason);
        await this.runAdbChecked(adbTextArgv(inst.serial, enc.encoded), timeoutMs, "Text");
        return;
      }
      case "key":
        await this.runAdbChecked(adbKeyArgv(inst.serial, action.key), timeoutMs, "Taste");
        return;
      case "rotate": {
        for (const argv of adbRotateArgv(inst.serial, action.orientation)) await this.runAdbChecked(argv, timeoutMs, "Rotation");
        inst.geometryVersion += 1; // alle offenen Bilder sind ab jetzt veraltet
        return;
      }
      case "openUrl": {
        const url = checkDeviceUrl(action.url);
        if (!url.ok) throw new DeviceError("blocked", url.reason);
        await this.runAdbChecked(adbOpenUrlArgv(inst.serial, url.url), timeoutMs, "URL öffnen");
        return;
      }
      case "permission":
        await this.runAdbChecked(adbPermissionArgv(inst.serial, action.package, action.permission, action.grant), timeoutMs, `Permission ${action.grant ? "erteilen" : "entziehen"}`);
        return;
    }
  }

  // ---- Frame (minimaler Bildpfad: PNG-Standbild, ADR-0067 §3) ------------------------------------------------------
  async frame(serial: string): Promise<{ data: Buffer; seq: number; width: number; height: number; geometryVersion: number } | null> {
    const inst = this.instances.get(serial);
    if (!inst || (inst.state !== "ready" && inst.state !== "booting")) return null;
    if (inst.lease) inst.lease.lastSeenAt = Date.now();
    if (inst.lastFrame && Date.now() - inst.lastFrame.at < DEVICE_FRAME_MIN_INTERVAL_MS) return { ...inst.lastFrame, data: inst.lastFrame.data };
    const out = await this.runAdb(adbScreencapArgv(serial), 15_000).catch(() => null);
    if (!out || out.code !== 0 || out.stdout.length === 0 || out.stdout.length > DEVICE_FRAME_MAX_BYTES) return inst.lastFrame ? { ...inst.lastFrame, data: inst.lastFrame.data } : null;
    const size = parsePngSize(out.stdout);
    if (!size) return inst.lastFrame ? { ...inst.lastFrame, data: inst.lastFrame.data } : null;
    inst.lastFrame = { at: Date.now(), seq: ++inst.seq, data: out.stdout, width: size.width, height: size.height, geometryVersion: inst.geometryVersion };
    return { ...inst.lastFrame, data: inst.lastFrame.data };
  }

  // ---- Logs / Accessibility-Baum (begrenzt, maskiert) ---------------------------------------------------------------
  async logs(serial: string, bytes = DEVICE_LOGCAT_DEFAULT_BYTES): Promise<{ text: string; truncated: boolean; at: string }> {
    this.ownedReady(serial);
    const cap = Math.min(Math.max(bytes, 1024), DEVICE_LOGCAT_MAX_BYTES);
    const lines = Math.max(50, Math.min(2_000, Math.round(cap / 80)));
    const out = await this.runAdbChecked(adbLogcatArgv(serial, lines), 15_000, "logcat");
    let text = maskDeviceLog(out.toString("utf8"));
    const truncated = text.length > cap;
    if (truncated) text = text.slice(-cap);
    return { text, truncated, at: now() };
  }

  async tree(serial: string): Promise<{ xml: string; truncated: boolean; at: string }> {
    this.ownedReady(serial);
    // uiautomator verweigert den ersten Dump nach Boot gern mit „could not get idle state“
    // (kein XML, Exit != 0 oder nur Meldungstext) — zweiter Versuch nach kurzer Pause ist
    // das übliche Beheben; erst danach failt der Baum laut.
    let last = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      const out = await this.runAdb(adbTreeArgv(serial), 25_000);
      last = out.stdout.toString("utf8");
      const start = last.indexOf("<?xml");
      const hierarchyStart = start === -1 ? last.indexOf("<hierarchy") : start;
      const end = last.lastIndexOf("</hierarchy>");
      if (hierarchyStart !== -1 && end !== -1) {
        let xml = last.slice(hierarchyStart, end + "</hierarchy>".length);
        const truncated = xml.length > DEVICE_TREE_MAX_BYTES;
        if (truncated) xml = xml.slice(0, DEVICE_TREE_MAX_BYTES);
        return { xml, truncated, at: now() };
      }
      if (out.code !== 0 && out.stderr.includes("not found")) break; // Gerät weg — Retries bringen nichts
      await new Promise((r) => setTimeout(r, 1_000));
    }
    throw new DeviceError("failed", `Accessibility-Baum nicht lesbar (uiautomator lieferte kein XML). ${clip(last, 120)}`);
  }

  // ---- APK-Installation (nur aus referenziertem Artefakt, T42.4) ---------------------------------------------------
  async installApk(serial: string, generation: number, apkPath: string, expectedSha256: string): Promise<{ serial: string; sha256: string; detail: string }> {
    const inst = this.ownedReady(serial);
    this.requireLease(inst, generation);
    if (!existsSync(apkPath)) throw new DeviceError("not_found", `Artefakt fehlt: ${apkPath}`);
    const hash = createHash("sha256").update(readFileSync(apkPath)).digest("hex");
    if (hash !== expectedSha256) throw new DeviceError("blocked", `Hash stimmt nicht überein (erwartet ${expectedSha256.slice(0, 12)}…, ist ${hash.slice(0, 12)}…) — nichts wurde installiert.`);
    const out = await this.runAdb(adbInstallArgv(serial, apkPath), DEVICE_INSTALL_TIMEOUT_MS);
    const tail = clip(out.stdout.toString("utf8").trim() || out.stderr.trim(), 300);
    if (out.code !== 0 || /Failure/i.test(tail)) throw new DeviceError("failed", `Installation fehlgeschlagen: ${tail}`);
    return { serial, sha256: hash, detail: tail || "Success" };
  }

  // ---- Testläufe (T42.4, registrierte Schritte) ----------------------------------------------------------------------
  protected testsFile(): string {
    return join(this.dataDir, "tests.jsonl");
  }

  protected journalTest(run: DeviceTestRun): void {
    appendFileSync(this.testsFile(), `${JSON.stringify(run)}\n`);
  }

  listTests(serial: string): DeviceTestRun[] {
    if (!existsSync(this.testsFile())) return [];
    const byId = new Map<string, DeviceTestRun>();
    for (const line of readFileSync(this.testsFile(), "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const run = JSON.parse(line) as DeviceTestRun;
        if (run.serial === serial || !serial) byId.set(run.id, run);
      } catch {
        // Zeile überspringen
      }
    }
    return [...byId.values()]
      .map((r) => (r.state === "running" && !this.tests.has(`${r.serial}:${r.id}`) ? { ...r, state: "unknown" as const, note: "Der Hub wurde während des Laufs beendet — Ergebnis unbekannt, nichts wird wiederholt." } : r))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 50);
  }

  /** Pfad für eingefrorene Tests (Regel 6); Routen nutzen artifactBytes. */
  artifactPath(_serial: string, runId: string): string | null {
    const file = join(this.dataDir, "artifacts", `${runId.replace(/[^\w-]/g, "_")}.png`);
    return existsSync(file) ? file : null;
  }

  artifactBytes(serial: string, runId: string): Buffer | null {
    const file = this.artifactPath(serial, runId);
    return file ? readFileSync(file) : null;
  }

  /** Startet den Lauf und kehrt mit `running` zurück; der Abschluss läuft im Hintergrund (Muster wie BrowserService). */
  async runTest(test: DeviceTestCase, sessionId: string | null): Promise<DeviceTestRun> {
    const inst = this.ownedReady(test.serial);
    if ([...this.tests.keys()].some((k) => k.startsWith(`${test.serial}:`))) throw new DeviceError("busy", "Auf diesem Gerät läuft schon ein Testlauf.");
    // Testlauf hält die Lease selbst: aktive Menschen-Lease blockiert (nie übernehmen).
    const lease = await this.acquireLease(test.serial, sessionId, `test:${test.name}`.slice(0, 120));
    const runId = randomUUID();
    const controller = new AbortController();
    this.tests.set(`${test.serial}:${runId}`, { controller });
    const env = await this.testEnv(inst);
    const run: DeviceTestRun = { id: runId, serial: test.serial, sessionId, name: test.name, state: "running", startedAt: now(), finishedAt: null, steps: [], env, artifact: null, note: null };
    this.journalTest(run);
    void this.executeTest(inst, run, test, lease.generation, controller)
      .catch(() => undefined)
      .finally(() => {
        this.tests.delete(`${test.serial}:${runId}`);
        this.releaseLease(test.serial, lease.generation, "Testlauf beendet");
      });
    return run;
  }

  abortTest(serial: string, runId: string): boolean {
    const t = this.tests.get(`${serial}:${runId}`);
    if (!t) return false;
    t.controller.abort();
    return true;
  }

  protected async testEnv(inst: Instance): Promise<DeviceTestEnv> {
    const api = await this.runAdb(adbGetpropArgv(inst.serial, "ro.build.version.sdk"), 8_000).catch(() => null);
    const fp = await this.runAdb(adbGetpropArgv(inst.serial, "ro.build.fingerprint"), 8_000).catch(() => null);
    const wm = await this.runAdb(adbWmSizeArgv(inst.serial), 8_000).catch(() => null);
    const size = wm && wm.code === 0 ? parseWmSize(wm.stdout.toString("utf8")) : null;
    const orientation = size ? (size.width >= size.height ? "landscape" : "portrait") : null;
    return {
      avdName: inst.avdName,
      apiVersion: api && api.code === 0 ? api.stdout.toString("utf8").replace(/[\r\n]/g, "").trim() || null : null,
      buildFingerprint: fp && fp.code === 0 ? fp.stdout.toString("utf8").replace(/[\r\n]/g, "").trim() || null : null,
      resolution: size,
      orientation,
      apkSha256: null,
    };
  }

  protected async executeTest(inst: Instance, run: DeviceTestRun, test: DeviceTestCase, generation: number, controller: AbortController): Promise<void> {
    const deadline = setTimeout(() => controller.abort("timeout"), DEVICE_TEST_TOTAL_TIMEOUT_MS);
    deadline.unref();
    const finish = async (state: DeviceTestRun["state"], note: string | null): Promise<void> => {
      let artifact: DeviceTestRun["artifact"] = null;
      const shot = await this.runAdb(adbScreencapArgv(inst.serial), 15_000).catch(() => null);
      if (shot && shot.code === 0 && shot.stdout.length > 0 && shot.stdout.length <= DEVICE_FRAME_MAX_BYTES) {
        const name = `${run.id}.png`;
        writeFileSync(join(this.dataDir, "artifacts", name), shot.stdout);
        artifact = { name, bytes: shot.stdout.length };
        this.pruneArtifacts();
      }
      this.journalTest({ ...run, state, finishedAt: now(), artifact, note });
    };
    try {
      for (let i = 0; i < test.steps.length; i++) {
        if (controller.signal.aborted) {
          await finish(controller.signal.reason === "timeout" ? "failed" : "aborted", controller.signal.reason === "timeout" ? "Gesamtzeit überschritten" : "Abgebrochen");
          return;
        }
        const step = test.steps[i]!;
        const res = await this.runStep(inst, step);
        run.steps.push({ index: i, type: step.type, ok: res === null, detail: res });
        if (res !== null) {
          await finish("failed", null);
          return;
        }
      }
      await finish("passed", null);
    } catch (err) {
      await finish("failed", clip(err instanceof Error ? err.message : String(err), 300)).catch(() => undefined);
    } finally {
      clearTimeout(deadline);
    }
  }

  protected async runStep(inst: Instance, step: DeviceTestStep): Promise<string | null> {
    const timeout = step.type === "wait" ? DEVICE_INPUT_TIMEOUT_MS : Math.min(step.timeoutMs ?? 8_000, DEVICE_STEP_TIMEOUT_MAX_MS);
    try {
      switch (step.type) {
        case "openUrl": {
          const url = checkDeviceUrl(step.url);
          if (!url.ok) return url.reason;
          await this.runAdbChecked(adbOpenUrlArgv(inst.serial, url.url), timeout, "URL öffnen");
          return null;
        }
        case "tap":
        case "swipe":
        case "text":
        case "key":
        case "rotate":
          await this.execAction(inst, step, timeout);
          return null;
        case "wait":
          await new Promise((r) => setTimeout(r, step.ms));
          return null;
        case "expectText": {
          const start = Date.now();
          while (Date.now() - start < (step.timeoutMs ?? 8_000)) {
            const tree = await this.tree(inst.serial).catch(() => null);
            if (tree && (tree.xml.includes(step.text) || tree.xml.includes(escapeXml(step.text)))) return null;
            await new Promise((r) => setTimeout(r, 1_000));
          }
          return `Text „${clip(step.text, 80)}“ nicht im Accessibility-Baum gefunden`;
        }
      }
    } catch (err) {
      if (err instanceof DeviceError) return err.message;
      return clip(err instanceof Error ? err.message : String(err), 300);
    }
  }

  protected pruneArtifacts(): void {
    const dir = join(this.dataDir, "artifacts");
    const files = readdirSync(dir).map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const old of files.slice(20)) unlinkSync(join(dir, old.f));
  }
}
