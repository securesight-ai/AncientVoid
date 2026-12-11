import type { FastifyInstance } from "fastify";
import { PentestScanRequest, PentestSettingsUpdate, type PentestSettingsResponse, type PentestStatus } from "@ancientvoid/contracts";
import type { ScanService } from "../application/service.ts";

/**
 * EPIC-P80 (ADR-0118): Pentest-Routen. Ohne Konfiguration erklären die
 * Lesewege sichtbar die Lage (K10: die Seite wird nicht still tot); der
 * Scan-Weg entscheidet die Policy — `approve` geht in die Freigabe-Queue
 * (D4: riskante Tools ohnehin), `allow` läuft direkt. PWA und hubctl teilen
 * sich diese Routen (D6).
 *
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 */

const UNCONFIGURED: PentestStatus = {
  configured: false,
  state: "config",
  detail: "pentest-Block fehlt in der Konfiguration — die Seite erklärt das, statt still zu sein.",
  checkedAt: null,
  probeIntervalMs: 30_000,
  backends: [],
};

/** Ports der Pentest-Routen — nur der Scan-Dienst (`exactOptionalPropertyTypes`). */
export interface ScanRouteDeps {
  scan: ScanService | undefined;
}

export function registerScanRoutes(app: FastifyInstance, { scan }: ScanRouteDeps): void {
  app.get("/api/pentest/status", async () => (scan ? await scan.probe() : UNCONFIGURED));

  app.get("/api/pentest/targets", async () => ({
    configured: scan !== undefined,
    targets: scan?.targets() ?? [],
    tools: scan?.tools() ?? [],
    backends: scan?.backendsView() ?? [],
  }));

  // EPIC-P93 (AC-P93-7): das Profil je Backend, das es annimmt. Liegt unter
  // /api/settings und fällt damit unter die Policy `settings.manage`.
  app.get("/api/settings/pentest", async (): Promise<PentestSettingsResponse> => ({
    backends: scan?.settingsView() ?? [],
  }));

  app.put("/api/settings/pentest", async (req, reply) => {
    const body = PentestSettingsUpdate.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: `${body.error.issues[0]?.path.join(".") || "body"}: ${body.error.issues[0]?.message ?? "ungültig"}` });
    if (!scan) return reply.code(503).send({ error: "pentest ist nicht konfiguriert — es gibt kein Backend, dem man ein Profil geben könnte." });
    const res = scan.setLlmProfile(body.data.backend, body.data.llmProfile);
    if (!res.ok) return reply.code(422).send({ error: res.error });
    return { backends: scan.settingsView() };
  });

  app.get("/api/pentest/jobs", async () => ({
    configured: scan !== undefined,
    jobs: scan?.jobs() ?? [],
  }));

  app.get("/api/pentest/jobs/:id", async (req, reply) => {
    if (!scan) return reply.code(503).send({ error: "pentest ist nicht konfiguriert." });
    const { id } = req.params as { id: string };
    const detail = await scan.detail(id);
    return detail ?? reply.code(404).send({ error: "unbekannter Job" });
  });

  app.post("/api/pentest/scan", async (req, reply) => {
    const body = PentestScanRequest.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: `${body.error.issues[0]?.path.join(".") || "body"}: ${body.error.issues[0]?.message ?? "ungültig"}` });
    if (!scan) return reply.code(503).send({ error: "pentest ist nicht konfiguriert — es gibt kein Backend, das scannen könnte." });
    if (req.policy?.decision === "approve") {
      const res = scan.requestScan(body.data, req.policy?.actor ?? null);
      if (!res) return reply.code(422).send({ error: "ohne Warteschlange ist hier nichts zu fragen" });
      if ("error" in res) return reply.code(422).send({ error: res.error });
      return reply.code(202).send({ ok: false, detail: `pending approval ${res.approvalId}`, approvalId: res.approvalId, summary: res.summary });
    }
    const res = await scan.startScan(body.data, req.policy?.actor ?? null);
    if (!res.ok) return reply.code(422).send({ error: res.error });
    return reply.code(202).send({ job: res.job });
  });
}
