import type { LoopInfo, LoopTarget, ModelOption, SteerInput } from "@ancientvoid/contracts";

/** T26.6: feste Allowlist der Factory-Befehle. */
export interface FactoryCommandBody {
  command: "end_run" | "resume" | "set_mode";
  modus?: "a" | "b";
  provider?: "anthropic" | "zai";
  confirm?: boolean;
}

interface LoopAck {
  ok: boolean;
  detail?: string;
}

/** Eigene Hub-Aufrufe der Loops (je Host). */
export interface LoopsClient {
  loops(): Promise<LoopInfo[]>;
  loopTargets(id: string, project: string): Promise<LoopTarget[]>;
  factoryCommand(id: string, body: FactoryCommandBody): Promise<LoopAck>;
}

/** Was das Panel von der Session-Fläche braucht. */
export interface LoopSessionApi {
  steer(id: string, input: SteerInput): Promise<LoopAck>;
  session(id: string): Promise<{ status: string }>;
}

export interface LoopCatalog {
  adapterModels(id: string): Promise<{ models: ModelOption[] | null; defaultModel: string | null; customIds?: string[] }>;
}

export type LoopPickerApi = Pick<LoopsClient, "loops" | "loopTargets"> & LoopCatalog;
