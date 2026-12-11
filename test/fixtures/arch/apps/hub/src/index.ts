import { wireAlpha } from "./composition/alpha.ts";
// Öffentliche Tür — darf composition/ aufrufen (D3, P112 T112.12).
export const createHubApp = () => wireAlpha();
