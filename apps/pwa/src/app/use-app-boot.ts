import { useEffect, useState } from "preact/hooks";
import { classifyGateError, gateMessage, lastHubContact } from "./token-gate.ts";
import { tApp } from "./i18n.ts";
import { installPushPresence } from "./push-presence.ts";
import type { AppApi } from "./api.ts";

/** Was der Start von außerhalb liest. main.tsx reicht alles herein, was an `shared/api.ts`
 * und `shared/push.ts` hängt: diese Module sind nur dort baseline, neue Dateien unter app/
 * dürfen sie nicht importieren (Grenzregel `shared-nur-ausnahmeliste`, EPIC-P112). */
type AppBootDeps = {
  hubApi: Pick<AppApi, "adapters" | "fleetHello">;
  resyncPush: () => Promise<void>;
  getToken: () => string;
  isAuthError: (err: unknown) => boolean;
  setSelfHostId: (hostId: string | null) => void;
};

/** Start der App: Token-Gate (adapters() ist der erste echte, geschützte Aufruf), Host-Id
 * dieses Hubs und Push-Neuanmeldung. */
export function useAppBoot({ hubApi, resyncPush, getToken, isAuthError, setSelfHostId }: AppBootDeps) {
  const [ready, setReady] = useState(false);
  const [gateError, setGateError] = useState("");
  // EPIC-P6: know this hub's host id before any session opens, so its own
  // sessions keep short links and direct calls.
  const becomeReady = () => {
    // Token validation is the login gate; fleet discovery must not keep the
    // user on the token form when a peer or local handshake is slow.
    setReady(true);
    void hubApi
      .fleetHello()
      .then((h) => setSelfHostId(h.hostId))
      .catch(() => setSelfHostId(null));
  };

  useEffect(() => {
    // BUG-0006 (part 2): /api/health is deliberately open (tailnet
    // monitoring) — using it here to decide "ready" meant this always
    // succeeded regardless of whether a valid token existed, so
    // TokenGate could never actually appear for a device without one.
    // adapters() is a real, token-protected endpoint.
    // BUG-0015 / T8.2: offline (no network, 503 from the service worker) is
    // not a wrong token — with a token, start on the cached data.
    hubApi
      .adapters()
      .then(() => {
        void becomeReady();
        // T8.3: a rotated push subscription is registered again.
        void resyncPush();
        installPushPresence();
        navigator.serviceWorker?.addEventListener("message", (e) => {
          const msg = e.data as { type?: string; url?: string };
          if (msg?.type === "ancientvoid:push-resubscribe") void resyncPush();
          // Notification tap in an already open app: route by hash (navigate() is unreliable on mobile).
          if (msg?.type === "ancientvoid:navigate" && msg.url?.startsWith("/#")) location.hash = msg.url.slice(1);
        });
        // A phone suspends the app for hours; re-register the subscription when it comes back.
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") void resyncPush();
        });
      })
      .catch((err) => {
        if (getToken() && !isAuthError(err)) void becomeReady();
        else {
          setReady(false);
          // BUG-0054: a rejected stored token used to leave the gate silent.
          if (getToken()) setGateError(gateMessage(classifyGateError(err), err instanceof Error ? err.message : tApp("app.login_rejected"), lastHubContact()));
        }
      });
  }, []);

  return { ready, setReady, gateError, becomeReady };
}
