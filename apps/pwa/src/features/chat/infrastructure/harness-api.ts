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
  label?: string;
  enabled?: boolean;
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

function adapterName(id: string): string {
  return id.split(/[-_]+/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

function adapterInfo(row: AdapterRow, models: readonly ChatModelOption[], defaultModel: string | null): ChatHarnessInfo {
  const features = row.capabilities?.features ?? {};
  return {
    id: row.id,
    label: row.label ?? adapterName(row.id),
    permissionModes: [...(features.permissionModes ?? [])],
    models: [...models],
    defaultModel,
    modelSwitch: features.modelSwitch === true,
  };
}

async function loadModels(http: Http, adapterId: string): Promise<{ models: readonly ChatModelOption[]; defaultModel: string | null }> {
  try {
    const modelRow = await http.api<ModelRow>(`/api/adapters/${encodeURIComponent(adapterId)}/models`);
    return { models: modelRow.models ?? [], defaultModel: modelRow.defaultModel ?? null };
  } catch {
    // Kein Katalog ist besser als eine erfundene Modelliste. Die Fläche zeigt dann nur
    // das aktuell belegte Modell.
    return { models: [], defaultModel: null };
  }
}

function createChatHarnessPort(deps: { http: Http }): ChatHarnessPort {
  const http = deps.http;
  return {
    async list(): Promise<ChatHarnessInfo[]> {
      try {
        const rows = await http.api<AdapterRow[]>("/api/adapters");
        const usable = rows.filter((row) => row.enabled !== false);
        return Promise.all(usable.map(async (row) => {
          const loaded = await loadModels(http, row.id);
          return adapterInfo(row, loaded.models, loaded.defaultModel);
        }));
      } catch {
        return [];
      }
    },
    async info(adapterId: string): Promise<ChatHarnessInfo | null> {
      try {
        const rows = await http.api<AdapterRow[]>("/api/adapters");
        const adapter = rows.find((row) => row.id === adapterId);
        if (!adapter) return null;
        const loaded = await loadModels(http, adapterId);
        return adapterInfo(adapter, loaded.models, loaded.defaultModel);
      } catch {
        return null;
      }
    },
  };
}

export const chatHarness = createChatHarnessPort({ http: appHttp });
