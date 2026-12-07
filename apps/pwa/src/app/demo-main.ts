/**
 * EPIC-P109: Einstieg des Demo-Bündels (`demo.html`). Erst der Demo-Hub im Browser,
 * dann dieselbe App wie `index.html` — nichts davon spricht mit einem echten Hub.
 */
import { installDemoHub } from "../features/demo/infrastructure/install.ts";
import { installTourSignal } from "../features/demo/infrastructure/tour-signal.ts";
import { mountDemoBanner } from "../features/demo/presentation/banner.ts";

declare const __BUILD_SHA__: string | undefined;
const version = typeof __BUILD_SHA__ === "string" ? __BUILD_SHA__ : "unbekannt";

const tour = installTourSignal(version);
installDemoHub((e) => tour.emit(e));
mountDemoBanner(version);
await import("./main.tsx");
