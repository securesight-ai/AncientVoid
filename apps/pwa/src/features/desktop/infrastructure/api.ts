import type { Http } from "../../../shared/session/http.ts";
import type { DesktopAction, DesktopActionBody, DesktopClient } from "../application/ports.ts";

/** Feature-eigene Desktop-HTTP-Methoden (aus shared/api.ts herausgelöst, T112.64). */
export function createDesktopHttpClient({ api }: Http): DesktopClient {
  return {
    state: () => api("/api/desktop"),
    action: (body: DesktopActionBody) =>
      api<DesktopAction>("/api/desktop/actions", { method: "POST", body: JSON.stringify(body) }),
    cancel: (id) =>
      api<DesktopAction>(`/api/desktop/actions/${id}/cancel`, { method: "POST", body: "{}" }),
  };
}
