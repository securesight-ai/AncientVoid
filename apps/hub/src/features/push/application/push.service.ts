import { generateVAPIDKeys } from "web-push";
import {
  DEFAULT_PUSH_HOSTS, PUSH_KIND_CATEGORY, inQuietHours, pushHostAllowed, type HubNotification, type PushCategory, type PushPayload, type PushSubscribeInput, type PushSubscriptionView
} from "@ancientvoid/contracts";
import { DEFAULT_PUSH_SUBJECT, type PushFacade, type PushOptions } from "./api.ts";
import type { PushSender, PushSubscriptionRecord, PushSubscriptionRepository, ServerMessageRenderer, SettingsStore } from "./ports.ts";

/** What actually sends — web-push in production, a fake in tests. */

type Delivery = "ok" | "transient" | "failed";

/**
 * T8.3 / ADR-0026: push as a hint. Off until a person turns it on (it
 * leaves the tailnet); endpoints only at known push services (no SSRF);
 * one push per notification and device; quiet hours; a push service that
 * says "gone" marks the subscription gone, visibly.
 */
export class PushService implements PushFacade {
  private readonly subscriptions: PushSubscriptionRepository;
  private readonly settings: SettingsStore;
  private readonly opts: PushOptions;
  private readonly sender: PushSender;
  private readonly render: ServerMessageRenderer;

  // Der Deps-Typ der Fabrik (`PushPorts`) wohnt in `index.ts` (check:di D4); hier steht die
  // strukturell gleiche Näht, damit die Schicht nicht auf ihre eigene öffentliche Tür zurückgreift.
  constructor(ports: {
    subscriptions: PushSubscriptionRepository;
    settings: SettingsStore;
    sender: PushSender;
    renderMessage: ServerMessageRenderer;
    options: PushOptions;
  }) {
    this.subscriptions = ports.subscriptions;
    this.settings = ports.settings;
    this.opts = ports.options;
    this.sender = ports.sender;
    this.render = ports.renderMessage;
  }

  enabled(): boolean {
    return this.settings.get("push.enabled") === "1";
  }

  /** Turning it on creates the VAPID key pair once. */
  setEnabled(on: boolean): void {
    if (on && !this.settings.get("push.vapidPublic")) {
      const keys = generateVAPIDKeys();
      this.settings.set("push.vapidPublic", keys.publicKey);
      this.settings.set("push.vapidPrivate", keys.privateKey);
    }
    this.settings.set("push.enabled", on ? "1" : null);
  }

  publicKey(): string | null {
    return this.enabled() ? this.settings.get("push.vapidPublic") : null;
  }

  subscribe(input: PushSubscribeInput, device: string | null, host: string | null = null): { ok: true } | { ok: false; detail: string } {
    if (!this.enabled()) return { ok: false, detail: "Push ist auf diesem Hub aus." };
    if (!pushHostAllowed(input.endpoint, this.opts.hosts ?? DEFAULT_PUSH_HOSTS)) return { ok: false, detail: "Unbekannter Push-Dienst — nur die der Browser-Hersteller." };
    if (input.oldEndpoint) this.subscriptions.remove(input.oldEndpoint);
    this.subscriptions.upsert({
      endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, device, createdAt: this.now().toISOString(),
      quiet: input.quiet ? JSON.stringify(input.quiet) : null, done: input.done === true, locale: input.locale ?? "de", host,
    });
    return { ok: true };
  }

  unsubscribe(endpoint: string): boolean {
    return this.subscriptions.remove(endpoint);
  }

  list(device: string | null): PushSubscriptionView[] {
    return this.subscriptions.all().map((r) => ({
      id: r.id,
      device: r.device,
      service: new URL(r.endpoint).hostname,
      createdAt: r.createdAt,
      quiet: r.quiet ? (JSON.parse(r.quiet) as PushSubscriptionView["quiet"]) : null,
      done: r.done,
      lastOkAt: r.lastOkAt,
      lastError: r.lastError,
      lastErrorAt: r.lastErrorAt,
      gone: r.gone,
      mine: device !== null && r.device === device,
      locale: r.locale === "en" ? "en" : "de",
    }));
  }

  /** Called for every new hub notification. Never throws. */
  async notify(n: HubNotification, opts: { chat?: boolean } = {}): Promise<number> {
    const category = PUSH_KIND_CATEGORY[n.kind];
    if (!category || !this.enabled()) return 0;
    const rows = this.preferred(this.subscriptions.pendingFor(n.id)).filter((r) => (category !== "done" || r.done) && !inQuietHours(r.quiet ? JSON.parse(r.quiet) : null, this.now()));
    // Jedes Gerät für sich: hängt ein Push-Dienst, warten die anderen nicht auf seine Wiederholungen.
    const results = await Promise.all(rows.map((r) => this.deliverWithRetry(r, n, category, opts.chat === true)));
    return results.filter((result) => result === "ok").length;
  }

  private async deliverWithRetry(r: PushSubscriptionRecord, n: HubNotification, category: PushCategory, chat: boolean): Promise<Delivery> {
    // EPIC-P61 / ADR-0101: der Hub rendert die Push-Texte selbst — pro Abo in dessen Sprache.
    const body = JSON.stringify(chat ? this.chatPayload(n, r, category) : this.payloadFor(n, r, category));
    let result = await this.deliver(r, body, n.id);
    // A flaky mobile push service must not swallow an approval request: retry transient failures.
    for (const wait of this.opts.retryDelaysMs ?? [2_000, 10_000, 30_000]) {
      if (result !== "transient") break;
      await new Promise((resolve) => setTimeout(resolve, wait));
      result = await this.deliver(r, body, null);
    }
    return result;
  }

  /** Ein Abo über eine Vorrang-Adresse verdrängt alle anderen Wege; ohne ein solches bekommt jedes die Meldung. */
  private preferred(rows: PushSubscriptionRecord[]): PushSubscriptionRecord[] {
    const wanted = (this.opts.preferredHosts ?? []).map((w) => w.toLowerCase());
    const matches = (r: PushSubscriptionRecord) => {
      const name = (r.host ?? "").replace(/:\d+$/, "").toLowerCase();
      return wanted.some((w) => (w.startsWith(".") ? name.endsWith(w) : name === w));
    };
    // Über alle aktiven Abos entschieden, nicht nur über die noch offenen dieser Meldung.
    return this.subscriptions.active().some(matches) ? rows.filter(matches) : rows;
  }

  /** A test push to one device's own subscriptions. */
  async test(device: string | null): Promise<{ sent: number; errors: string[] }> {
    const rows = this.subscriptions.active().filter((r) => r.device === device);
    let sent = 0;
    const errors: string[] = [];
    for (const r of rows) {
      if ((await this.deliver(r, JSON.stringify({ ...this.payloadFor({ id: 0, sessionId: "" }, r, "done", "push.category.test.title", "push.category.test.body"), test: true }), null)) === "ok") sent++;
      else errors.push(this.list(device).find((v) => v.id === r.id)?.lastError ?? "Fehler");
    }
    return { sent, errors };
  }

  /**
   * EPIC-P61 / ADR-0101: Payload mit hub-seitig gerendertem Titel — pro Abo in
   * dessen Sprache. Gerendert wird nur, was Katalogschlüssel ist; Prosadaten
   * (detail/summary) bleiben aus der Lockscreen-Payload draußen (ADR-0026).
   */
  private payloadFor(n: { id: number; sessionId: string; kind?: string; messageKey?: string | null; params?: Record<string, string | number> | null }, r: PushSubscriptionRecord | null, category: PushCategory, titleKey?: string, bodyKey?: string): PushPayload {
    const locale: "de" | "en" = r?.locale === "en" ? "en" : "de";
    const payload: PushPayload = { id: n.id, category, sessionId: n.sessionId, hostId: this.opts.hostId ?? "local" };
    // EPIC-P97: a message about the machine opens the access view instead of a session.
    if (!n.sessionId && n.kind?.startsWith("access.")) payload.view = "access";
    if (n.kind === "netz.crit") payload.view = "netz";
    const title = this.render(titleKey ?? n.messageKey ?? `push.category.${category}.title`, locale, n.params ?? {});
    const body = this.render(bodyKey ?? (n.kind === "netz.crit" ? "push.netz.body" : `push.category.${category}.body`), locale, {});
    if (title) payload.title = title;
    if (body) payload.body = body;
    return payload;
  }

  /** sim/P0083: im Chat spricht niemand von „Zug“ und „Session“; Projekt und Harness bleiben aus der Meldung draußen. */
  private chatPayload(n: HubNotification, r: PushSubscriptionRecord, category: PushCategory): PushPayload {
    const payload = this.payloadFor({ id: n.id, sessionId: n.sessionId }, r, category, `push.chat.${category}.title`, `push.chat.${category}.body`);
    return { ...payload, view: "chat" };
  }

  private async deliver(r: PushSubscriptionRecord, payload: string, notificationId: number | null): Promise<Delivery> {
    const vapid = { subject: this.opts.subject ?? DEFAULT_PUSH_SUBJECT, publicKey: this.settings.get("push.vapidPublic") ?? "", privateKey: this.settings.get("push.vapidPrivate") ?? "" };
    const now = this.now().toISOString();
    // Claimed before sending: a second notify() for the same id sends nothing.
    if (notificationId !== null) this.subscriptions.claim(r.id, notificationId);
    try {
      const res = await this.sender({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload, vapid);
      if (res.statusCode >= 200 && res.statusCode < 300) {
        this.subscriptions.markOk(r.id, now);
        return "ok";
      }
      this.fail(r.id, res.statusCode, `Push-Dienst antwortete ${res.statusCode}`, now);
      return transient(res.statusCode) ? "transient" : "failed";
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      this.fail(r.id, status, status ? `Push-Dienst antwortete ${status}${refusalReason(err)}` : err instanceof Error ? err.message.slice(0, 160) : "Senden fehlgeschlagen", now);
      return status === undefined || transient(status) ? "transient" : "failed";
    }
  }

  private fail(id: number, status: number | undefined, message: string, at: string): void {
    const gone = status === 404 || status === 410;
    this.subscriptions.markFailed(id, gone ? `${message} — Abo erloschen, auf dem Gerät neu einschalten` : message, at, gone);
  }

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }
}

/** Der Grund, den Apple nennt (`{"reason":"BadJwtToken"}`), als „ (BadJwtToken)“; alles andere bleibt draußen. */
function refusalReason(err: unknown): string {
  try {
    const reason = (JSON.parse(String((err as { body?: unknown }).body)) as { reason?: unknown } | null)?.reason;
    return typeof reason === "string" && /^[A-Za-z]{1,40}$/.test(reason) ? ` (${reason})` : "";
  } catch {
    return "";
  }
}

/** Worth another try: rate limit and server-side trouble, not "gone" or "rejected". */
function transient(status: number): boolean {
  return status === 429 || status >= 500;
}
