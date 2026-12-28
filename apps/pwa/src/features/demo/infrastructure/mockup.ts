import { DesignPlan, type MockupSetSummary } from "@ancientvoid/contracts";
import source from "../../../../../../docs/mockups/2026-12-27_arbeitsplatz/design-plan.json";
import wire from "../../../../../../docs/mockups/_kit/wire.css?raw";
import flow from "../../../../../../docs/mockups/_kit/wire.js?raw";

// Nur dieser öffentliche Beispielsatz wird mit dem Demo-Bündel ausgeliefert.
const files = import.meta.glob<string>("../../../../../../docs/mockups/2026-12-27_arbeitsplatz/screens/*.lo.html", {
  query: "?raw", import: "default", eager: true,
});
const plan = DesignPlan.parse({ ...source, session: undefined });
const summary: MockupSetSummary = {
  id: plan.id, title: plan.title, status: "ok", created: plan.created, updatedAt: plan.created,
  screens: plan.screens.length, variants: 2, fidelities: ["lo"], decided: false,
  floorFindings: null, problems: [], unknownFields: [],
};

export function demoMockup(url: URL): Response | null {
  if (url.origin !== location.origin) return null;
  const path = url.pathname;
  if (path === "/api/mockups") return Response.json({ sets: [summary] });
  if (path === "/api/mockups/worktrees") return Response.json({ worktrees: [] });
  if (path === `/api/mockups/${plan.id}`) return Response.json({ summary, plan, report: null });
  if (path !== `/api/mockups/${plan.id}/render`) return null;
  const screen = url.searchParams.get("path");
  const file = files[`../../../../../../docs/mockups/${plan.id}/${screen}`];
  if (!file) return new Response(null, { status: 404 });
  const html = file
    .replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">`)
    .replace('<link rel="stylesheet" href="../../_kit/wire.css">', () => `<style>${wire}</style>`)
    .replace('<script src="../../_kit/wire.js">', () => `<script>${flow}`);
  return new Response(html, { headers: { "content-type": "text/html" } });
}
