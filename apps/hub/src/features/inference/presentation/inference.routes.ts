import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  EvoWarmInput,
  INFERENCE_ANSWER_MAX_CHARS,
  InferenceAskInput,
  InferenceModelSettingsPatch,
  type InferenceAskResult,
  type InferenceModelStatus,
  type InferenceSnapshot,
  type InferenceSourceList,
  type InferenceGateSnapshot,
} from "@ancientvoid/contracts";
import type { InferenceGateView, InferenceKeyReader, InferenceSettings, InferenceSources } from "../application/ports.ts";
import { DienstAntwortFehler, dienstSatz, dienstZustand, hostOf, type ModellDienstZustand } from "../domain/modell-dienst.ts";

const SnapshotQuery = z.object({
  id: z.string().min(1).max(80),
  /** Zeitfenster für die Verteilungen in Stunden (UI-Pills). */
  fenster: z.coerce.number().min(0.25).max(720).optional(),
});

export interface InferenceRouteDeps {
  tracker: InferenceSources | null;
  settings: InferenceSettings | null;
  pforte: InferenceGateView | null;
  fetch: typeof fetch;
  /** Wie tts.routes: Key nur aus der Datei, nie im State oder Log. */
  readKey: InferenceKeyReader;
}

/**
 * Lehnt die Evo-Brücke vor dem ersten Strom ab (507) oder steht der Weg zum Evo nicht (502), ist ihr
 * Satz eine JSON-Antwort `{ error: { message } }` ab „Evo: “. Alles andere — keine Antwort, ein
 * Fremd-Body, ein Satz ohne den Knoten — ist kein Satz der Brücke, und der Hub behält seinen eigenen.
 */
async function brueckeSagt(res: Response | null): Promise<string | null> {
  if (!res?.headers.get("content-type")?.startsWith("application/json")) return null;
  const body = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
  const message = body?.error?.message;
  return typeof message === "string" && message.startsWith("Evo: ") ? message.slice(0, 1000) : null;
}

/** Quellen und Momentaufnahme gibt es immer; Pfortenlage, Anbindung und Frage nur mit Einstellungen. */
export function registerInferenceRoutes(app: FastifyInstance, deps: InferenceRouteDeps): void {
  registerInferenceTempoRoutes(app, deps.tracker);
  app.post("/api/inference/evo", async (req, reply) => {
    const input = EvoWarmInput.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: "Ungültiges Evo-Modell" });
    const res = await deps.fetch("http://127.0.0.1:18340/v1/warm", {
      method: "POST",
      headers: { authorization: "Bearer ancientvoid-local", "content-type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(300_000),
      body: JSON.stringify(input.data),
    }).catch(() => null);
    if (!res?.ok || !res.body || !res.headers.get("content-type")?.startsWith("application/x-ndjson"))
      return reply.code(503).send({ error: (await brueckeSagt(res)) ?? "Evo-Brücke oder Modell nicht verfügbar" });
    return reply.header("Cache-Control", "no-store").type("application/x-ndjson").send(res.body);
  });
  if (deps.settings) registerInferenceModelRoutes(app, { settings: deps.settings, fetch: deps.fetch, readKey: deps.readKey, pforte: deps.pforte });
}

function registerInferenceTempoRoutes(app: FastifyInstance, inference: InferenceSources | null): void {
  // Was die laufenden Engines über ihre Modelle melden: Fenster und Bildfähigkeit je Modell.
  app.get("/api/inference/faehigkeiten", async () => (inference === null ? { modelle: [], fehler: [], erhobenUm: null } : await inference.faehigkeiten()));

  app.get("/api/inference/sources", async (): Promise<InferenceSourceList> => {
    const tracker = inference;
    if (!tracker) {
      return { generatedAt: new Date().toISOString(), fensterH: 0, schwelleGelesen: 0, quellen: [] };
    }
    return tracker.sources();
  });

  app.get("/api/inference/snapshot", async (req, reply): Promise<InferenceSnapshot | { error: string; verfuegbare: string[] }> => {
    const parsed = SnapshotQuery.safeParse(req.query ?? {});
    if (!parsed.success) {
      reply.code(400);
      return { error: `id (und optional fenster 0,25…720) fehlt oder ist ungültig: ${parsed.error.issues.map((i) => i.message).join("; ")}`, verfuegbare: inference?.sources().quellen.map((q) => q.id) ?? [] };
    }
    const tracker = inference;
    if (!tracker) {
      reply.code(503);
      return { error: "inference ist nicht konfiguriert (Abschnitt `inference.engines`)", verfuegbare: [] };
    }
    const snap = tracker.snapshot(parsed.data.id, parsed.data.fenster);
    if (!snap) {
      reply.code(404);
      return { error: `unbekannte Quelle: ${parsed.data.id}`, verfuegbare: tracker.sources().quellen.map((q) => q.id) };
    }
    return snap;
  });
}

/**
 * BUG-0258: manuelle Modell-Anbindung (OpenAI-kompatibel, z. B. Halogen auf
 * evo-local) plus Frage-Route für den Inferenz-Tab. Die Anbindung lebt im
 * SettingsStore (runtime änderbar), der Schlüssel nur als Dateireferenz
 * (ADR-0011). Fragen sind kurze REST-Antworten, keine Events (K5).
 */
function registerInferenceModelRoutes(app: FastifyInstance, deps: { settings: InferenceSettings; fetch: typeof fetch; readKey: InferenceKeyReader; pforte: InferenceGateView | null }): void {
  const doFetch = deps.fetch;
  const view = () => deps.settings.inferenceModelView();

  // BUG-0272 (ADR-0116): die Pfortenlage — wer hält einen Modell-Endpoint, wer
  // wartet, und wie lange schon. Ohne konfigurierte Pforte: 501 mit Ansage.
  app.get("/api/inference/gate", async (_req, reply): Promise<InferenceGateSnapshot | { error: string }> => {
    if (!deps.pforte) {
      reply.code(501);
      return { error: "keine Pforte konfiguriert — setze inference.gate in hub.config.json" };
    }
    return {
      erzeugt: new Date().toISOString(),
      endpunkte: deps.pforte.abgedeckte().map((e) => deps.pforte!.zustand(e)).filter((z): z is NonNullable<typeof z> => z !== null),
    };
  });

  app.get("/api/settings/inference", async (): Promise<InferenceModelStatus> => {
    const v = view();
    if (!v.url || !v.model) return { bound: false, url: v.url, model: v.model, probe: null };
    let probe: { ok: boolean; detail?: string };
    // BUG-0436: Die Probe sagt in einem Satz, was los ist — belegt (5xx), abweisend (4xx) oder
    // nicht erreichbar — statt „HTTP 502“ oder „fetch failed“. Die Karte zeigt diesen Satz.
    // Der Modellname steht in der Karte schon davor — hier stört er nur.
    const url: string = v.url;
    const satz = (zustand: ModellDienstZustand) => dienstSatz("Modell", null, hostOf(url), zustand, "das Modell ist gerade nicht nutzbar");
    try {
      const res = await doFetch(new URL("models", `${v.url.replace(/\/$/, "")}/`).href, {
        headers: { ...(v.apiKeyFile ? { authorization: `Bearer ${await deps.readKey(v.apiKeyFile) ?? ""}` } : {}) },
        signal: AbortSignal.timeout(2_000),
      });
      probe = res.ok ? { ok: true } : { ok: false, detail: satz({ art: "antwortet", status: res.status }) };
    } catch (err) {
      const zustand = dienstZustand(err);
      const detail = zustand ? satz(zustand) : err instanceof Error ? err.message.split("\n")[0] : "";
      probe = { ok: false, ...(detail ? { detail } : {}) };
    }
    return { bound: true, url: v.url, model: v.model, probe };
  });

  app.put("/api/settings/inference", async (req, reply) => {
    const body = InferenceModelSettingsPatch.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "Ungültige Inferenz-Anbindung (url, model, apiKeyFile)" });
    const p = body.data;
    if (p.url !== undefined) deps.settings.set("inference.model.url", p.url);
    if (p.model !== undefined) deps.settings.set("inference.model.id", p.model);
    if (p.apiKeyFile !== undefined) deps.settings.set("inference.model.keyFile", p.apiKeyFile);
    return { inference: view() };
  });

  app.post("/api/inference/ask", { bodyLimit: 16_384 }, async (req: FastifyRequest, reply: FastifyReply): Promise<InferenceAskResult | { error: string }> => {
    const v = view();
    if (!v.url || !v.model) return reply.code(501).send({ error: "Kein Inferenz-Modell angebunden — URL und Modell in den Einstellungen eintragen." });
    const body = InferenceAskInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: `Ungültige Frage (1…4000 Zeichen).` });
    const started = Date.now();
    try {
      const auth = await deps.readKey(v.apiKeyFile);
      const res = await doFetch(new URL("chat/completions", `${v.url.replace(/\/$/, "")}/`).href, {
        method: "POST",
        headers: { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
        body: JSON.stringify({ model: v.model, messages: [{ role: "user", content: body.data.text }], max_tokens: 1024, stream: false }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new DienstAntwortFehler(res.status);
      const json = z.object({ choices: z.array(z.object({ message: z.object({ content: z.union([z.string(), z.null()]) }) })).min(1), usage: z.object({ prompt_tokens: z.number().nullable().optional(), completion_tokens: z.number().nullable().optional() }).nullish() }).parse(await res.json());
      const answer = (json.choices[0]?.message.content ?? "").slice(0, INFERENCE_ANSWER_MAX_CHARS);
      if (!answer.trim()) throw new Error("Modell antwortete ohne Text");
      return { model: v.model, answer, tokens: json.usage ? { prompt: json.usage.prompt_tokens ?? null, completion: json.usage.completion_tokens ?? null } : null, ms: Date.now() - started };
    } catch (err) {
      const reason = err instanceof Error ? (err.message.split("\n")[0] ?? "").slice(0, 120) : "Fehler";
      // BUG-0436: Ein Ausfall des Dienstes bekommt den Satz (belegt, abweisend oder nicht erreichbar) —
      // „Inferenz nicht erreichbar“ war falsch, solange der Dienst nur 502 meldete. Alles andere bleibt der Grund.
      const zustand = dienstZustand(err);
      return reply.code(502).send({ error: zustand ? dienstSatz("Modell", v.model, hostOf(v.url), zustand, "die Frage ist gerade nicht möglich") : `Frage nicht möglich: ${reason}` });
    }
  });
}
