import { appHttp, type Http } from "../../../shared/session/http.ts";
import type { ChatHarnessInfo, ChatHarnessPort, ChatModelOption } from "../application/ports.ts";

/**
 * Chat-Fassade — Adapterfähigkeiten und belegte Modellkataloge.
 *
 * Die Auswahl zeigt nur, was der Hub tatsächlich meldet: registrierte Adapter, deren
 * Freigabemodi und deren Modellkatalog. Modelle werden nicht frei getippt, sonst würde die
 * Oberfläche Modi versprechen, die der Harness nicht ausführen kann.
 */
interface AdapterRow {
  id: string;
  capabilities?: {
    features?: {
      permissionModes?: readonly string[];
      modelSwitch?: boolean;
    };
  };
}

interface ModelRow {
  models?: readonly ChatModelOption[] | null;
  defaultModel?: string | null;
  customIds?: readonly string[];
  catalogError?: string;
}

function createChatHarnessPort(deps: { http: Http }): ChatHarnessPort {
  const http = deps.http;
  return {
    async info(adapterId: string): Promise<ChatHarnessInfo | null> {
      try {
        const rows = await http.api<AdapterRow[]>("/api/adapters");
        const adapter = rows.find((row) => row.id === adapterId);
        if (!adapter) return null;
        const features = adapter.capabilities?.features ?? {};
        let models: readonly ChatModelOption[] = [];
        let defaultModel: string | null = null;
        try {
          const modelRow = await http.api<ModelRow>(`/api/adapters/${encodeURIComponent(adapterId)}/models`);
          models = modelRow.models ?? [];
          defaultModel = modelRow.defaultModel ?? null;
        } catch {
          // Kein Katalog ist besser als eine erfundene Modelliste. Die Fläche zeigt dann nur
          // das aktuell belegte Modell.
        }
        return {
          permissionModes: [...(features.permissionModes ?? [])],
          models: [...models],
          defaultModel,
          modelSwitch: features.modelSwitch === true,
        };
      } catch {
        return null;
      }
    },
  };
}

export const chatHarness = createChatHarnessPort({ http: appHttp });
