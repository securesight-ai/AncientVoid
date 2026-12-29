import type { DesktopAppStart, DesktopAppsState } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { AppsLauncherPort } from "../application/ports.ts";

/** EPIC-P125 (ADR-0167): die Wege zum Starter am Rechner des Hubs. Ein nicht erfolgreicher Start trägt seinen Grund. */
export function createDesktopAppsHttpClient(http: Http): AppsLauncherPort {
  return {
    studio: (path, init) => http.apiResponse("/api/apps/studio/" + path, init),
    state: () => http.api<DesktopAppsState>("/api/apps/desktop"),
    async start(desktopId) {
      try {
        return await http.api<DesktopAppStart>(`/api/apps/desktop/${encodeURIComponent(desktopId)}/start`, { method: "POST" });
      } catch (error) {
        const reason = startReason(error);
        // Fehlt die Kennung oder der Starter, sagt die Oberfläche es mit eigenen Worten; nur ein gescheiterter Start braucht den Text des Hubs.
        return { ok: false, reason, detail: reason === "failed" ? startDetail(error) : null };
      }
    },
    // T125.5: Das Symbol kommt als Datei vom Hub. Ohne Symbol antwortet er 404, und `apiResponse` wirft —
    // dann bleibt es beim Symbol der Liste; ein Symbol ist keine Meldung wert, auch nicht bei einem Netzfehler.
    async icon(desktopId) {
      try {
        return await (await http.apiResponse(`/api/apps/desktop/${encodeURIComponent(desktopId)}/icon`)).blob();
      } catch {
        return null;
      }
    },
  };
}

type StartFailure = Extract<DesktopAppStart, { ok: false }>;

/** Der Hub antwortet 404 für eine fehlende Kennung, 501 ohne Starter; alles andere ist ein gescheiterter Start. */
function startReason(error: unknown): StartFailure["reason"] {
  const status = typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : 0;
  return status === 404 ? "not-found" : status === 501 ? "unavailable" : "failed";
}

function startDetail(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "detail" in error && typeof error.detail === "string" && error.detail !== "") return error.detail;
  return error instanceof Error && error.message !== "" ? error.message : null;
}
