import js from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintPluginN from "eslint-plugin-n";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildArchEslintConfigs } from "./eslint.arch-rules.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const hubCompositionExists = existsSync(join(here, "apps/hub/src/composition"));

export default tseslint.config(
  // Die PWA trägt react-hooks-Disable-Kommentare ohne installiertes Plugin (siehe Stub unten): nicht als „unbenutzt“ melden.
  { linterOptions: { reportUnusedDisableDirectives: "off" } },
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/.claude/worktrees/**",
      // PWA: nur features/ wird gelinted (Grenzregeln, P101 B2) — der Rest bleibt außen vor.
      "apps/pwa/**",
      "!apps/pwa/",
      "!apps/pwa/src/",
      "!apps/pwa/src/features/",
      "!apps/pwa/src/features/**",
      "apps/pwa/src/features/**/*.d.ts",
      // Intentional arch violations (EPIC-P101); exercised via ESLint API in tests.
      "test/fixtures/arch/**",
      // CommonJS config read by dependency-cruiser (ADR-0020).
      ".dependency-cruiser.cjs",
      // Playwright E2E gate output (HTML report bundles, traces).
      "playwright-report/**",
      "test-results/**",
      "playwright-report-phone/**",
      "test-results-phone/**",
      // CI: PLAYWRIGHT_BROWSERS_PATH liegt im Projektordner ($CI_PROJECT_DIR/
      // .cache) — Browser-Binaries sind kein Quellcode (P28-Cache-Trennung).
      ".cache/**",
      // Real bug found live (2026-09-19): `data/` (dataDir, gitignored —
      // SQLite, JSONL, worker logs, and every session's T2.1 git worktree,
      // itself a full checkout of this whole repo) was never excluded, so
      // `npm run lint` re-linted an in-progress worktree's own copy of
      // scripts/*.mjs as if it were real source, real spurious
      // "process is not defined" errors and all.
      "data/**",
      // Entire CLI (2026-11-28): vendortes OpenCode-Plugin aus `entire agent
      // add opencode` ist erzeugter Drittanbieter-Code, kein Repo-Quellcode —
      // 19 no-explicit-any-Fehler sonst bei jedem Lint.
      ".opencode/plugin/**",
    ],
  },
  // Die allgemeinen Regeln gelten für die PWA nicht (nur die Grenzregeln unten) — dort lintet nur arch.
  ...[js.configs.recommended, ...tseslint.configs.recommended].map((cfg) => ({ ...cfg, ignores: [...(cfg.ignores ?? []), "apps/pwa/**"] })),
  {
    files: ["apps/pwa/src/features/**/*.{ts,tsx}"],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaVersion: 2023, sourceType: "module", ecmaFeatures: { jsx: true } } },
    // Der PWA-Code trägt eslint-disable-Kommentare für react-hooks/exhaustive-deps; das Plugin ist keine Abhängigkeit.
    // Nur die Regel-ID bekannt machen, damit ESLint die Kommentare nicht als „Regel fehlt“ meldet.
    plugins: { "react-hooks": { rules: { "exhaustive-deps": { meta: { schema: [] }, create: () => ({}) } } } },
  },
  {
    files: ["**/*.ts", "scripts/**/*.mjs", ".githooks/**/*.mjs"],
    ignores: ["apps/pwa/**"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: {
        console: "readonly",
        process: "readonly",
        performance: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
      },
    },
    plugins: { n: eslintPluginN },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "n/no-missing-import": "off",
      "n/handle-callback-err": "error",
      eqeqeq: ["error", "smart"],
      "no-console": "off",
    },
  },
  {
    // page.evaluate() callbacks run inside a real Chromium, not Node —
    // ESLint parses the whole file as Node, so these globals need scoping
    // to just this script rather than the shared Node config above.
    files: ["scripts/k2-frame-lag.mjs", "scripts/k2-tiles.mjs", "scripts/k2-windows.mjs"],
    languageOptions: {
      globals: {
        window: "readonly",
        document: "readonly",
        localStorage: "readonly",
        MutationObserver: "readonly",
      },
    },
  },
  {
    // EPIC-P37: glab-Stub für Integrationstests/E2E — Node-Skript mit Shebang
    // EPIC-P104: cliamp-Attrappe (gleiche Bauart).
    files: ["apps/hub/test/fixtures/glab-stub.mjs", "apps/hub/test/fixtures/cliamp-daemon.mjs", "e2e/support/ralph-agent.mjs", "e2e/support/ralph-agent-slow.mjs"],
    languageOptions: {
      globals: {
        process: "readonly",
        console: "readonly",
        setTimeout: "readonly",
        setInterval: "readonly",
      },
    },
  },
  {
    // Same reasoning as scripts/k2-frame-lag.mjs above.
    files: ["scripts/messlauf-approve-latency.mjs"],
    languageOptions: {
      globals: {
        window: "readonly",
        fetch: "readonly",
        localStorage: "readonly",
      },
    },
  },
  {
    // Same reasoning as scripts/k2-frame-lag.mjs above: node-Skript, dessen
    // page.evaluate()-Callbacks in Chromium laufen (fetch/AbortSignal dort
    // und hier, document/location dort).
    files: ["scripts/messlauf-ttfs.mjs"],
    languageOptions: {
      globals: {
        fetch: "readonly",
        AbortSignal: "readonly",
        document: "readonly",
        location: "readonly",
      },
    },
  },
  {
    // EPIC-P99 T99.9a: Prototyp-Skript des Entwurfs-Baukastens läuft im Browser (Sandbox-Iframe), nicht in Node.
    files: ["docs/mockups/_kit/wire.js", "docs/mockups/*/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: {
        document: "readonly",
        Element: "readonly",
        parent: "readonly",
        window: "readonly",
        location: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        getComputedStyle: "readonly",
        matchMedia: "readonly",
        URLSearchParams: "readonly",
      },
    },
  },
  // EPIC-P101 T101.6/T101.33: Editor Grenzregeln + DI (D5–D7).
  ...buildArchEslintConfigs({ compositionExists: hubCompositionExists }),
);
