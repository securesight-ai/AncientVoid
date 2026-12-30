import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hubApi } from "../../src/app/api.ts";
import {
  pushSupport,
  readPrefs,
  resyncPush,
  subscribeThisDevice,
  unsubscribeThisDevice,
  writePrefs,
} from "../../src/app/push.ts";

/**
 * T112.104 — Web-Push-Gerätezustand der App (aus shared/push.ts nach app/push.ts, vorher ohne Test).
 * Die Browser-Schnittstellen (Service Worker, PushManager, Notification) sind Attrappen.
 */

function fakeStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

type Sub = { endpoint: string; toJSON: () => { endpoint: string; keys: { p256dh: string; auth: string } }; unsubscribe: () => Promise<boolean> };

function browser(opts: { permission: NotificationPermission | "asked"; existing?: Sub | null; registration?: boolean; requestAnswer?: NotificationPermission }) {
  const subscribe = vi.fn(async () => opts.existing ?? ({ endpoint: "https://push/neu", toJSON: () => ({ endpoint: "https://push/neu", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => true } satisfies Sub));
  const getSubscription = vi.fn(async () => opts.existing ?? null);
  const registration = { pushManager: { getSubscription, subscribe } };
  // Im Browser ist `window` das globale Objekt: pushSupport prüft `"Notification" in window`
  // und liest die Klasse global — beides muss dieselbe Attrappe sein.
  class Notification {
    static permission = opts.permission === "asked" ? "default" : opts.permission;
    static requestPermission = async () => opts.requestAnswer ?? "granted";
  }
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("window", { PushManager: class PushManager {}, Notification });
  vi.stubGlobal("navigator", {
    language: "de-DE",
    serviceWorker: {
      ready: Promise.resolve(registration),
      getRegistration: opts.registration === false ? async () => undefined : async () => registration,
    },
  });
  return { subscribe, getSubscription };
}

/** Ein VAPID-Schlüssel ist der base64url-kodierte unkompakte P-256-Punkt (65 Bytes). */
const KEY_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i * 7 + 3) % 256);
const PUBLIC_KEY = Buffer.from(KEY_BYTES).toString("base64url");

describe("pushSupport — was dieser Browser mit Web Push kann", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ohne Service Worker, PushManager oder Notification: unsupported", () => {
    vi.stubGlobal("navigator", { language: "de-DE" });
    vi.stubGlobal("window", { PushManager: class PushManager {}, Notification: class {} });
    expect(pushSupport()).toBe("unsupported");
    vi.stubGlobal("navigator", { language: "de-DE", serviceWorker: {} });
    vi.stubGlobal("window", { Notification: class {} });
    expect(pushSupport()).toBe("unsupported");
    vi.stubGlobal("window", { PushManager: class PushManager {} });
    expect(pushSupport()).toBe("unsupported");
  });

  it("abgewiesene Benachrichtigung: denied; sonst ok", () => {
    browser({ permission: "denied" });
    expect(pushSupport()).toBe("denied");
    browser({ permission: "granted" });
    expect(pushSupport()).toBe("ok");
    browser({ permission: "default" as NotificationPermission });
    expect(pushSupport()).toBe("ok");
  });
});

describe("Push-Einstellungen des Geräts", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("Vorgabe ohne Eintrag, round-trip nach writePrefs, kaputter Eintrag gilt als Vorgabe", () => {
    const store = fakeStorage();
    expect(readPrefs()).toEqual({ quiet: null, done: false });
    writePrefs({ quiet: { from: 22, to: 7 }, done: true });
    expect(readPrefs()).toEqual({ quiet: { from: 22, to: 7 }, done: true });
    store.set("ancientvoid.pushPrefs", "{kaputt");
    expect(readPrefs()).toEqual({ quiet: null, done: false });
  });
});

describe("subscribeThisDevice — meldet dieses Gerät mit seinen Einstellungen", () => {
  beforeEach(() => fakeStorage({ "ancientvoid.token": "test-token", "ancientvoid.language": "en" }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("ohne Erlaubnis wirft es, und nichts wird gemeldet", async () => {
    browser({ permission: "asked", requestAnswer: "denied" });
    const report = vi.spyOn(hubApi, "pushSubscribe");
    await expect(subscribeThisDevice(PUBLIC_KEY)).rejects.toThrow(/nicht erlaubt/);
    expect(report).not.toHaveBeenCalled();
  });

  it("ohne Abo abonniert es mit dem Serverschlüssel und meldet Endpunkt, Schlüssel, Einstellungen und Sprache", async () => {
    const { subscribe } = browser({ permission: "granted" });
    const report = vi.spyOn(hubApi, "pushSubscribe").mockResolvedValue({ ok: true });
    writePrefs({ quiet: { from: 22, to: 7 }, done: true });
    await subscribeThisDevice(PUBLIC_KEY);
    expect(subscribe).toHaveBeenCalledTimes(1);
    const init = subscribe.mock.calls[0]?.[0] as { userVisibleOnly: boolean; applicationServerKey: Uint8Array };
    expect(init.userVisibleOnly).toBe(true);
    expect(Array.from(init.applicationServerKey)).toEqual(Array.from(KEY_BYTES));
    expect(report).toHaveBeenCalledWith({
      endpoint: "https://push/neu",
      keys: { p256dh: "p", auth: "a" },
      quiet: { from: 22, to: 7, tzOffsetMinutes: new Date().getTimezoneOffset() },
      done: true,
      locale: "en",
    });
  });

  it("bestehendes Abo bleibt; die alte Endpunkt-Adresse wird nur gemeldet, wenn sie eine andere ist", async () => {
    const existing: Sub = { endpoint: "https://push/alt", toJSON: () => ({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => true };
    const { subscribe } = browser({ permission: "granted", existing });
    const report = vi.spyOn(hubApi, "pushSubscribe").mockResolvedValue({ ok: true });
    await subscribeThisDevice(PUBLIC_KEY, "https://push/alt");
    expect(subscribe).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" }, quiet: null, done: false, locale: "en" });
    await subscribeThisDevice(PUBLIC_KEY, "https://push/vorher");
    expect(report).toHaveBeenLastCalledWith({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" }, oldEndpoint: "https://push/vorher", quiet: null, done: false, locale: "en" });
  });

  it("bittet um Erlaubnis, wenn noch nicht entschieden", async () => {
    browser({ permission: "asked", requestAnswer: "granted" });
    const report = vi.spyOn(hubApi, "pushSubscribe").mockResolvedValue({ ok: true });
    await subscribeThisDevice(PUBLIC_KEY);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

describe("unsubscribeThisDevice und resyncPush", () => {
  beforeEach(() => fakeStorage({ "ancientvoid.token": "test-token" }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("ohne Abo gibt es nichts abzumelden; mit Abo meldet der Hub ab, dann der Browser", async () => {
    browser({ permission: "granted" });
    const report = vi.spyOn(hubApi, "pushUnsubscribe").mockResolvedValue({ ok: true });
    await unsubscribeThisDevice();
    expect(report).not.toHaveBeenCalled();
    const unsubscribe = vi.fn(async () => true);
    browser({ permission: "granted", existing: { endpoint: "https://push/alt", toJSON: () => ({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" } }), unsubscribe } });
    await unsubscribeThisDevice();
    expect(report).toHaveBeenCalledWith("https://push/alt");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("resync: ohne Unterstützung, ohne Abo oder ohne Schlüssel passiert nichts", async () => {
    vi.stubGlobal("navigator", { language: "de-DE" });
    vi.stubGlobal("window", {});
    const report = vi.spyOn(hubApi, "pushSubscribe").mockResolvedValue({ ok: true });
    await resyncPush();
    browser({ permission: "granted", registration: false });
    await resyncPush();
    browser({ permission: "granted" });
    vi.spyOn(hubApi, "push").mockResolvedValue({ enabled: false, publicKey: null, subscriptions: [] } as never);
    await resyncPush();
    expect(report).not.toHaveBeenCalled();
  });

  it("resync nach App-Start: bestehendes Abo wird mit dem Schlüssel des Hubs erneut gemeldet", async () => {
    const existing: Sub = { endpoint: "https://push/alt", toJSON: () => ({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => true };
    const { subscribe } = browser({ permission: "granted", existing });
    vi.spyOn(hubApi, "push").mockResolvedValue({ enabled: true, publicKey: PUBLIC_KEY, subscriptions: [] } as never);
    const report = vi.spyOn(hubApi, "pushSubscribe").mockResolvedValue({ ok: true });
    await resyncPush();
    expect(subscribe).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" }, quiet: null, done: false, locale: "de" });
  });

  it("resync: ein verlorenes Abo wird von selbst neu angelegt und ersetzt das alte am Hub", async () => {
    browser({ permission: "granted", existing: { endpoint: "https://push/alt", toJSON: () => ({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => true } });
    vi.spyOn(hubApi, "push").mockResolvedValue({ enabled: true, publicKey: PUBLIC_KEY, subscriptions: [] } as never);
    const report = vi.spyOn(hubApi, "pushSubscribe").mockResolvedValue({ ok: true });
    await subscribeThisDevice(PUBLIC_KEY);
    const { subscribe } = browser({ permission: "granted", existing: null });
    await resyncPush();
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ endpoint: "https://push/neu", oldEndpoint: "https://push/alt" }));
    await resyncPush();
    expect(report.mock.lastCall![0]).not.toHaveProperty("oldEndpoint");
  });

  it("resync: scheitert der Hub beim Ersetzen, nennt der nächste Versuch das alte Abo noch", async () => {
    fakeStorage({ "ancientvoid.token": "test-token", "ancientvoid.pushEndpoint": "https://push/alt" });
    browser({ permission: "granted" });
    vi.spyOn(hubApi, "push").mockResolvedValue({ enabled: true, publicKey: PUBLIC_KEY, subscriptions: [] } as never);
    const report = vi.spyOn(hubApi, "pushSubscribe").mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true });
    await resyncPush();
    await resyncPush();
    expect(report).toHaveBeenCalledTimes(2);
    expect(report.mock.lastCall![0]).toMatchObject({ endpoint: "https://push/neu", oldEndpoint: "https://push/alt" });
  });

  it("wer Push ausschaltet, bekommt es nicht zurück — auch wenn das Abo schon verloren war", async () => {
    fakeStorage({ "ancientvoid.token": "test-token", "ancientvoid.pushEndpoint": "https://push/alt" });
    const { subscribe } = browser({ permission: "granted" });
    vi.spyOn(hubApi, "push").mockResolvedValue({ enabled: true, publicKey: PUBLIC_KEY, subscriptions: [] } as never);
    const off = vi.spyOn(hubApi, "pushUnsubscribe").mockResolvedValue({ ok: true });
    await unsubscribeThisDevice();
    expect(off).toHaveBeenCalledWith("https://push/alt");
    await resyncPush();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("resync: ein nicht erreichbarer Hub bleibt ohne Folge", async () => {
    const existing: Sub = { endpoint: "https://push/alt", toJSON: () => ({ endpoint: "https://push/alt", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => true };
    browser({ permission: "granted", existing });
    vi.spyOn(hubApi, "push").mockRejectedValue(new Error("offline"));
    const report = vi.spyOn(hubApi, "pushSubscribe").mockResolvedValue({ ok: true });
    await expect(resyncPush()).resolves.toBeUndefined();
    expect(report).not.toHaveBeenCalled();
  });
});
