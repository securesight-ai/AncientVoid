/**
 * EPIC-P101 T101.6 — shared rule table for editor boundary checks.
 *
 * Spike (2026-12-03): eslint-plugin-boundaries@7.4.5 loads on ESLint 10 Flat
 * Config and enforces layer / feature / DI policies with path resolution.
 * Gap: `element.type.noneOf` selectors throw inside the plugin
 * (`template.replaceAll is not a function`), so verdrahtung-nur-in-composition
 * is covered by generated `no-restricted-imports` from this same table.
 *
 * Product lint stays green: rules target the four-layer folders and hub
 * wiring paths that do not exist yet on mainline PWA features. Intentional
 * fixtures live under test/fixtures/arch/ and are ignored by `eslint .`;
 * tests drive ESLint with an override against those fixtures.
 */
import boundaries from "eslint-plugin-boundaries";
import tseslint from "typescript-eslint";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** P101 rule names — also matched by check:eslint-disable-arch. */
export const P101_BOUNDARY_RULE_NAMES = Object.freeze([
  "domain-rein",
  "application-ohne-infra",
  "application-ohne-io",
  "presentation-ohne-infra",
  "presentation-ohne-io",
  "features-isoliert",
  "verdrahtung-nur-in-composition",
  "composition-nur-aus-main",
  "keine-di-container",
  "features-nicht-in-app",
  "shared-nur-ausnahmeliste",
  "keine-vererbung",
  "zielstruktur",
  "import-nur-literal",
]);

/** Hub/PWA application I/O-Module (M1: path/url erlaubt; crypto und util als Wert verboten). */
export const APPLICATION_IO_MODULES = Object.freeze([
  "fs",
  "node:fs",
  "fs/promises",
  "node:fs/promises",
  "child_process",
  "node:child_process",
  "net",
  "node:net",
  "http",
  "node:http",
  "https",
  "node:https",
  "http2",
  "node:http2",
  "dgram",
  "node:dgram",
  "dns",
  "node:dns",
  "dns/promises",
  "node:dns/promises",
  "os",
  "node:os",
  "sqlite",
  "node:sqlite",
  "tls",
  "node:tls",
  "readline",
  "node:readline",
  "worker_threads",
  "node:worker_threads",
  "cluster",
  "node:cluster",
  "crypto",
  "node:crypto",
  "util",
  "node:util",
]);

/** ESLint rule ids that must not be disabled anywhere (boundaries plugin). */
export const P101_ESLINT_RULE_IDS = Object.freeze([
  "boundaries/dependencies",
  "boundaries/element-types",
  "boundaries/external",
]);

/** Extra rule ids forbidden only under feature/composition/app trees. */
export const P101_ARCH_PATH_RULE_IDS = Object.freeze([
  "no-restricted-imports",
  "no-restricted-syntax",
  "max-lines",
]);

/** D7 — composition und slim main.ts (ohne Ausnahmeliste). */
export const DI_MAX_LINES = Object.freeze({
  composition: 150,
  main: 200,
});

export const DI_PACKAGES = Object.freeze([
  "tsyringe",
  "inversify",
  "typedi",
  "awilix",
]);

const LAYER_TYPES = ["domain", "application", "presentation", "infrastructure", "feature"];

/**
 * Allowed shared/ buckets (same source as .dependency-cruiser.cjs).
 * Empty `.shared-allowlist.json` (T101.9 until ADR-0146 + Code-Owner-PR)
 * keeps the E1/E2 fallback: logging, session, ui, i18n.
 * @returns {string[]}
 */
export function sharedAllowlistBuckets() {
  const decided = ["logging", "session", "ui", "i18n"];
  const file = join(HERE, ".shared-allowlist.json");
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const list = Array.isArray(raw) ? raw : (raw.entries ?? raw.paths ?? []);
    const parsed = list
      .map((entry) => {
        if (typeof entry === "string") return entry;
        if (entry && typeof entry.path === "string") return entry.path;
        return "";
      })
      .map((p) => p.replace(/^shared\//, "").replace(/\/$/, ""))
      .filter(Boolean);
    return parsed.length > 0 ? parsed : decided;
  } catch (err) {
    if (err && err.code !== "ENOENT") throw err;
    return decided;
  }
}

/**
 * Element descriptors for eslint-plugin-boundaries (folder patterns, end of path).
 * @returns {object[]}
 */
export function buildBoundariesElements() {
  const allowed = sharedAllowlistBuckets();
  const allowedAlt = allowed.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return [
    { type: "domain", pattern: "apps/*/src/features/*/domain", capture: ["app", "feature"] },
    { type: "application", pattern: "apps/*/src/features/*/application", capture: ["app", "feature"] },
    { type: "presentation", pattern: "apps/*/src/features/*/presentation", capture: ["app", "feature"] },
    { type: "infrastructure", pattern: "apps/*/src/features/*/infrastructure", capture: ["app", "feature"] },
    { type: "feature", pattern: "apps/*/src/features/*", capture: ["app", "feature"] },
    { type: "composition", pattern: "apps/hub/src/composition" },
    { type: "app-shell", pattern: "apps/pwa/src/app" },
    {
      type: "shared-allowed",
      pattern: `apps/*/src/shared/{${allowed.join(",")}}`,
      capture: ["app"],
    },
    {
      type: "shared-other",
      // Matches any shared bucket; allowed ones also match shared-allowed (more specific first).
      pattern: "apps/*/src/shared/*",
      capture: ["app", "bucket"],
    },
    // Keep allowlist regex available for docs/tests (unused by micromatch brace form above).
    { type: "_shared-allowlist-pattern", pattern: `apps/*/src/shared/(?:${allowedAlt})`, capture: ["app"] },
  ].filter((el) => el.type !== "_shared-allowlist-pattern");
}

/**
 * boundaries/dependencies policies derived from the P101 rule table.
 * verdrahtung is omitted here (plugin noneOf bug) — see restricted-import configs.
 * @returns {object[]}
 */
export function buildBoundariesPolicies() {
  return [
    {
      from: { element: { type: "domain" } },
      disallow: [
        { to: { element: { type: "application" } } },
        { to: { element: { type: "presentation" } } },
        { to: { element: { type: "infrastructure" } } },
        { to: { element: { type: "composition" } } },
        { to: { element: { type: "app-shell" } } },
        { to: { element: { type: "shared-other" } } },
        { to: { element: { type: "shared-allowed" } } },
      ],
      message: "domain-rein",
    },
    {
      from: { element: { type: "application" } },
      disallow: [
        { to: { element: { type: "infrastructure" } } },
        { to: { element: { type: "presentation" } } },
      ],
      message: "application-ohne-infra",
    },
    {
      from: { element: { type: "presentation" } },
      disallow: [{ to: { element: { type: "infrastructure" } } }],
      message: "presentation-ohne-infra",
    },
    {
      from: { element: { type: LAYER_TYPES } },
      disallow: {
        to: {
          element: {
            type: LAYER_TYPES,
            captured: { feature: "!{{ from.element.captured.feature }}" },
          },
        },
      },
      message: "features-isoliert",
    },
    {
      from: { element: { type: LAYER_TYPES } },
      disallow: [{ to: { element: { type: "app-shell" } } }],
      message: "features-nicht-in-app",
    },
    {
      from: { element: { type: LAYER_TYPES } },
      disallow: [{ to: { element: { type: "composition" } } }],
      message: "composition-nur-aus-main",
    },
    {
      from: { element: { type: [...LAYER_TYPES, "composition", "app-shell"] } },
      disallow: [{ to: { element: { type: "shared-other" } } }],
      message: "shared-nur-ausnahmeliste",
    },
    ...DI_PACKAGES.map((source) => ({
      from: {
        element: {
          type: [...LAYER_TYPES, "composition", "app-shell", "shared-allowed", "shared-other"],
        },
      },
      disallow: { to: { module: { origin: "external", source } } },
      message: "keine-di-container",
    })),
  ];
}

/**
 * Flat-config block enabling eslint-plugin-boundaries for feature/layer trees.
 * @param {{ files?: string[], include?: string[] }} [opts]
 * @returns {object}
 */
export function buildBoundariesFlatConfig(opts = {}) {
  // Only four-layer folders + hub composition — flat PWA features stay
  // under check:arch baseline until T101.13; including them would flood lint.
  const files = opts.files ?? [
    "apps/*/src/features/*/{domain,application,presentation,infrastructure}/**/*.{ts,tsx}",
    "apps/*/src/features/*/index.ts",
    "apps/hub/src/composition/**/*.{ts,tsx}",
  ];
  return {
    name: "p101/boundaries",
    files,
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: false, ecmaVersion: 2023, sourceType: "module" },
    },
    plugins: { boundaries },
    settings: {
      "boundaries/elements": buildBoundariesElements(),
      ...(opts.include ? { "boundaries/include": opts.include } : {}),
    },
    rules: {
      "boundaries/no-unknown": "off",
      "boundaries/no-unknown-files": "off",
      "boundaries/dependencies": [
        "error",
        {
          default: "allow",
          checkAllOrigins: true,
          checkUnknownLocals: true,
          policies: buildBoundariesPolicies(),
        },
      ],
    },
  };
}

/**
 * Fallback: no-restricted-imports configs generated from the same rule table.
 * File globs are disjoint so ESLint does not override one block with another
 * (same rule key — last matching config wins).
 * @returns {object[]}
 */
export function buildRestrictedImportFlatConfigs() {
  const diPaths = [
    ...DI_PACKAGES.map((name) => ({
      name,
      message: "keine-di-container: DI-Container-Bibliotheken sind verboten (EPIC-P101).",
    })),
    {
      name: "@nestjs/common",
      message: "keine-di-container: @nestjs/* ist verboten (EPIC-P101).",
    },
  ];

  const ioPaths = ["fs", "node:fs", "fs/promises", "node:fs/promises", "child_process", "node:child_process"].map((name) => ({
    name,
    message: "presentation-ohne-io: presentation/ macht kein Datei- oder Prozess-I/O (node:fs, child_process) — über einen application-Port.",
  }));
  const sharedRegex = String.raw`shared\/(?!(?:${sharedAllowlistBuckets().join("|")})(?:\/|$))`;
  const crossFeature = {
    // Genau zwei Ebenen hoch + fremdes Segment (nicht ../../../shared|composition).
    regex: String.raw`^\.\./\.\./(?!\.\.)[^./][^/]*/`,
    message: "features-isoliert: kein Import aus einem anderen Feature.",
  };
  const noApp = {
    group: ["**/src/app/**", "**/app/**"],
    message: "features-nicht-in-app: Features importieren nicht aus app/.",
  };
  const noComposition = {
    group: ["**/composition/**"],
    message: "composition-nur-aus-main: Features kennen composition/ nicht.",
  };
  const noSharedOutside = {
    regex: sharedRegex,
    message: "shared-nur-ausnahmeliste: shared/ nur Ausnahmeliste (logging|session|ui|i18n).",
  };

  return [
    {
      name: "p101/restricted/domain",
      files: ["**/apps/{hub,pwa}/src/features/*/domain/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: diPaths,
            patterns: [
              {
                group: [
                  "**/infrastructure/**",
                  "**/presentation/**",
                  "**/application/**",
                  "**/composition/**",
                  "**/src/app/**",
                  "**/shared/**",
                ],
                message: "domain-rein: domain/ nur eigenes domain/ und @ancientvoid/contracts.",
              },
              crossFeature,
            ],
          },
        ],
      },
    },
    {
      name: "p101/restricted/application",
      files: ["**/apps/{hub,pwa}/src/features/*/application/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: diPaths,
            patterns: [
              {
                group: ["**/infrastructure/**", "**/presentation/**"],
                message: "application-ohne-infra: application/ nicht auf infrastructure/ oder presentation/.",
              },
              crossFeature,
              noApp,
              noComposition,
              noSharedOutside,
            ],
          },
        ],
      },
    },
    {
      name: "p101/restricted/presentation",
      files: ["**/apps/{hub,pwa}/src/features/*/presentation/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [...diPaths, ...ioPaths],
            patterns: [
              {
                group: ["**/infrastructure/**"],
                message: "presentation-ohne-infra: presentation/ nicht auf infrastructure/.",
              },
              crossFeature,
              noApp,
              noComposition,
              noSharedOutside,
            ],
          },
        ],
      },
    },
    {
      name: "p101/restricted/infrastructure",
      files: ["**/apps/{hub,pwa}/src/features/*/infrastructure/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: diPaths,
            patterns: [crossFeature, noApp, noComposition, noSharedOutside],
          },
        ],
      },
    },
    {
      // boundaries noneOf-Lücke (verdrahtung-nur-in-composition).
      name: "p101/restricted/verdrahtung-nur-in-composition",
      files: ["apps/hub/src/**/*.{ts,tsx}"],
      ignores: [
        "apps/hub/src/composition/**",
        "apps/hub/src/features/**",
        "apps/hub/src/main.ts",
      ],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: diPaths,
            patterns: [
              {
                group: [
                  "**/features/*/index.ts",
                  "**/features/*/infrastructure/**",
                  "*/features/*/index.ts",
                  "*/features/*/infrastructure/*",
                ],
                message:
                  "verdrahtung-nur-in-composition: Feature-Oberfläche/infrastructure nur aus composition/ oder main.ts.",
              },
            ],
          },
        ],
      },
    },
  ];
}

/**
 * P112 T112.3 — application-ohne-io für Fixture-/Editor-Tests.
 * Produkt-Lint bleibt frei: Startbaseline liegt in depcruise known-violations
 * (T112.2: eslint-suppressions dürfen nicht wachsen).
 * @returns {object[]}
 */
export function buildApplicationOhneIoTestConfigs() {
  const applicationIoPaths = APPLICATION_IO_MODULES.filter(
    (name) => name !== "util" && name !== "node:util",
  ).map((name) => ({
    name,
    message:
      "application-ohne-io: application/ ohne I/O-Module (M1: node:path/url ok; crypto über Ports; util nur import type) — über infrastructure/Ports.",
  }));
  return [
    {
      name: "p112/application-ohne-io-imports",
      files: ["**/apps/{hub,pwa}/src/features/*/application/**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { projectService: false, ecmaVersion: 2023, sourceType: "module" },
      },
      rules: {
        "no-restricted-imports": ["error", { paths: applicationIoPaths }],
      },
    },
    {
      name: "p112/application-ohne-io-fetch-hub",
      files: ["**/apps/hub/src/features/*/application/**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { projectService: false, ecmaVersion: 2023, sourceType: "module" },
      },
      rules: {
        "no-restricted-syntax": [
          "error",
          {
            selector: "CallExpression[callee.name='fetch']",
            message: "application-ohne-io: kein globales fetch( in application/ — über einen Port.",
          },
        ],
      },
    },
    {
      name: "p112/application-ohne-io-browser-pwa",
      files: ["**/apps/pwa/src/features/*/{application,domain}/**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { projectService: false, ecmaVersion: 2023, sourceType: "module" },
      },
      rules: {
        "no-restricted-syntax": [
          "error",
          {
            selector: "CallExpression[callee.name='fetch']",
            message: "application-ohne-io: kein fetch in PWA application/domain — über infrastructure.",
          },
          {
            selector: "Identifier[name=/^(WebSocket|EventSource|localStorage|sessionStorage|indexedDB)$/]",
            message: "application-ohne-io: kein Browser-I/O in PWA application/domain — über infrastructure.",
          },
        ],
      },
    },
  ];
}

/**
 * ESLint D5/D6/D7 — Nachinjektion, Decorators, Composition-Größe.
 * Product globs match only four-layer / composition trees (empty on mainline hub).
 * @param {{ files?: string[] }} [opts]
 * @returns {object[]}
 */
export function buildDiEslintConfigs(opts = {}) {
  const featureFiles = opts.files ?? [
    "apps/*/src/features/*/{domain,application,presentation,infrastructure}/**/*.{ts,tsx}",
    "apps/*/src/features/*/index.ts",
  ];
  const domainApplicationFiles = opts.domainApplicationFiles ?? [
    "apps/*/src/features/*/{domain,application}/**/*.{ts,tsx}",
  ];
  const otherLayerFiles = opts.otherLayerFiles ?? [
    "apps/*/src/features/*/{presentation,infrastructure}/**/*.{ts,tsx}",
    "apps/*/src/features/*/index.ts",
  ];
  const compositionFiles = ["apps/hub/src/composition/**/*.{ts,tsx}"];
  const diSyntaxCore = [
    {
      selector:
        "MethodDefinition[key.name=/^(enable[A-Z].*|inject[A-Z].*|set[A-Za-z0-9]*Deps)$/]",
      message: "D5: keine Nachinjektion (enable*/inject*/set*Deps) in Features (EPIC-P101).",
    },
    {
      selector:
        "PropertyDefinition[key.name=/^(enable[A-Z].*|inject[A-Z].*|set[A-Za-z0-9]*Deps)$/]",
      message: "D5: keine Nachinjektion (enable*/inject*/set*Deps) in Features (EPIC-P101).",
    },
    {
      selector: "Decorator",
      message: "D6: keine Decorators / DI-Container (EPIC-P101).",
    },
  ];
  const keineVererbung = [
    {
      selector: "ClassDeclaration[superClass.type='Identifier']:not([superClass.name=/Error$/])",
      message: "keine-vererbung: domain/application ohne extends (außer *Error).",
    },
    {
      selector: "ClassExpression[superClass.type='Identifier']:not([superClass.name=/Error$/])",
      message: "keine-vererbung: domain/application ohne extends (außer *Error).",
    },
  ];
  const importNurLiteral = [
    {
      selector: "ImportExpression[source.type!='Literal']",
      message:
        "import-nur-literal: import() in features/ nur mit literalem Pfad (kein Variablen-/Ausdrucks-Specifier).",
    },
  ];
  const parserOpts = {
    parser: tseslint.parser,
    parserOptions: {
      projectService: false,
      ecmaVersion: 2023,
      sourceType: "module",
      experimentalDecorators: true,
    },
  };
  // main.ts D7 (200) greift erst mit Composition-Root (T101.34); bis dahin
  // bleibt die T101.7-Ausnahme. Fixture-Tests setzen files explizit.
  // Getrennte Blöcke: Flat-Config ersetzt `no-restricted-syntax` je Datei —
  // deshalb import-nur-literal in jeden Feature-Block (T112.5).
  void featureFiles;
  return [
    {
      name: "p101/di/no-late-inject-or-decorators",
      files: otherLayerFiles,
      languageOptions: parserOpts,
      rules: {
        "no-restricted-syntax": ["error", ...diSyntaxCore, ...importNurLiteral],
      },
    },
    {
      name: "p112/di-and-keine-vererbung",
      files: domainApplicationFiles,
      languageOptions: parserOpts,
      rules: {
        "no-restricted-syntax": ["error", ...diSyntaxCore, ...keineVererbung, ...importNurLiteral],
      },
    },
    {
      name: "p101/di/max-lines-composition",
      files: compositionFiles,
      // T101.34: legacy.ts is the transitional dump (D7 carve-out, check-max-lines).
      ignores: ["apps/hub/src/composition/legacy.ts"],
      rules: {
        "max-lines": [
          "error",
          {
            max: DI_MAX_LINES.composition,
            skipBlankLines: false,
            skipComments: false,
          },
        ],
      },
    },
  ];
}

/**
 * Flat-config block: D7 max-lines for hub main.ts (200), ohne Ausnahmeliste.
 * Nur aktivieren wenn Composition-Root existiert (sonst bricht Alt-main.ts).
 * @returns {object | null}
 */
export function buildMainMaxLinesConfig() {
  return {
    name: "p101/di/max-lines-main",
    files: ["apps/hub/src/main.ts"],
    rules: {
      "max-lines": [
        "error",
        {
          max: DI_MAX_LINES.main,
          skipBlankLines: false,
          skipComments: false,
        },
      ],
    },
  };
}

/**
 * P112 T112.5 — `import()` nur mit literalem Pfad.
 * In Produkt-Lint steckt der Selektor in den DI-Blöcken (Flat-Config-Override).
 * Dieser Builder deckt lose Feature-Dateien ab und dient Fixture-Tests.
 * @param {{ files?: string[], ignores?: string[] }} [opts]
 * @returns {object[]}
 */
export function buildImportNurLiteralConfigs(opts = {}) {
  const files = opts.files ?? ["apps/*/src/features/**/*.{ts,tsx}"];
  const ignores = opts.ignores ?? [
    "apps/*/src/features/*/domain/**",
    "apps/*/src/features/*/application/**",
    "apps/*/src/features/*/presentation/**",
    "apps/*/src/features/*/infrastructure/**",
    "apps/*/src/features/*/index.ts",
  ];
  return [
    {
      name: "p112/import-nur-literal",
      files,
      ignores,
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { projectService: false, ecmaVersion: 2023, sourceType: "module" },
      },
      rules: {
        "no-restricted-syntax": [
          "error",
          {
            selector: "ImportExpression[source.type!='Literal']",
            message:
              "import-nur-literal: import() in features/ nur mit literalem Pfad (kein Variablen-/Ausdrucks-Specifier).",
          },
        ],
      },
    },
  ];
}

/**
 * Flat-config blocks for the repo eslint.config.mjs (boundaries + fallback + DI).
 * @param {{ compositionExists?: boolean }} [opts]
 * @returns {object[]}
 */
export function buildArchEslintConfigs(opts = {}) {
  const blocks = [
    buildBoundariesFlatConfig(),
    ...buildRestrictedImportFlatConfigs(),
    ...buildDiEslintConfigs(),
    ...buildImportNurLiteralConfigs(),
  ];
  if (opts.compositionExists) {
    blocks.push(buildMainMaxLinesConfig());
  }
  return blocks;
}
