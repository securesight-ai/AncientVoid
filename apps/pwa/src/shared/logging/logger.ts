import type { HubLogger, LogFields } from "@ancientvoid/contracts";

/**
 * PWA-Logger (EPIC-P101 T101.10 / shared/logging). Browser-seitig, gleiche
 * HubLogger-Oberfläche wie der Hub — Secrets gehören nicht in die Felder.
 */
export function createLogger(prefix = ""): HubLogger {
  const tag = prefix ? `${prefix} ` : "";
  return {
    debug: (msg, fields) => console.debug(`${tag}${msg}`, fields ?? ""),
    info: (msg, fields) => console.info(`${tag}${msg}`, fields ?? ""),
    warn: (msg, fields) => console.warn(`${tag}${msg}`, fields ?? ""),
    error: (msg, fields) => console.error(`${tag}${msg}`, fields ?? ""),
    child: (fields: LogFields) => {
      const scope = typeof fields.scope === "string" ? String(fields.scope) : prefix;
      return createLogger(scope ? `[${scope}]` : "");
    },
  };
}

/** Standard-Logger der PWA; Features holen sich bei Bedarf `.child({ scope })`. */
export const defaultLogger: HubLogger = createLogger("ancientvoid");
