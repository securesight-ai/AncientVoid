import type { NetzDiensteReport, NetzDatenorteReport, NetzStateReport } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { NetzApi } from "../application/ports.ts";

/** Feature-eigene Netz-HTTP-Methoden — die drei Les-Routen des Cockpits. */
export function createNetzHttpClient({ api }: Http): NetzApi {
  return {
    zustand: () => api<NetzStateReport>("/api/netz/state"),
    dienste: () => api<NetzDiensteReport>("/api/netz/dienste"),
    datenorte: (klasse) => api<NetzDatenorteReport>(`/api/netz/datenorte${klasse ? `?klasse=${klasse}` : ""}`),
  };
}
