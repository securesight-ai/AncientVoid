import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { extractText } from "../../../src/features/attachments/infrastructure/extract.ts";
import type { AttachmentApi } from "../../../src/features/attachments/application/api.ts";
import { createAttachmentsFeature, defaultAttachmentsIo } from "../../../src/features/attachments/index.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * EPIC-P92 T92.6: Anhänge und Arbeitsordner-Dateien mit denselben Garantien — Range/206,
 * ETag, nosniff, Sandbox-CSP, `download=1` — und der Betrachter liest Anhänge über die
 * Code-Routen (`attachment=<id>`): Meta, Raw, Office; alles andere ehrlich abgewiesen.
 */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n");

function docx(text: string): Buffer {
  return Buffer.from(
    zipSync({
      "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'),
      "word/document.xml": strToU8(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`),
    }),
  );
}

describe("Byte-Parität Anhänge ↔ Arbeitsordner (EPIC-P92 T92.6)", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let token: string;
  let agentToken: string;
  let attachments: AttachmentApi;

  const get = (url: string, headers: Record<string, string> = {}, tok = token) => app.inject({ method: "GET", url, headers: { authorization: `Bearer ${tok}`, ...headers } });
  const upload = async (bytes: Buffer, name: string, typ: string, tok = token): Promise<{ status: number; id: string | undefined }> => {
    const res = await app.inject({ method: "POST", url: "/api/attachments", headers: { authorization: `Bearer ${tok}`, "content-type": typ, "x-filename": encodeURIComponent(name) }, payload: bytes });
    return { status: res.statusCode, id: (res.json() as { id?: string }).id };
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-p92-anhang-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, { eventsPerSecond: 1, autoStopAfterEvents: 0 });
    const tokens = new TokenService(db);
    token = tokens.issue("pixel").token;
    agentToken = tokens.issue("agent:pi").token;
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(join(dir, "data")),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    attachments = createAttachmentsFeature({ db: db, dataDir: join(dir, "data", "attachments"), extractOptions: () => ({}), extractor: { extractText }, io: defaultAttachmentsIo() }).api;
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, projectRoots: [], attachments, settings: new SettingsStore(db) }));
  });

  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("BUG-0300: Upload nimmt auch Content-Typen, für die Fastify einen eingebauten Parser hat (text/plain)", async () => {
    const { status, id } = await upload(Buffer.from("notiz: einkaufen\n"), "notiz.txt", "text/plain");
    expect(status).toBe(201);
    const res = await get(`/api/attachments/${id}/content`);
    expect(res.statusCode).toBe(200);
    expect(res.rawPayload.toString()).toBe("notiz: einkaufen\n");
  });

  it("Content: inline mit Namen, Range/206, ETag = Id, nosniff und Sandbox — download=1 erzwingt Speichern", async () => {
    const { status, id } = await upload(PNG, "chart.png", "image/png");
    expect(status).toBe(201);
    const res = await get(`/api/attachments/${id}/content`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["content-disposition"]).toBe(`inline; filename*=UTF-8''chart.png`);
    expect(res.headers.etag).toBe(`"${id}"`);
    expect(res.headers["accept-ranges"]).toBe("bytes");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toBe("sandbox; default-src 'none'; style-src 'unsafe-inline'");
    expect(res.rawPayload.length).toBe(PNG.length);

    const teil = await get(`/api/attachments/${id}/content`, { range: "bytes=0-9" });
    expect(teil.statusCode).toBe(206);
    expect(teil.headers["content-range"]).toBe(`bytes 0-9/${PNG.length}`);
    expect(teil.rawPayload.length).toBe(10);
    expect((await get(`/api/attachments/${id}/content`, { range: `bytes=${PNG.length + 5}-` })).statusCode).toBe(416);

    const download = await get(`/api/attachments/${id}/content?download=1`);
    expect(download.headers["content-type"]).toBe("application/octet-stream");
    expect(download.headers["content-disposition"]).toBe(`attachment; filename*=UTF-8''chart.png`);
    expect((await get("/api/attachments/" + "f".repeat(64) + "/content")).statusCode).toBe(404);
    expect((await get("/api/attachments/kein-sha/content")).statusCode).toBe(404);
  });

  it("Rechte unverändert: Agenten lesen, laden aber nichts hoch (Messung 1 aus dem Epic bleibt Test)", async () => {
    const { id } = await upload(PNG, "chart.png", "image/png");
    expect((await upload(PNG, "chart.png", "image/png", agentToken)).status).toBe(403);
    expect((await get(`/api/attachments/${id}/content`, {}, agentToken)).statusCode).toBe(200);
  });

  it("Betrachter liest einen Anhang über die Code-Routen: Meta nach Name, Raw mit Id als Revision, Office nach Endung", async () => {
    const pdf = (await upload(PDF, "bericht.pdf", "application/octet-stream")).id!;
    const doc = (await upload(docx("Hallo Bericht"), "bericht.docx", "application/octet-stream")).id!;

    const meta = await get(`/api/code/meta?attachment=${pdf}&path=${pdf}`);
    expect(meta.statusCode).toBe(200);
    expect(meta.json()).toMatchObject({ path: pdf, family: "pdf", mime: "application/pdf", bytes: PDF.length, revision: pdf });

    const raw = await get(`/api/code/raw?attachment=${pdf}&path=${pdf}`);
    expect(raw.statusCode).toBe(200);
    expect(raw.headers["content-type"]).toBe("application/pdf");
    expect(raw.headers["content-disposition"]).toBe(`inline; filename*=UTF-8''bericht.pdf`);
    expect(raw.headers.etag).toBe(`"${pdf}"`);
    expect(raw.rawPayload.equals(PDF)).toBe(true);
    expect((await get(`/api/code/raw?attachment=${pdf}&path=${pdf}&rev=alt`)).statusCode).toBe(409);
    expect((await get(`/api/code/raw?attachment=${pdf}&path=${doc}`)).statusCode).toBe(404);
    expect((await get(`/api/code/raw?attachment=${pdf}&download=1&path=${pdf}`)).headers["content-disposition"]).toBe(`attachment; filename*=UTF-8''bericht.pdf`);

    const office = await get(`/api/code/office?attachment=${doc}&path=${doc}`);
    expect(office.statusCode).toBe(200);
    expect(office.json()).toMatchObject({ ok: true });
    expect(((office.json() as { sections: { text: string }[] }).sections ?? []).map((s) => s.text).join("\n")).toContain("Hallo Bericht");

    expect((await get(`/api/code/meta?attachment=${"f".repeat(64)}&path=x`)).statusCode).toBe(404);
    expect((await get(`/api/code/tree?attachment=${pdf}`)).statusCode).toBe(400);
    expect(attachments.pathOf(pdf)).toBe(join(dir, "data", "attachments", pdf));
  });

  it("BUG-0301: Relatives Bild im Markdown-Anhang löst über die Quelle auf — gleicher Fundort", async () => {
    const md = await attachments.save(Buffer.from("# Bericht\n\n![Chart](chart.png)\n"), "bericht.md", "text/markdown", { origin: "agent", sessionId: "s1", path: "output/bericht.md", extract: false });
    const png = await attachments.save(PNG, "chart.png", "image/png", { origin: "agent", sessionId: "s1", path: "output/chart.png", extract: false });

    const res = await get(`/api/code/raw?attachment=${md.id}&path=chart.png`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.rawPayload.equals(PNG)).toBe(true);
    expect(res.headers.etag).toBe(`"${png.id}"`);

    // Gegenproben: die Id selbst bleibt der normale Weg; fremde und ausbrechende Pfade bleiben 404.
    expect((await get(`/api/code/raw?attachment=${md.id}&path=${md.id}`)).statusCode).toBe(200);
    expect((await get(`/api/code/raw?attachment=${md.id}&path=${"f".repeat(64)}`)).statusCode).toBe(404);
    expect((await get(`/api/code/raw?attachment=${md.id}&path=../chart.png`)).statusCode).toBe(404);
    // Ein Anhang ohne Quelle (nutzerhochgeladen) hat kein Geschwisterkind — Verhalten wie bisher.
    const ohneQuelle = (await upload(PDF, "fremd.pdf", "application/octet-stream")).id!;
    expect((await get(`/api/code/raw?attachment=${ohneQuelle}&path=chart.png`)).statusCode).toBe(404);
  });

  it("BUG-0299: Meta nennt die Id als Revision — also müssen range, line und find die Id auch akzeptieren", async () => {
    const { status, id } = await upload(Buffer.from("Zeile eins\nZeile zwei\n"), "bericht.txt", "application/octet-stream");
    expect(status).toBe(201);
    expect((await get(`/api/code/meta?attachment=${id}&path=${id}`)).json()).toMatchObject({ family: "text", revision: id });
    const range = await get(`/api/code/range?attachment=${id}&path=${id}&as=text&offset=0&rev=${id}`);
    expect(range.statusCode).toBe(200);
    expect((range.json() as { text: string }).text).toContain("Zeile zwei");
    const line = await get(`/api/code/line?attachment=${id}&path=${id}&line=2&rev=${id}`);
    expect(line.statusCode).toBe(200);
    expect((line.json() as { offset: number }).offset).toBe(11);
    const find = await get(`/api/code/find?attachment=${id}&path=${id}&q=zwei&rev=${id}`);
    expect(find.statusCode).toBe(200);
    // Die Gegenprobe bleibt: eine fremde Revision wird weiterhin mit 409 und der echten Id abgewiesen.
    const fremde = await get(`/api/code/range?attachment=${id}&path=${id}&as=text&offset=0&rev=alt`);
    expect(fremde.statusCode).toBe(409);
    expect((fremde.json() as { revision: string }).revision).toBe(id);
  });
});
