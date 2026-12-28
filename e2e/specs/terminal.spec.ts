import { test, expect } from "../support/fixtures.ts";
import type { Page } from "@playwright/test";

/**
 * ADR-0087: Terminal-Tab — Allowlist-Ziele, leere Config erklärt sich,
 * Verbinden startet eine lokale Shell über den Hub.
 */

test.use({
  hubOptions: {
    // Zwei Ziele: die Auswahl im Tab muss das Ziel des Tickets bestimmen —
    // mit nur einem Eintrag prüft man das nicht (Nutzerreport 18.11.2026).
    terminals: [
      { id: "hub", label: "Hub-Host", local: true },
      { id: "zweit", label: "Zweites Ziel", local: true },
    ],
  },
});

/** Nutzerentscheid 21.12.2026: „Terminal“ steht am Handy direkt im Dock (vorher: Dock „Mehr“ → „Terminal“). */
async function openTerminal(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 850 });
  await page.reload();
  await page.locator(".dock").getByRole("button", { name: "Terminal", exact: true }).click();
  await expect(page).toHaveURL(/#\/terminal$/);
}

test.describe("Terminal-Tab (ADR-0087)", () => {
  test("Dock „Terminal“ erreicht die Seite mit Ziel", async ({ app }) => {
    await openTerminal(app);
    await expect(app.getByTestId("terminal-page")).toBeVisible();
    await expect(app.getByLabel("Terminal-Ziel")).toContainText("Hub-Host");
    await expect(app.getByRole("button", { name: "Verbinden" })).toBeVisible();
  });

  test("Verbinden öffnet eine lokale Shell (script/bash)", async ({ app }) => {
    test.setTimeout(40_000);
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await expect(app.getByTestId("terminal-xterm")).toBeVisible();
  });

  test("gewähltes Ziel bekommt das Ticket (Auswahl wirkt)", async ({ app }) => {
    test.setTimeout(40_000);
    await openTerminal(app);
    const ticketPosts: string[] = [];
    app.on("request", (req) => {
      if (req.method() === "POST" && req.url().includes("/ticket")) ticketPosts.push(req.url());
    });
    await app.getByLabel("Terminal-Ziel").selectOption("zweit");
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    expect(ticketPosts).toHaveLength(1);
    expect(ticketPosts[0]).toContain("/api/terminals/zweit/ticket");
  });

  test("Tab verlassen hält die Sitzung, Zurückkommen hängt wieder an", async ({ app }) => {
    // Nutzerwunsch 20.11.2026: die letzte Sitzung bleibt offen, auch wenn man rausspringt.
    test.setTimeout(60_000);
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await app.getByTestId("terminal-xterm").click();
    await app.keyboard.type("export HALTE=$((40+2)); echo marke-$HALTE\n");
    await expect(app.getByTestId("terminal-xterm")).toContainText("marke-42", { timeout: 15_000 });

    await app.evaluate(() => { location.hash = "#/"; });
    await expect(app.getByTestId("terminal-page")).toHaveCount(0);
    await app.evaluate(() => { location.hash = "#/terminal"; });

    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await expect(app.getByTestId("terminal-xterm")).toContainText("marke-42");
    await app.getByTestId("terminal-xterm").click();
    await app.keyboard.type("echo noch-$HALTE\n");
    await expect(app.getByTestId("terminal-xterm")).toContainText("noch-42", { timeout: 15_000 });

    await app.getByRole("button", { name: "Beenden" }).click();
    await expect(app.getByText("getrennt")).toBeVisible();
    expect(await app.evaluate(() => localStorage.getItem("ancientvoid.terminal.last"))).toBeNull();
  });
});

test.describe("Terminal ohne Config", () => {
  test.use({ hubOptions: { terminalAutodetect: false } });

  test("leere Allowlist erklärt die Config", async ({ app }) => {
    await openTerminal(app);
    await expect(app.getByTestId("terminal-empty")).toContainText("terminals");
  });
});

test.describe("Auto-Erkennung (ADR-0087 Nachtrag 2026-11-23)", () => {
  test.use({ hubOptions: {} });

  test("ohne Config werden installierte Shells des Hub-Hosts angeboten", async ({ app }) => {
    await openTerminal(app);
    // Linux-E2E-Umgebung hat immer bash; die Fläche erklärt sich nicht mehr.
    await expect(app.getByLabel("Terminal-Ziel")).toContainText("bash");
    await expect(app.getByTestId("terminal-empty")).toHaveCount(0);
  });

  test("herdr aus PATH wird Ziel und Standard — vor den Shells (Nachtrag 2026-11-28)", async ({ app }) => {
    await openTerminal(app);
    // Ohne Config-Ziele ist terminals[0] die Vorauswahl: herdr (Stand-in im
    // E2E-PATH), dahinter die Shells — config first bleibt unangetastet.
    await expect(app.getByLabel("Terminal-Ziel")).toHaveValue("herdr");
    await expect(app.getByLabel("Terminal-Ziel")).toContainText("Herdr");
    await expect(app.getByLabel("Terminal-Ziel")).toContainText("bash");
  });
});

test.describe("Herdr-Ziel und Tastenleiste (ADR-0087 Nachtrag 2026-11-28)", () => {
  test.use({
    hubOptions: {
      terminalAutodetect: false,
      terminals: [{ id: "herdr", label: "Herdr", local: true, shell: "herdr" }],
    },
  });

  test("Verbinden startet den herdr-Client im dimensionierten PTY", async ({ app }) => {
    // Nutzerreport: TUIs verweigern den Start auf einem 0×0-PTY — der Hub
    // dimensioniert per stty, bevor exec startet.
    test.setTimeout(40_000);
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await expect(app.getByTestId("terminal-xterm")).toContainText("herdr-standin", { timeout: 15_000 });
  });

  test("Bildschirm-Tastenleiste bleibt auf dem Desktop auch im schmalen Fenster ausgeblendet @desktop", async ({ app }, info) => {
    test.skip(info.project.name !== "desktop", "Schmales Fenster mit Maus als primärer Eingabe");
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByTestId("terminal-xterm")).toContainText("herdr-standin");
    await expect(app.getByTestId("terminal-keys")).toHaveCount(0);
  });

  test("Pfeil-, Tab- und Rückschritttaste senden Escape-Sequenzen", async ({ app }) => {
    // Handy ohne Hardware-Tastatur: Navigation in Shell/TUI geht nur über
    // die Leiste — jede Taste muss als korrekte Sequenz ankommen.
    test.setTimeout(40_000);
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await app.getByTestId("terminal-xterm").click();
    await app.getByTestId("terminal-key-up").click();
    await expect(app.getByTestId("terminal-xterm")).toContainText("^[[A", { timeout: 10_000 });
    await app.getByTestId("terminal-key-tab").click();
    await expect(app.getByTestId("terminal-xterm")).toContainText("^I");
    await app.getByTestId("terminal-key-bksp").click();
    await expect(app.getByTestId("terminal-xterm")).toContainText("^?");
  });

  test("Sticky Ctrl kombiniert den nächsten getippten Buchstaben", async ({ app }) => {
    // Ctrl anklicken, dann aus der (Bildschirm-)Tastatur tippen: der nächste
    // Buchstabe geht als Control-Zeichen raus — Ctrl+C ohne Hardware-Ctrl.
    test.setTimeout(40_000);
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await app.getByTestId("terminal-xterm").click();
    await app.getByTestId("terminal-key-ctrl").click();
    await expect(app.getByTestId("terminal-key-ctrl")).toHaveAttribute("aria-pressed", "true");
    await app.keyboard.type("c");
    await expect(app.getByTestId("terminal-xterm")).toContainText("^C", { timeout: 10_000 });
    // Einmal-Modifikator: nach dem nächsten Tastendruck wieder entwaffnet.
    await expect(app.getByTestId("terminal-key-ctrl")).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("Tastatur-Overlay (ADR-0087 Nachtrag 2026-11-28)", () => {
  test("Viewport-Meta aktiviert resizes-content — das Layout schrumpft mit der Tastatur", async ({ app }) => {
    await openTerminal(app);
    const meta = await app.$eval("meta[name=viewport]", (el) => (el as HTMLMetaElement).content ?? "");
    expect(meta).toContain("interactive-widget=resizes-content");
  });

  test("Schrumpfender Viewport resized die laufende Sitzung live (Tastatur-Pfad)", async ({ app }) => {
    // Genau der Pfad beim Tastatur-Aufgehen (resizes-content): Layout
    // schrumpft → fit → r-Frame → stty. Bash meldet danach die kleinere
    // Größe — die Tastenleiste bleibt über der Tastatur bedienbar.
    test.setTimeout(40_000);
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await app.getByTestId("terminal-xterm").click();
    // innerText, nicht textContent: xterm injiziert ein <style> in den
    // Container (CSS-Text ohne Zeilenbezug); die Zeilen selbst kommen mit
    // NBSP-getrennten Zellen. Zeilenverankert: Prompt-Fragmente greifen nicht.
    const rows = async (): Promise<number> => {
      const text = await app.getByTestId("terminal-xterm").innerText();
      const matches = [...text.matchAll(/(?:^|\n)(\d+)[ \u00a0](\d+)(?=\n|$)/g)];
      const last = matches[matches.length - 1];
      return last ? Number(last[1]) : -1;
    };
    await app.keyboard.type("stty size\n");
    await expect.poll(rows, { timeout: 10_000 }).toBeGreaterThan(0);
    const rowsBefore = await rows();
    await app.setViewportSize({ width: 412, height: 560 });
    await expect.poll(async () => {
      await app.keyboard.type("stty size\n");
      return rows();
    }, { timeout: 10_000 }).toBeLessThan(rowsBefore);
    await app.getByRole("button", { name: "Beenden" }).click();
    await expect(app.getByText("getrennt")).toBeVisible();
  });

  test("Höhere Terminal-Leiste passt Raster an und meldet Zeilenzahl an den Hub", async ({ app }) => {
    const sizes: number[] = [];
    app.on("websocket", (socket) => {
      if (!socket.url().includes("/api/terminals/")) return;
      socket.on("framesent", ({ payload }) => {
        const frame = JSON.parse(String(payload)) as { t: string; rows?: number };
        if (frame.t === "r" && frame.rows !== undefined) sizes.push(frame.rows);
      });
    });
    await openTerminal(app);
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible();
    const rows = app.locator(".xterm-rows > div");
    const rowsBefore = await rows.count();
    expect(rowsBefore).toBeGreaterThan(10);
    // Ein Umbruch in der Leiste belegt auch ohne Viewport-Änderung Platz.
    await app.locator(".terminal-toolbar").evaluate((toolbar: HTMLElement) => {
      toolbar.style.minHeight = `${toolbar.offsetHeight + 96}px`;
    });
    await expect.poll(() => rows.count()).toBeLessThan(rowsBefore);
    await expect.poll(() => sizes.at(-1)).toBe(await rows.count());
  });
});

test.describe("Zwischenablage im Terminal (Nutzerreport 23.11.2026)", () => {
  test("Ctrl+V fügt ein und Enter führt aus", async ({ app }) => {
    test.setTimeout(40_000);
    await openTerminal(app);
    await app.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await app.evaluate(() => navigator.clipboard.writeText("echo paste-42"));
    await app.getByRole("button", { name: "Verbinden" }).click();
    await expect(app.getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await app.getByTestId("terminal-xterm").click();
    await app.keyboard.press("Control+v");
    await app.keyboard.press("Enter");
    await expect(app.getByTestId("terminal-xterm")).toContainText("paste-42", { timeout: 15_000 });
  });
});

test.describe("Markieren in einer TUI mit Mausmodus (herdr, BUG-0333)", () => {
  test.use({
    hubOptions: {
      terminalAutodetect: false,
      terminals: [{ id: "herdr", label: "Herdr", local: true, shell: "herdr" }],
    },
  });
  const BANNER = "herdr-standin 0.9.5 bereit";

  async function connectHerdr(page: Page): Promise<void> {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 412, height: 850 });
    await openTerminalDirect(page);
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByTestId("terminal-page").getByText("verbunden")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("terminal-xterm")).toContainText(BANNER, { timeout: 15_000 });
  }

  async function touchDrag(page: Page, bounds: { x1: number; x2: number; y: number }, holdMs: number): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bounds.x1, y: bounds.y }] });
    // Haltdauer ist die Geste selbst (Langdruck), 0 = Ziehen ohne Halten.
    if (holdMs) await page.waitForTimeout(holdMs);
    for (let i = 1; i <= 8; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: bounds.x1 + ((bounds.x2 - bounds.x1) * i) / 8, y: bounds.y }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  test("Handy: langes Drücken + Ziehen markiert trotz Maus-Tracking der TUI (BUG-0333)", async ({ app }, info) => {
    // herdr schaltet ?1000h/?1002h — xterm schaltet dann die Auswahl ab und
    // meldet den Druck der Anwendung, sofern die Geste die Auswahl nicht erzwingt.
    test.skip(info.project.name !== "mobile", "Touch-Geste per CDP im Handy-Projekt");
    test.setTimeout(60_000);
    await connectHerdr(app);
    await touchDrag(app, await markBounds(app, BANNER), 600);
    const copy = app.getByRole("button", { name: "Kopieren" });
    await expect(copy).toBeEnabled();
    await copy.click();
    await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe(BANNER);
  });

  for (const platform of ["Android", "MacIntel"]) {
    test(`Handy (${platform}): Markieren und Kopieren trotz TUI-Mausmodus (BUG-0333)`, async ({ app }, info) => {
      test.skip(info.project.name !== "mobile", "Touch-Geste per CDP im Handy-Projekt");
      test.setTimeout(60_000);
      if (platform === "MacIntel") {
        await app.addInitScript(() => Object.defineProperty(navigator, "platform", { value: "MacIntel" }));
      }
      await connectHerdr(app);
      const toggle = app.getByRole("button", { name: "Markieren" });
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", "true");
      await touchDrag(app, await markBounds(app, BANNER), 0);
      const copy = app.getByRole("button", { name: "Kopieren" });
      await expect(copy).toBeEnabled();
      await copy.click();
      await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe(BANNER);
      await expect(toggle).toHaveAttribute("aria-pressed", "false");
    });
  }
});

/** Direkt zur Terminal-Seite (Hash + Reload) — mit optionalem UI-Zoom, wie ui-scale ihn speichert. */
async function openTerminalDirect(page: Page, uiScale?: number): Promise<void> {
  await page.evaluate((scale) => {
    if (scale === undefined) localStorage.removeItem("ancientvoid.uiScale");
    else localStorage.setItem("ancientvoid.uiScale", String(scale));
    location.hash = "#/terminal";
  }, uiScale);
  await page.reload();
  await expect(page).toHaveURL(/#\/terminal$/);
  await expect(page.getByTestId("terminal-page")).toBeVisible();
}

async function connectAndEcho(page: Page, mark: string): Promise<void> {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Verbinden" }).click();
  await expect(page.getByTestId("terminal-page").getByText("verbunden")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("terminal-xterm").click();
  await page.keyboard.type(`echo ${mark}\n`);
  // Die getippte Zeile enthält die Marke sofort — warten auf die Ausgabezeile.
  await expect.poll(() => markBounds(page, mark).then(() => true, () => false), { timeout: 15_000 }).toBe(true);
}

/** Rand des ersten und letzten Zeichens der Ausgabezeile (die ohne „echo“), in CSS-Pixeln. */
async function markBounds(page: Page, mark: string): Promise<{ x1: number; x2: number; y: number }> {
  return page.evaluate((m) => {
    for (const row of document.querySelectorAll(".xterm-rows > div")) {
      if ((row.textContent ?? "").includes("echo")) continue;
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const text = node as Text;
        const at = text.data.indexOf(m);
        node = walker.nextNode();
        if (at === -1) continue;
        const edge = (from: number, to: number): DOMRect => {
          const range = document.createRange();
          range.setStart(text, from);
          range.setEnd(text, to);
          return range.getBoundingClientRect();
        };
        const first = edge(at, at + 1);
        const last = edge(at + m.length - 1, at + m.length);
        return { x1: first.left + 1, x2: last.right - 1, y: first.top + first.height / 2 };
      }
    }
    return null;
  }, mark).then((b) => {
    if (!b) throw new Error("Ausgabezeile nicht im DOM");
    return b;
  });
}

test.describe("Verlauf und Kopierhilfe am Desktop", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop-Terminal");

  test("findet ältere Ausgaben und markiert Treffer zum Kopieren @desktop", async ({ app }) => {
    await openTerminalDirect(app);
    await connectAndEcho(app, "terminal-bereit");
    const screen = app.getByTestId("terminal-xterm");
    await app.keyboard.type("printf 'frueh-pruefwort-%s\\n' 42; seq 1 125; printf 'spaet-pruefwort-%s\\n' 42\n");
    await expect(screen).toContainText("spaet-pruefwort-42");
    await app.getByRole("button", { name: "Im Verlauf suchen" }).click();
    const query = app.getByRole("searchbox", { name: "Im Verlauf suchen" });
    await expect(query).toBeFocused();
    await query.fill("unauffindbar-42");
    await query.press("Enter");
    await expect(app.getByText("Kein Treffer im Terminalverlauf")).toBeVisible();
    await query.fill("pruefwort-42");
    await query.press("Enter");
    await expect(screen).toContainText("frueh-pruefwort-42");
    await app.getByRole("button", { name: "Nächster Treffer" }).click();
    await expect(screen).toContainText("spaet-pruefwort-42");
    await app.getByRole("button", { name: "Vorheriger Treffer" }).click();
    await expect(screen).toContainText("frueh-pruefwort-42");
    await query.press("Escape");
    await expect(query).toHaveCount(0);
    await app.getByRole("button", { name: "Kopieren" }).click();
    await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe("pruefwort-42");
  });

  test("springt nach dem Hochscrollen zur neuesten Ausgabe @desktop", async ({ app }) => {
    await openTerminalDirect(app);
    await connectAndEcho(app, "terminal-bereit");
    const screen = app.getByTestId("terminal-xterm");
    await app.keyboard.type("seq 1 160; printf 'schluss-%s\\n' marke\n");
    await expect(screen).toContainText("schluss-marke");
    const rows = screen.locator(".xterm-rows > div");
    const rowsBefore = await rows.count();
    const jump = app.getByRole("button", { name: "Zur neuesten Ausgabe" });
    await expect(jump).toHaveCount(0);
    await screen.hover();
    await app.mouse.wheel(0, -1800);
    await expect(jump).toBeVisible();
    await expect(rows).toHaveCount(rowsBefore);
    await expect(screen).not.toContainText("schluss-marke");
    await jump.click();
    await expect(screen).toContainText("schluss-marke");
    await expect(jump).toHaveCount(0);
  });

  for (const [platform, shortcut] of [["Win32", "Strg+Umschalt+C"], ["MacIntel", "⌘⇧C"]] as const) {
    test(`Kopieren zeigt das Tastenkürzel für ${platform} @desktop`, async ({ app }) => {
      await app.addInitScript((value) => Object.defineProperty(navigator, "platform", { value }), platform);
      await openTerminalDirect(app);
      await app.getByRole("button", { name: "Kopieren" }).hover();
      await expect(app.getByRole("tooltip")).toHaveText(shortcut);
    });
  }
});

test.describe("Markieren und Kopieren (Nutzerreport 01.12.2026)", () => {
  const MARK = "MARKERABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

  test("Handy: langes Drücken + Ziehen markiert, Kopieren schreibt den Text (BUG-0329)", async ({ app }, info) => {
    // xterm.js hört nur auf Mausereignisse; Chrome (Android) erzeugt für einen
    // Touch-Drag keine. Die Geste: halten → Auswahl beginnt, ziehen → erweitert.
    test.skip(info.project.name !== "mobile", "Touch-Geste per CDP im Handy-Projekt");
    test.setTimeout(60_000);
    await openTerminal(app);
    await connectAndEcho(app, MARK);
    const bounds = await markBounds(app, MARK);
    const cdp = await app.context().newCDPSession(app);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bounds.x1, y: bounds.y }] });
    // Der Langdruck ist per Definition ein Zeitmaß — keine Wartebedingung.
    await app.waitForTimeout(600);
    for (let i = 1; i <= 8; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: bounds.x1 + ((bounds.x2 - bounds.x1) * i) / 8, y: bounds.y }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    const copy = app.getByRole("button", { name: "Kopieren" });
    await expect(copy).toBeEnabled();
    await copy.click();
    await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe(MARK);
  });

  for (const uiScale of [1.3, 0.7]) {
    test(`Maus: Auswahl trifft bei UI-Zoom ${uiScale * 100} % genau die gezogene Zeile (BUG-0330) @desktop`, async ({ app }, info) => {
      // Unter html { zoom } teilt xterm visuelle Pixel durch Layout-Zellmaße —
      // ohne Korrektiv fehlte bei 130 % das erste Zeichen, bei 70 % wurde
      // eine Prompt-Zeile weiter oben kopiert.
      test.skip(info.project.name !== "desktop", "Maus-Drag im Desktop-Projekt");
      test.setTimeout(60_000);
      await openTerminalDirect(app, uiScale);
      await connectAndEcho(app, MARK);
      const bounds = await markBounds(app, MARK);
      await app.mouse.move(bounds.x1, bounds.y);
      await app.mouse.down();
      await app.mouse.move(bounds.x2, bounds.y, { steps: 8 });
      await app.mouse.up();
      const copy = app.getByRole("button", { name: "Kopieren" });
      await expect(copy).toBeEnabled();
      await copy.click();
      await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe(MARK);
    });
  }
});

test.describe("Terminal bei Bedarf laden", () => {
  test.use({ serviceWorkers: "block" });
  test("Ladefehler lässt sich auf der Terminalroute wiederholen @desktop", async ({ app, hub }) => {
    let requests = 0;
    let online = false;
    await app.route(/TerminalPage-.*\.js/, (route) => {
      requests++;
      return !online ? route.abort() : route.continue();
    });
    const id = await hub.createSession({ adapter: "opencode", prompt: "Ohne Terminal" });
    const chat = `${hub.origin}/#/sessions/${id}`;
    await app.goto(chat);
    await app.reload();
    const answer = app.locator(".tail-scroll").getByText(/Antwort auf:/).first();
    // sim/P0036: Das Terminal lädt im Leerlauf vor; scheitert das, bleibt der Chat davon unberührt.
    await expect(answer).toBeVisible();
    await app.goto(`${hub.origin}/#/terminal`);
    await expect(app.getByRole("alert").filter({ hasText: "Terminal konnte nicht geladen werden" })).toBeVisible();
    expect(requests).toBeGreaterThan(0);
    await app.goto(chat);
    await expect(answer).toBeVisible();
    await app.goto(`${hub.origin}/#/terminal`);
    await expect(app.getByRole("alert").filter({ hasText: "Terminal konnte nicht geladen werden" })).toBeVisible();
    requests = 0;
    online = true;
    await app.getByRole("button", { name: "Seite neu laden" }).click();
    await expect(app.getByLabel("Terminal-Ziel")).toContainText("Hub-Host");
    expect(requests).toBe(1);
  });

  test("ein Tab von vor dem Hub-Update öffnet das Terminal weiter (sim/P0036) @desktop", async ({ app, hub }) => {
    let deployed = false;
    await app.route(/TerminalPage-.*\.js/, (route) =>
      // Nach dem Update gibt es die Datei des alten Builds nicht mehr.
      deployed ? route.fulfill({ status: 404, contentType: "text/plain", body: "not found" }) : route.continue(),
    );
    const id = await hub.createSession({ adapter: "opencode", prompt: "Vor dem Update" });
    await app.goto(`${hub.origin}/#/sessions/${id}`);
    await expect(app.locator(".tail-scroll").getByText(/Antwort auf:/).first()).toBeVisible();
    // Im Leerlauf lädt die App das Terminal vor; aus dem Browser-Cache sieht das die Route nicht, die Ladeliste schon.
    const preloaded = () => app.evaluate(() => performance.getEntriesByType("resource").some((e) => /TerminalPage-.*\.js/.test(e.name)));
    await expect.poll(preloaded, { timeout: 10_000 }).toBe(true);
    deployed = true;
    await app.evaluate(() => void (location.hash = "#/terminal"));
    await expect(app.getByLabel("Terminal-Ziel")).toContainText("Hub-Host");
    await expect(app.getByRole("alert").filter({ hasText: "Terminal konnte nicht geladen werden" })).toHaveCount(0);
  });
});
