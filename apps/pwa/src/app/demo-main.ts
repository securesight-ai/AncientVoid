/**
 * EPIC-P109: Einstieg des Demo-Bündels (`demo.html`). Erst der Demo-Hub im Browser,
 * dann dieselbe App wie `index.html` — nichts davon spricht mit einem echten Hub.
 */
import { installDemoHub } from "../features/demo/infrastructure/install.ts";
import { mountDemoBanner } from "../features/demo/presentation/banner.ts";

declare const __BUILD_SHA__: string | undefined;

installDemoHub();
mountDemoBanner(typeof __BUILD_SHA__ === "string" ? __BUILD_SHA__ : "unbekannt");
await import("./main.tsx");
