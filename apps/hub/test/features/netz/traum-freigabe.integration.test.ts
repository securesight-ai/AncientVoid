/**
 * EPIC-P110 T110.12: vom Befund bis zur Ausführung mit der echten Freigabe-Warteschlange — der Traumlauf fragt,
 * der Mensch sagt Ja, `ssd-refresh.sh` schreibt die Datei neu.
 */
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProcessRunner } from "@ancientvoid/workers";
import { afterEach, describe, expect, it } from "vitest";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { wireApprovals } from "../../../src/composition/approvals.ts";
import { HubConfig } from "../../../src/composition/config.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { wireNetz } from "../../../src/composition/netz.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { createNetzAbzugSammler } from "../../../src/features/netz/application/sammler.ts";
import { leseraten } from "../../../src/features/netz/infrastructure/abzug.ts";
import { createSqliteNetzStore } from "../../../src/features/netz/infrastructure/sqlite-netz-store.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { createSessionManager } from "../../support/session-manager.ts";

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

describe.skipIf(process.platform !== "linux")("Traumlauf mit echter Freigabe (T110.12)", () => {
  it("der Lauf legt netz.fix an; nach der Freigabe über die Route ist die Datei neu geschrieben und protokolliert", async () => {
    const dir = await mkdtemp(join(tmpdir(), "netz-traum-"));
    cleanup.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
    const datei = join(dir, "modell.gguf");
    await writeFile(datei, "gewichte");

    const db = new HubDatabase(":memory:");
    cleanup.push(() => db.close());
    const config = HubConfig.parse({ netz: { traum: { stunde: 0 } } });
    const ich = "ich";
    // Zwei Messungen an zwei Tagen: erst schnell, dann zweimal langsam.
    const messung = db.prepare("INSERT INTO netz_leserate (host, pfad, ts, mtime_ms, bytes, mount, bytes_pro_sek) VALUES (?, ?, ?, 1, 8, '/', ?)");
    for (const [tage, rate] of [[3, 5_800_000_000], [2, 2_300_000_000], [1, 2_300_000_000]] as const) messung.run(ich, datei, Date.now() - tage * 86_400_000 + 3_600_000, rate);

    const warteschlange = wireApprovals({ db });
    const sammler = createNetzAbzugSammler({ store: createSqliteNetzStore(db), quellen: [], soll: { stand: "", hosts: [], backups: [], dienste: [] }, now: Date.now, leseraten, logger: { warn: () => undefined } });
    const netz = wireNetz({
      config: { ...config, hostId: ich },
      hostMetrics: null,
      db,
      sammler: { abzug: sammler, restic: null },
      peers: null,
      soll: { stand: "2026-12-28", hosts: [{ id: ich, label: ich }], backups: [], dienste: [] },
      warteschlange: { ...warteschlange, logger: { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined } as never },
    });

    const tokens = new TokenService(db);
    const sessions = createSessionManager({ db, events: new EventStore(dir), adapters: new AdapterRegistry(), workers: new ProcessRunner() });
    const app = await createHubApp(hubAppDeps({ db, session: sessions, tokens, registry: new AdapterRegistry(), auth: { tokens, enforceTailnetIdentity: false }, netz, approvals: warteschlange.approvals, operations: warteschlange.operations }));
    cleanup.push(async () => {
      await sessions.shutdown();
      await app.close();
    });
    const headers = { authorization: `Bearer ${tokens.issue("mensch").token}` };

    await netz.traumLauf!.tick();
    const [freigabe] = warteschlange.approvals.list("pending");
    expect(freigabe).toMatchObject({ action: "netz.fix", class: "write", sessionId: expect.stringMatching(/^traum-/) });
    const vorher = (await stat(datei)).ino;

    const res = await app.inject({ method: "POST", url: `/api/approvals/${freigabe!.id}/decide`, headers, payload: { decision: "approve" } });
    expect(res.statusCode).toBe(200);
    await netz.traumLauf!.abwarten();
    expect((await stat(datei)).ino).not.toBe(vorher);
    expect(warteschlange.operations.get(freigabe!.id)?.state).toBe("done");
    const traeume = (await app.inject({ method: "GET", url: "/api/netz/traeume", headers })).json() as { aktionen: { zustand: string; ausgabe: string }[] };
    expect(traeume.aktionen).toEqual([expect.objectContaining({ zustand: "erledigt", ausgabe: expect.stringContaining("neu geschrieben") })]);
  });
});
