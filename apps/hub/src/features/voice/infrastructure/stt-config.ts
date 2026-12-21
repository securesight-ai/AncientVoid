import type { VoiceIo } from "../application/ports.ts";
import type { SttConfig } from "../application/api.ts";

/**
 * BUG-0216: Uebersetzt `stt` aus der Konfig-Datei in das Sprachmodul.
 *
 * Der Grund fuer eine eigene Datei ist nicht Schoheit, sondern der Diebstahl durch
 * die Mitte: Routes und Stream-Client lesen `stt.streaming.engine` beide richtig,
 * der Schluessel ist aber im Handanlegen des Objekts unter den Tisch gefallen — jedes
 * streamende Diktat endete mit dem fremden Produktnamen. Hier liegt die ganze Weitergabe
 * an einer Stelle, und die Unit (`apps/hub/test/modules/voice/stt-wiring.test.ts`) haelt
 * sie vollstaendig.
 * EPIC-P112 T112.144: Homedir-Auflösung ist eine Env-Operation — deshalb infrastructure.
 */
/** Der Abschnitt `stt` der Hub-Config (Strukturspiegel des Schemas in `infrastructure/config.ts`). */
export interface SttFileConfig {
  url: string;
  engine: string;
  language: string;
  vocabulary: string;
  timeoutMs: number;
  streaming?: { url: string; endpointingMs: number; apiKeyFile?: string | undefined; engine?: string | undefined } | undefined;
}

export function sttModuleConfig(stt: SttFileConfig | undefined, io: VoiceIo): SttConfig | undefined {
  if (!stt) return undefined;
  return {
    url: stt.url,
    engine: stt.engine,
    language: stt.language,
    vocabulary: stt.vocabulary,
    timeoutMs: stt.timeoutMs,
    ...(stt.streaming
      ? {
          streaming: {
            url: stt.streaming.url,
            endpointingMs: stt.streaming.endpointingMs,
            ...(stt.streaming.engine ? { engine: stt.streaming.engine } : {}),
            ...(stt.streaming.apiKeyFile
              ? { apiKeyFile: io.resolveHomePath(stt.streaming.apiKeyFile) }
              : {}),
          },
        }
      : {}),
  };
}
