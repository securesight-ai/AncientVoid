/* EPIC-P99 (ADR-0144) T99.9a: Prototyp-Klicks. Läuft nur in Entwürfen mit "interactive": true.
 * Ein Element mit data-flow="<auslöser>" meldet seinen Auslöser an die Seite; die Seite entscheidet
 * anhand von flow[] im Plan, welcher Screen als Nächstes kommt. Kein Netz, keine Navigation. */
document.addEventListener("click", function (e) {
  var el = e.target instanceof Element ? e.target.closest("[data-flow]") : null;
  if (!el) return;
  e.preventDefault();
  parent.postMessage({ mockup: "flow", trigger: String(el.getAttribute("data-flow") || "").slice(0, 100) }, "*");
});
