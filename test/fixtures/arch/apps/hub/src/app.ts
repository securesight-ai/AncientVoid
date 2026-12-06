import { wireAlpha } from "./composition/alpha.ts";
// Einstiegspunkt (createHubApp) — darf composition/ aufrufen (D3).
export const createHubApp = () => wireAlpha();
