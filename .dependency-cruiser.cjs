/**
 * EPIC-P101 Feature-Schichten (ADR-0146); die ADR-0020-Regeln für `packages/core` sind mit dem Paket entfallen (EPIC-P106 T106.67).
 * Checked by `npm run check:arch`. Change rules with the matching ADR.
 *
 * P101 layer/DI rules (T101.3) + P112: domain-rein, application-ohne-infra,
 * application-ohne-io, presentation-ohne-infra, presentation-ohne-io, features-isoliert,
 * verdrahtung-nur-in-composition, composition-nur-aus-main, keine-di-container,
 * features-nicht-in-app, shared-nur-ausnahmeliste. Fixture violations: test/fixtures/arch/.
 */
const fs = require("node:fs");
const path = require("node:path");

/** Optional prefix so the same rules also match intentional fixtures. */
const FIX = "(?:test/fixtures/arch/)?";
const F = `^${FIX}apps/(hub|pwa)/src/features/([^/]+)/`;

/**
 * Allowed shared/ subdirs from `.shared-allowlist.json` when present.
 * Empty allowlist (T101.9 scaffolding before ADR-0146 acceptance + Code-Owner
 * PR) falls back to the human-decided exceptions (E1/E2, 03.12.2026):
 * logging, session, ui, i18n.
 */
function sharedAllowlistPathNot() {
  const decided = ["logging", "session", "ui", "i18n"];
  const file = path.join(__dirname, ".shared-allowlist.json");
  let names = decided;
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const list = Array.isArray(raw) ? raw : (raw.entries ?? raw.paths ?? []);
    const parsed = list
      .map((entry) => {
        if (typeof entry === "string") return entry;
        if (entry && typeof entry.path === "string") return entry.path;
        return "";
      })
      .map((p) => p.replace(/^shared\//, "").replace(/\/$/, ""))
      .filter(Boolean);
    if (parsed.length > 0) names = parsed;
  } catch (err) {
    if (err && err.code !== "ENOENT") throw err;
  }
  const alt = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return `^${FIX}apps/[^/]+/src/shared/(?:${alt})(?:/|$)`;
}

module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "No import cycles (type-only imports count when tsPreCompilationDeps is on).",
      from: {},
      to: { circular: true },
    },
    {
      name: "contracts-stand-alone",
      severity: "error",
      comment: "Contracts import nothing else from this repo.",
      from: { path: "^packages/contracts/src/" },
      to: { path: "^(apps|packages)/", pathNot: "^packages/contracts/" },
    },
    {
      name: "adapters-only-contracts",
      severity: "error",
      comment: "Adapters see the hub only through contracts (AdapterContext isolation).",
      from: { path: "^packages/adapters/[^/]+/src/" },
      to: { path: "^(apps/|packages/workers/)" },
    },
    {
      name: "loops-only-contracts",
      severity: "error",
      comment: "EPIC-P19 / AC-P19-6: Loop-Connectoren sehen den Hub nur über @ancientvoid/contracts, nie workers oder server.",
      from: { path: "^packages/loops/[^/]+/src/" },
      to: { path: "^(apps/|packages/(workers|adapters)/)" },
    },
    {
      name: "broker-stands-alone",
      severity: "error",
      comment: "EPIC-P97 / ADR-0139: the broker is installed as root-owned files of its own; it uses Node and nothing from this repo.",
      from: { path: "^apps/broker/src/" },
      to: { path: "^(apps|packages|node_modules)/", pathNot: "^apps/broker/" },
    },
    {
      name: "pwa-no-hub-internals",
      severity: "error",
      comment: "The PWA talks to the hub over HTTP/WS only; it mirrors the types it needs.",
      from: { path: "^apps/pwa/" },
      to: { path: "^(packages/(workers|adapters)|apps/(hub|hubctl|broker|gateway-mcp))/" },
    },
    {
      name: "pwa-shared-below-features",
      severity: "error",
      comment: "apps/pwa/src/shared is used by features and app, never the other way round.",
      from: { path: "^apps/pwa/src/shared/" },
      to: { path: "^apps/pwa/src/(features|app)/" },
    },

    // --- EPIC-P101 Feature-Schichten (ADR-0146) ---
    {
      name: "domain-rein",
      severity: "error",
      comment: "domain/ stays pure: only own domain/ and @ancientvoid/contracts.",
      from: { path: F + "domain/" },
      to: {
        pathNot: [
          `^${FIX}apps/$1/src/features/$2/domain/`,
          "^packages/contracts/",
          "^node_modules/@ancientvoid/contracts",
          "^@ancientvoid/contracts",
        ],
      },
    },
    {
      name: "application-ohne-infra",
      severity: "error",
      comment: "application/ must not import infrastructure/ or presentation/.",
      from: { path: F + "application/" },
      to: { path: "/(infrastructure|presentation)/" },
    },
    {
      name: "application-ohne-io",
      severity: "error",
      comment:
        "P112 T112.3 / M1: application/ ohne I/O-Module (path/url erlaubt; crypto zählt; util nur type-only → dependencyTypesNot type-only). fetch/Browser: ESLint.",
      from: { path: F + "application/" },
      to: {
        dependencyTypes: ["core", "npm", "local"],
        dependencyTypesNot: ["type-only"],
        path: "^(?:node:)?(?:fs|fs/promises|child_process|net|http|https|http2|dgram|dns|dns/promises|os|sqlite|tls|readline|worker_threads|cluster|crypto|util)$",
      },
    },
    {
      name: "presentation-ohne-infra",
      severity: "error",
      comment: "presentation/ must not import infrastructure/ (use application ports).",
      from: { path: F + "presentation/" },
      to: { path: "/infrastructure/" },
    },
    {
      name: "presentation-ohne-io",
      severity: "error",
      comment: "presentation/ does no file or process I/O (node:fs, child_process): go through application ports.",
      from: { path: F + "presentation/" },
      to: { dependencyTypes: ["core"], path: "^(?:node:)?(?:fs|fs/promises|child_process)$" },
    },
    {
      name: "features-isoliert",
      severity: "error",
      comment: "D1: no imports between features (types included via tsPreCompilationDeps).",
      from: { path: F },
      to: {
        path: `^${FIX}apps/(hub|pwa)/src/features/[^/]+/`,
        pathNot: `^${FIX}apps/$1/src/features/$2/`,
      },
    },
    {
      name: "verdrahtung-nur-in-composition",
      severity: "error",
      comment: "D2: only composition/main (hub), app/ (pwa) or hubctl (T112.115, nur index.ts) may import a feature's public surface or infrastructure.",
      from: {
        pathNot: [
          `^${FIX}apps/hub/src/(composition/|main\\.ts$)`,
          `^${FIX}apps/pwa/src/app/`,
          `^${FIX}apps/hubctl/src/`, // T112.115: hubctl ist presentation; N20 prüft, dass nur index.ts importiert wird
          `^${FIX}apps/(hub|pwa)/src/features/`,
        ],
      },
      to: {
        path: `^${FIX}apps/(hub|pwa)/src/features/[^/]+/(index\\.ts$|infrastructure/)`,
      },
    },
    {
      name: "composition-nur-aus-main",
      severity: "error",
      comment: "D3: only the entry points (hub main.ts, hub index.ts = öffentliche Tür/createHubApp, hubctl cli.ts) and composition/ itself may import composition/ (ADR-0146: jeder Einstiegspunkt ist Composition Root; app.ts entfällt mit P112 T112.12).",
      from: { pathNot: `^${FIX}apps/(hub/src/(composition/|main\\.ts$|index\\.ts$)|hubctl/src/cli\\.ts$)` },
      to: { path: `^${FIX}apps/hub/src/composition/` },
    },
    {
      name: "keine-di-container",
      severity: "error",
      comment: "D6: no DI container libraries (tsyringe, inversify, typedi, awilix, @nestjs/*).",
      from: {},
      to: {
        // Bare unresolved name or resolved node_modules path.
        path: "(?:^|/)node_modules/(?:@nestjs/[^/]+|(?:tsyringe|inversify|typedi|awilix))(?:/|$)|^(?:tsyringe|inversify|typedi|awilix)$|^@nestjs/",
      },
    },
    {
      name: "features-nicht-in-app",
      severity: "error",
      comment: "Features must not import from app/ (app would become a hidden shared/).",
      from: { path: F },
      to: { path: `^${FIX}apps/pwa/src/app/` },
    },
    {
      name: "shared-nur-ausnahmeliste",
      severity: "error",
      comment: "shared/ only for paths listed in .shared-allowlist.json (or decided E1/E2 fallback).",
      from: { path: `^${FIX}apps/(hub|pwa)/src/` },
      to: {
        path: `^${FIX}apps/(hub|pwa)/src/shared/`,
        pathNot: sharedAllowlistPathNot(),
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // doNotFollow keeps npm packages as edges (needed for keine-di-container);
    // exclude must not drop node_modules or that rule never fires.
    // Keep package/app unit-test trees out; do not exclude repo-root test/fixtures/arch/.
    exclude: {
      // `(?:^|/)` — Modulpfade sind relativ ohne führenden Slash (`apps/hub/test/...`).
      path: "(/dist/|/dist-e2e/|\\.test\\.ts$|\\.test\\.tsx$|(?:^|/)(?:packages|apps)/[^/]+/test/)",
    },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
  },
};
