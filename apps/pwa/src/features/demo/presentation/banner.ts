/**
 * EPIC-P109: Kennzeichnung des Demo-Bündels — Simulation, Version, Quellcode (AGPL-3.0).
 * Liegt außerhalb des Preact-Baums, damit keine Ansicht sie verdecken oder entfernen kann.
 */
import { readDemoScenario } from "../domain/state.ts";
import { mountDemoApprovalRules } from "./approval-rules.ts";
import "./banner.css";

const SOURCE = "https://github.com/securesight-ai/AncientVoid";

export function mountDemoBanner(version: string): void {
  const bar = document.createElement("div");
  bar.className = "av-demo-banner";
  bar.setAttribute("role", "note");
  bar.dataset.testid = "demo-banner";
  const short = /^[0-9a-f]{7,}$/.test(version) ? version.slice(0, 7) : version;
  const label = document.createElement("span");
  label.textContent = "Demo · Simulation";
  const detail = document.createElement("span");
  detail.className = "av-demo-detail";
  detail.textContent = "— nichts wird ausgeführt";
  const ver = document.createElement("span");
  ver.className = "av-demo-version";
  ver.textContent = `AncientVoid ${short}`;
  const link = document.createElement("a");
  link.href = `${SOURCE}/tree/${encodeURIComponent(version)}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Quellcode (AGPL-3.0)";
  const drafts = document.createElement("a");
  drafts.href = "#/entwuerfe?session=demo&set=2026-12-27_arbeitsplatz";
  drafts.textContent = "Entwürfe";
  bar.append(label, drafts, detail, ver, link);
  document.body.append(bar);
  if (readDemoScenario(location.search)) mountDemoApprovalRules();
}
