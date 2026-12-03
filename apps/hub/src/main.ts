#!/usr/bin/env node
/**
 * Hub-Einstieg — nur Composition-Aufrufe (ADR-0146 / T101.14).
 * Boot-Logik liegt in hub-boot.ts, bis T101.34 startAll/stopAll einführt.
 */
import { createJsonLogger } from "@ancientvoid/core";
import { wireVault } from "./composition/vault.ts";
import { bootHub, getReleaseHubPidLock } from "./hub-boot.ts";

bootHub({ wireVault }).catch(async (err) => {
  await getReleaseHubPidLock()?.();
  createJsonLogger({ fields: { service: "ancientvoid-hub" } }).error("fatal", {
    err: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
