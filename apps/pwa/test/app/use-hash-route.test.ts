import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../support/hook-runtime.ts")).hooks);

// Dynamisch: `vi.mock` muss zuerst stehen, sonst bindet der Router die echten Hooks.
const { renderHook, settle } = await import("../support/hook-runtime.ts");
const { useHashRoute } = await import("../../src/app/use-hash-route.ts");
const { clearViewHistory } = await import("../../src/app/nav-history.ts");

type Session = { id: string };

/** Die Antwort des Hubs bleibt aus, bis der Test sie liefert — wie ein langsamer Hub. */
function verspätet<T>() {
  const { promise, resolve: lösen, reject: scheitern } = Promise.withResolvers<T>();
  return { versprechen: promise, lösen, scheitern };
}

/** Der Router mit Adresse und Fenster als Ereignisquelle; `hin` wechselt die Adresse wie der Browser (popstate, dann hashchange). */
function router(mit: { session: () => Promise<Session> }) {
  const fenster = new EventTarget();
  const adresse = { hash: "" };
  vi.stubGlobal("window", fenster);
  vi.stubGlobal("location", adresse);
  const view = renderHook(() => useHashRoute<Session>({ ready: true, hostApi: () => mit }));
  const hin = (hash: string) => {
    adresse.hash = hash;
    fenster.dispatchEvent(new Event("popstate"));
    fenster.dispatchEvent(new Event("hashchange"));
  };
  return { view, hin };
}

const übersicht = { view: "list", page: "dashboard" };

describe("useHashRoute: die Antwort gehört zu ihrer Adresse (BUG-0489)", () => {
  beforeEach(() => clearViewHistory());
  afterEach(() => vi.unstubAllGlobals());

  it("lösst die Session unter ihrer Adresse ein", async () => {
    const antwort = verspätet<Session>();
    const { view, hin } = router({ session: () => antwort.versprechen });
    hin("#/sessions/s1");
    antwort.lösen({ id: "s1" });
    await settle();
    expect(view.rerender().route).toEqual({ view: "tail", session: { id: "s1" } });
  });

  it("eine verspätete Antwort öffnet die Session nicht wieder, nachdem die Adresse gewechselt ist", async () => {
    const antwort = verspätet<Session>();
    const session = vi.fn(() => antwort.versprechen);
    const { view, hin } = router({ session });
    hin("#/sessions/s1");
    expect(session).toHaveBeenCalledTimes(1);
    hin("#/");
    expect(view.rerender().route).toEqual(übersicht);
    antwort.lösen({ id: "s1" });
    await settle();
    expect(view.rerender().route).toEqual(übersicht);
  });

  it("ein verspäteter Fehlschlag meldet die Session nicht auf einer anderen Seite", async () => {
    const antwort = verspätet<Session>();
    const { view, hin } = router({ session: () => antwort.versprechen });
    hin("#/sessions/s1");
    hin("#/");
    antwort.scheitern(Object.assign(new Error("Session nicht gefunden"), { status: 404 }));
    await settle();
    expect(view.rerender().route).toEqual(übersicht);
  });
});
