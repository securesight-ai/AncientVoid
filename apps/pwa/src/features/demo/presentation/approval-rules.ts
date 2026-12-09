/**
 * T109.9: Die Freigabekarte zeigt die Regelquelle als Text. Im Demo-Bündel klappt
 * dieselbe Beschriftung die synthetischen Gründe aus der Karte auf.
 */
export function mountDemoApprovalRules(): void {
  const app = document.getElementById("app");
  if (!app) return;
  const renderRules = () => {
    for (const badge of app.querySelectorAll(".session-approvals .assessment:not(:has(> .av-demo-rule-details))")) {
      const source = badge.querySelector(":scope > .dim:not(.assessment-notes)")?.textContent?.trim();
      const notes = badge.querySelector(":scope > .assessment-notes")?.textContent?.trim();
      if (!source || !notes) continue;
      const details = document.createElement("details");
      details.className = "av-demo-rule-details";
      const summary = document.createElement("summary");
      summary.textContent = source;
      const content = document.createElement("p");
      content.textContent = notes;
      details.append(summary, content);
      badge.append(details);
    }
  };
  new MutationObserver(renderRules).observe(app, { childList: true, subtree: true });
  renderRules();
}
