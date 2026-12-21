/**
 * EPIC-P106 T106.55: Fabric verdrahten — Store/Service bauen und Routen registrieren.
 * Kein Feld in Route-Deps; HubAppDeps.fabric bleibt für Tests und legacy.ts.
 */
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { defaultDarkFactoryIo, type DarkFactory, type DarkFactoryIo } from "../features/dark-factory/index.ts";
import type { FabricCreateGate, FabricHash } from "../features/fabric/application/ports.ts";
import { createFabricFeature, type FabricFeature } from "../features/fabric/index.ts";
import { FabricTicker } from "../features/fabric/application/ticker.ts";
import { FabricService } from "../features/fabric/application/service.ts";
import { FabricControlFileStore } from "../features/fabric/infrastructure/control-store.ts";
import { FabricProjectStore } from "../features/fabric/infrastructure/store.ts";

export type { FabricService };

const sha256Hash: FabricHash = {
  digest: (value) => `sha256:${createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex")}`,
};

/** Ref wie `main` oder `release/1.2` — nichts, was git als Schalter liest oder aus dem Repo hinausführt. */
const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;

/**
 * T96.14 S2: Not-Aus, Allowlist und Basis-SHA des Anlegens kommen aus der Dark Factory
 * (`darkFactory.enabled`/`projects`, frisch gelesen) — keine zweite Config. Die Basis liest der Hub selbst
 * (`git rev-parse origin/<ref>`), nie der Client.
 */
export function wireFabricCreateGate(input: { darkFactory: Pick<DarkFactory, "settings" | "allowsProject">; io?: DarkFactoryIo }): FabricCreateGate {
  const io = input.io ?? defaultDarkFactoryIo();
  return {
    enabled: () => {
      const settings = input.darkFactory.settings();
      return settings.ok && settings.config.enabled;
    },
    policyRef: () => "fabric-v1",
    tickSeconds: () => {
      const settings = input.darkFactory.settings();
      return settings.ok ? settings.config.triggerPollSeconds : 60;
    },
    async resolveTarget(project, targetRef) {
      if (!input.darkFactory.allowsProject(project)) {
        return { ok: false, code: "project_not_allowed", reason: "Projekt steht nicht in darkFactory.projects" };
      }
      if (!SAFE_REF.test(targetRef) || targetRef.includes("..")) {
        return { ok: false, code: "base_unresolved", reason: "targetRef ist kein zulässiger Branchname" };
      }
      let repo: string;
      try {
        repo = io.realpathSync(resolve(project));
      } catch {
        return { ok: false, code: "base_unresolved", reason: "Projektpfad nicht lesbar" };
      }
      try {
        await io.run(["git", "fetch", "--quiet", "origin", targetRef], repo).catch(() => "");
        const out = await io.run(["git", "rev-parse", "--verify", "--end-of-options", `origin/${targetRef}^{commit}`], repo);
        const baseSha = out.trim();
        if (!/^[0-9a-f]{40}$/.test(baseSha)) return { ok: false, code: "base_unresolved", reason: "Basis-SHA nicht lesbar" };
        return { ok: true, repo, baseSha };
      } catch {
        return { ok: false, code: "base_unresolved", reason: `origin/${targetRef} nicht auflösbar` };
      }
    },
  };
}

/** Persistenter Fabric-Dienst unter `<dataDir>/fabric` (K7). */
export function wireFabricService(input: { dataDir: string }): FabricService {
  const root = resolve(input.dataDir, "fabric");
  return new FabricService(new FabricProjectStore(root), { control: new FabricControlFileStore(root), hash: sha256Hash });
}

/** T96.14 S4: der Takt, der die Fabric-Projekte reconciled — gestartet/gestoppt im Hub-Lebenszyklus. */
export function wireFabricTicker(input: { fabric: FabricService; log?: (line: string) => void }): FabricTicker {
  return new FabricTicker({
    run: (at) => input.fabric.runCycle(at),
    seconds: () => input.fabric.tickSeconds(),
    ...(input.log ? { log: input.log } : {}),
  });
}

/** Composition Root: Feature mit Dienst oder ohne (dann 501). */
export function wireFabric(input: { service: FabricService | null }): FabricFeature {
  return createFabricFeature({ service: input.service });
}
