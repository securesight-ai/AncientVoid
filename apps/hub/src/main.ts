#!/usr/bin/env node
/**
 * Hub-Einstieg — nur Composition (ADR-0146 / EPIC-P101 T101.34):
 * wire…(), startAll, stopAll.
 */
import { createJsonLogger } from "./shared/logging/index.ts";
import { enableCompileCache, flushCompileCache } from "node:module";
import { getReleaseHubPidLock } from "./composition/runtime.ts";
import { startAll, stopAll } from "./composition/lifecycle.ts";

// K7: Der große Importgraph muss auch nach SIGKILL wiederverwendbar sein.
enableCompileCache();
const { wireHub } = await import("./composition/hub.ts");
flushCompileCache();

const logger = createJsonLogger({ fields: { service: "ancientvoid-hub" } });

wireHub()
  .then(async (hub) => {
    await startAll(hub.startup);
    const shutdown = async (sig: string) => {
      logger.info("shutting down", { signal: sig });
      await stopAll(hub.shutdown);
      process.exit(0);
    };
    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
  })
  .catch(async (err) => {
    await getReleaseHubPidLock()?.();
    logger.error("fatal", {
      err: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
