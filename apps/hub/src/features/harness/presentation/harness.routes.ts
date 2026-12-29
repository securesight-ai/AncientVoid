import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AccountQuotaReader } from "../application/account-quota.ts";
import { HARNESS_CATALOG, onceEach, probeHarnesses, probePrograms, programOf, type ProbeRunner } from "../application/inventory.ts";
import { classifyProviderError, CustomModelInput, PiProviderInput, isLoopAdapter, type Adapter, type CustomModel, type ModelOption, type SessionRecord } from "@ancientvoid/contracts";

/** Adapter-Register-Port (P112 T112.10) — Form lokal; die Implementierung bindet composition. */
interface HarnessAdapterEntry {
  id: string;
  adapter: Adapter;
  capabilities: ReturnType<Adapter["capabilities"]>;
  config?: Readonly<Record<string, unknown>>;
}
interface HarnessAdapterRegistry {
  get(id: string): HarnessAdapterEntry | undefined;
  list(): HarnessAdapterEntry[];
}

const registration = (a: HarnessAdapterEntry) => ({ id: a.id, adapterId: a.adapter.id, ...(a.config ? { config: a.config } : {}) });

/** Adapters, model catalog, quota and harness inventory (ADR-0004, ADR-0012, ADR-0018). */
/**
 * EPIC-P106 T106.71: der harness bekommt das Verbindungs-Register als Parameter seiner Registrierung
 * (Sperrklinke #875: die Sammelkiste `ctx.deps` wächst nicht) — und über seinen **eigenen** Port,
 * nicht über einen Import aus dem Verbindungs-Feature (D1). Gebraucht werden genau vier Verfahren
 * des Modellregisters und der pi-Schreiber; die Formen stammen aus den Contracts.
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 */
interface HarnessModelRegister {
  list(): CustomModel[];
  add(input: CustomModelInput): CustomModel;
  remove(id: string): boolean;
  merge(adapterId: string, catalog: ModelOption[] | null): { models: ModelOption[]; customIds: string[] };
}

/** Ergebnis des pi-Schreibers: 409 bei Namenskonflikt, 422 bei unbrauchbarer Eingabe — nie eine Ausnahme. */
type HarnessProviderWrite = { ok: true; created: boolean; backup: string | null } |
  { ok: false; status: number; detail: string };

interface HarnessPiWriter {
  /** Pfad der models.json von pi (PI_CODING_AGENT_DIR oder ~/.pi/agent) — aufgelöst in der Infrastruktur. */
  piModelsFile(): string;
  writePi(file: string, input: PiProviderInput, opts?: { replace?: boolean; now?: () => Date }): Promise<HarnessProviderWrite>;
}

/** Kontext-Felder aus der Hub-Verdrahtung (app.ts reicht weiterhin routeCtx durch). */
export interface HarnessContextDeps {
  deps: {
    registry: HarnessAdapterRegistry;
    probeRunner?: ProbeRunner;
    accountQuota?: AccountQuotaReader;
  };
  sessions: {
    getAdapterUsage(adapterId: string): { quota?: unknown; observedAt?: string } | null;
    /** Plan Schritt 9: die gespeicherten Gespräche mit ihren Harness-Kennern — damit eine Kopie einem
     * Gespräch zugeordnet werden kann, ohne dass die Route in die Sitzungsspeichertechnik greift. */
    list(): SessionRecord[];
  };
}

export interface HarnessRouteDeps {
  models?: HarnessModelRegister;
  pi?: HarnessPiWriter;
}

export function registerHarnessRoutes(app: FastifyInstance, ctx: HarnessContextDeps, harness: HarnessRouteDeps): void {
  // EPIC-P95: Konten, die der Hub selbst abfragt; höchstens alle fünf Minuten (AC-P95-9).
  app.get("/api/quota-accounts", async () => ({ accounts: (await ctx.deps.accountQuota?.list()) ?? [] }));
  const { deps, sessions } = ctx;

  app.get("/api/adapters", async () =>
    // EPIC-P19: Loop-Shims (`loop:<id>`) gehören in die Loop-Auswahl, nicht in die Adapter-Liste.
    deps.registry.list().filter((a) => !isLoopAdapter(a.id)).map((a) => ({
      id: a.id,
      // EPIC-P128 T128.7: zwei Konten desselben Programms haben zwei Ids; die PWA ordnet sie darüber dem Inventar zu.
      // ACP-Registrierungen heißen im Adapter alle „acp“; ihr Programm steht im Preset.
      harness: programOf(registration(a)).harness ?? a.adapter.id,
      version: a.adapter.version,
      capabilities: a.capabilities,
      // BUG-0061: server-side truth (registration, not id guessing) so the
      // PWA can honestly show/hide "Verbessern" — also for dsh ACP
      // registrations under free-form ids like "deepseek".
      enhance: true, // 2026-10-24: enhancePrompt falls back to opencode for any adapter — button offered everywhere
    })),
  );

  // ADR-0018: an adapter's model catalog. `models: null` means it has
  // none (the PWA then offers free text). Cached, a listing can take seconds.
  // `defaultModel` is the registration's configured model — what the
  // harness runs when a session names none.
  // ADR-0060: eigene Modelle aus dem Hub-Register kommen zum Katalog des Adapters dazu (`customIds`
  // sagt der PWA, welche); nur Adapter mit Modellwahl (`modelChoice: "start"`) bekommen sie angezeigt.
  // EPIC-P106 T106.71 (D1): kein Feature-Import — das Modellregister kommt über die Composition.
  const custom = harness.models;
  /**
   * Plan Schritt 9 (Punkt 2, Teil 2): welche Gesprächskopien dieser Harness auf dem Rechner hält und
   * welche davon zu einem Gespräch dieses Hubs gehören. Die Liste ist der erste Auftrag — gelöscht wird
   * danach höchstens, was genannt wurde. Adapter ohne diese Fähigkeit nennen nichts, das ist kein Fehler.
   */
  app.get("/api/adapters/:id/copies", async (req, reply) => {
    const { id } = req.params as { id: string };
    const registered = deps.registry.get(id);
    if (!registered) return reply.code(404).send({ error: "unknown adapter" });
    const halten = registered.adapter.conversationCopies;
    if (!halten) return { adapterId: id, kopien: [], grund: "adapter-zeigt-kopien-nicht" };
    const eigene = new Map(
      sessions.list().filter((s) => s.nativeSessionId !== null && s.nativeSessionId !== undefined).map((s) => [s.nativeSessionId as string, s.id]),
    );
    const kopien = (await halten.call(registered.adapter)).map((k) => ({ ...k, hubSitzung: eigene.get(k.native) ?? null }));
    return { adapterId: id, kopien, grund: null };
  });

  const modelCache = new Map<string, { at: number; models: ModelOption[] | null }>();
  app.get("/api/adapters/:id/models", async (req, reply) => {
    const { id } = req.params as { id: string };
    const registered = deps.registry.get(id);
    if (!registered) return reply.code(404).send({ error: "unknown adapter" });
    const defaultModel = typeof registered.config?.model === "string" ? registered.config.model : null;
    const respond = (catalog: ModelOption[] | null) => {
      const hasChoice = registered.capabilities.features?.modelChoice === "start";
      if (!hasChoice || !custom) return { adapterId: id, models: catalog, defaultModel, customIds: [] as string[] };
      const merged = custom.merge(id, catalog);
      return { adapterId: id, models: merged.models.length > 0 ? merged.models : null, defaultModel, customIds: merged.customIds };
    };
    const cached = modelCache.get(id);
    if (cached && Date.now() - cached.at < 10 * 60_000) return respond(cached.models);
    let models: ModelOption[] | null;
    try {
      models = registered.adapter.models ? await registered.adapter.models() : null;
    } catch (err) {
      req.log.warn({ adapter: id, err: err instanceof Error ? err.message : String(err) }, "model catalog failed");
      // BUG-0317: the form says why only the free-text field is left. Title only — CLI output stays in the log.
      const info = classifyProviderError(err instanceof Error ? err.message : String(err));
      return { ...respond(null), catalogError: info.category === "unknown" ? "Modellkatalog nicht abrufbar" : info.title, catalogErrorCategory: info.category };
    }
    modelCache.set(id, { at: Date.now(), models });
    return respond(models);
  });

  const humanOnly = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (req.policy?.decision === "approve") {
      void reply.code(403).send({ error: "Modelle und Endpunkte legt ein Mensch an." });
      return false;
    }
    return true;
  };
  app.get("/api/models/custom", async () => ({ items: custom?.list() ?? [] }));
  app.post("/api/models/custom", async (req, reply) => {
    if (!humanOnly(req, reply)) return;
    if (!custom) return reply.code(501).send({ error: "Modellregister nicht konfiguriert" });
    const parsed = CustomModelInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? "ungültige Eingabe" });
    return { ok: true, model: custom.add(parsed.data) };
  });
  app.delete("/api/models/custom", async (req, reply) => {
    if (!humanOnly(req, reply)) return;
    const id = (req.query as { id?: string }).id;
    if (!id || !custom?.remove(id)) return reply.code(404).send({ error: "kein solches eigenes Modell" });
    return { ok: true };
  });
  // Provider in pi's models.json (ADR-0060) — pi reloads the file when /model opens. Other harnesses:
  // no verified native format yet, so no route (kein erfundenes Schreiben in fremde Configs).
  app.post("/api/adapters/:id/provider", async (req, reply) => {
    if (!humanOnly(req, reply)) return;
    const { id } = req.params as { id: string };
    const registered = deps.registry.get(id);
    if (!registered) return reply.code(404).send({ error: "unknown adapter" });
    if (registered.adapter.id !== "pi") return reply.code(501).send({ error: "Eigene Endpunkte lassen sich bisher nur für pi eintragen; für die übrigen Harnesses als eigenes Modell oder in deren eigener Config." });
    const body = req.body as { replace?: boolean } & Record<string, unknown>;
    const parsed = PiProviderInput.safeParse(body);
    if (!parsed.success) return reply.code(400).send({ error: `${parsed.error.issues[0]?.path.join(".") ?? ""} ${parsed.error.issues[0]?.message ?? "ungültige Eingabe"}`.trim() });
    if (!harness.pi) return reply.code(501).send({ error: "Verbindungen nicht konfiguriert" });
    const file = harness.pi.piModelsFile();
    const result = await harness.pi.writePi(file, parsed.data, { replace: body.replace === true });
    if (!result.ok) return reply.code(result.status).send({ error: result.detail });
    modelCache.delete(id);
    // The new provider's models are offered right away, also in the hub's own register view.
    for (const m of parsed.data.models) custom?.add({ id: `${parsed.data.name}/${m.id}`, ...(m.name ? { label: m.name } : {}), adapters: [id] });
    return { ok: true, created: result.created, backup: result.backup };
  });

  app.get("/api/adapters/:id/usage", async (req, reply) => {
    // ADR-0004: account-level usage/quota, not session-scoped. `usage`
    // reflects capabilities().usage — false means "verified absent for
    // this adapter" (e.g. codex), never guessed as 0%. `snapshot` is null
    // whenever this adapter hasn't emitted one yet, distinct from "0%
    // used": a session that only just started may not have seen one.
    const { id } = req.params as { id: string };
    const registered = deps.registry.list().find((a) => a.id === id);
    if (!registered) return reply.code(404).send({ error: "unknown adapter" });
    const snapshot = sessions.getAdapterUsage(id);
    return {
      adapterId: id,
      supported: registered.capabilities.usage,
      quota: snapshot?.quota ?? null,
      observedAt: snapshot?.observedAt ?? null,
    };
  });

  // Auch zwei offene Fenster teilen eine laufende Versionsprüfung.
  let inventory: { until: number; request: Promise<{ items: Awaited<ReturnType<typeof probeHarnesses>>; programs: Awaited<ReturnType<typeof probePrograms>> }> } | undefined;
  app.get("/api/inventory", async (req, reply) => {
    // Die Sonde kommt aus der Verdrahtung (wireHarness): presentation darf die
    // process-I/O-Haelfte in infrastructure nicht selbst anfassen.
    if (!deps.probeRunner) return reply.code(501).send({ error: "keine Sonde verdrahtet" });
    if (!inventory || inventory.until <= Date.now()) {
      const runner = onceEach(deps.probeRunner);
      const adapters = deps.registry.list().filter((a) => !isLoopAdapter(a.id)).map(registration);
      const request = Promise.all([probeHarnesses(HARNESS_CATALOG, runner), probePrograms(adapters, runner)]).then(([items, programs]) => ({ items, programs }));
      const entry = { until: Infinity, request };
      inventory = entry;
      void request.then(() => { entry.until = Date.now() + 30_000; }, () => { inventory = undefined; });
    }
    return await inventory.request;
  });
}
