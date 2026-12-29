/* Zustände zum Ausprobieren; keine Verbindung zum Hub. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const root = document.documentElement, head = $(".head"), ring = $(".ring"), text = $(".live-text"), count = $(".live-count");
  const views = $(".views"), island = document.body.dataset.variant === "b";
  const steps = ["Karte mit Herunterladen bauen", "To-do-Zeile an die Eingabe setzen", "Am Handy prüfen", "Bildschirmfotos ansehen", "Änderungen zusammenführen"];
  const S = {
    arbeitet: { p: 83, live: steps[0], n: "20 von 24", ring: "Pausieren", w: 440 },
    frage: { p: 100, live: "Darf ich die Änderungen zusammenführen?", n: "", ring: "Wartet auf dich", w: 440 },
    pause: { p: 83, live: "Pausiert", n: "20 von 24", ring: "Weitermachen", w: 330 },
    fertig: { p: 100, live: "Fertig, vor 3 Minuten", n: "", ring: "Fertig", w: 330 },
    fehler: { p: 83, live: "Verbindung zum Modell abgebrochen", n: "", ring: "Noch einmal versuchen", w: 420 },
    knapp: { p: 83, live: steps[1], n: "21 von 24", ring: "Pausieren", w: 520 },
  };
  let now = "arbeitet", timers = [];
  const say = (line) => {
    if (text.textContent === line) return;
    text.classList.add("weg");
    setTimeout(() => { text.textContent = line; text.classList.replace("weg", "neu"); void text.offsetWidth; text.classList.remove("neu"); }, 170);
  };
  const tally = (n) => { const [a, b] = n.split(" von "); count.innerHTML = b ? `<span class="lang">${a} von ${b}</span><span class="kurz">${a}/${b}</span>` : ""; };
  const progress = (p) => { ring.style.setProperty("--p", p === 100 ? 101 : p); $(".num").textContent = `${p} %`; };
  const width = () => { if (island) head.style.setProperty("--w", `${head.dataset.open === "true" ? 560 : S[now].w}px`); };
  const set = (name, quick) => {
    now = name;
    const s = S[name];
    head.dataset.state = name;
    if (quick) text.textContent = s.live; else say(s.live);
    tally(s.n);
    progress(s.p);
    ring.setAttribute("aria-label", s.ring);
    width();
    document.querySelectorAll("[data-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.set === name)));
  };
  const stopShow = () => { timers.forEach(clearTimeout); timers = []; };
  const open = (on) => {
    views.dataset.open = "false";
    if (on) {
      const a = ring.getBoundingClientRect(), b = $(".slot").getBoundingClientRect(), inner = $(".panel-in");
      const shift = head.dataset.open === "true" ? 0 : 10;
      head.style.setProperty("--dx", `${b.left - a.left - b.width / 20}px`);
      head.style.setProperty("--dy", `${b.top - a.top + shift - b.width / 20}px`);
      head.style.setProperty("--s", b.width / 40);
      inner.scrollTop = 0;
    }
    head.dataset.open = String(on);
    $(".title").setAttribute("aria-expanded", String(on));
    $(".panel").inert = !on;
    width();
    // Die Insel wächst beim Öffnen: Die Lage des großen Rings steht erst danach fest.
    if (on && island) setTimeout(() => { if (head.dataset.open !== "true") return; const r = head.getBoundingClientRect(), b = $(".slot").getBoundingClientRect(), pad = parseFloat(getComputedStyle($(".bar")).paddingLeft); head.style.setProperty("--dx", `${b.left - r.left - pad - b.width / 20}px`); }, 540);
  };
  document.querySelectorAll("[data-set]").forEach((b) => b.addEventListener("click", () => { stopShow(); set(b.dataset.set); }));
  $(".title").addEventListener("click", () => open(head.dataset.open !== "true"));
  ring.addEventListener("click", () => { stopShow(); if (head.dataset.open === "true") return; set(now === "arbeitet" || now === "knapp" ? "pause" : now === "frage" ? "frage" : "arbeitet"); });
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => { stopShow(); open(false); set(b.dataset.go); }));
  const narrow = () => island || $(".tile").clientWidth <= 720;
  views.addEventListener("click", (e) => {
    const b = e.target.closest("button, .knopf");
    if (!b) return;
    if (narrow() && views.dataset.open !== "true") { open(false); views.dataset.open = "true"; return; }
    views.dataset.open = "false";
    if (!b.dataset.more) { $("[aria-current]", views).removeAttribute("aria-current"); b.setAttribute("aria-current", "page"); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { open(false); views.dataset.open = "false"; } });
  $(".chat").addEventListener("click", () => { open(false); views.dataset.open = "false"; });
  $(".chat").addEventListener("scroll", (e) => { head.dataset.scrolled = String(e.target.scrollTop > 6); });
  $("[data-theme-toggle]").addEventListener("click", () => { root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark"; });
  const show = () => {
    stopShow(); open(false); set("arbeitet");
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    [1, 2, 3].forEach((i) => at(i * 2200, () => { say(steps[i]); tally(`${20 + i} von 24`); progress(Math.round(((20 + i) / 24) * 100)); }));
    at(8800, () => set("frage"));
    at(12400, () => { set("arbeitet"); say(steps[4]); tally("23 von 24"); progress(96); });
    at(15200, () => set("fertig"));
  };
  $("[data-show]").addEventListener("click", show);
  const q = new URLSearchParams(location.search);
  if (matchMedia("(prefers-color-scheme: dark)").matches) root.dataset.theme = "dark";
  if (q.get("t")) root.dataset.theme = q.get("t");
  set(q.get("s") ?? "arbeitet", true);
  if (q.get("auf")) open(true);
  window.kopf = { set, open, show };
})();
