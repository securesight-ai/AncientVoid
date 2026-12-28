import { execFileSync } from "node:child_process";
import { test, expect, signIn, dockGo, sessionTab } from "../support/fixtures.ts";
import { TestHub } from "../support/hub.ts";

test.describe("Flotte (EPIC-P6)", () => {
  test.use({ hubOptions: { hostId: "workstation", label: "e2e-home-label" } });

  test("T6.1-Spike: zwei echte Hubs melden sich mit eigener Host-ID und Protokoll", async ({ hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      const [a, b] = await Promise.all([hub.api<{ hostId: string; protocolVersion: number }>("/api/fleet/hello"), peer.api<{ hostId: string; protocolVersion: number }>("/api/fleet/hello")]);
      expect(a.body.hostId).toBe("workstation");
      expect(b.body.hostId).toBe("home-server");
      expect(a.body.protocolVersion).toBe(b.body.protocolVersion);
      const id = await peer.createSession({ adapter: "dummy" });
      expect((await peer.api<{ hostId: string }>(`/api/sessions/${id}`)).body.hostId).toBe("home-server");
    } finally {
      await peer.stop();
    }
  });

  test("T6.2: Host per Einladungscode verbinden, anzeigen und wieder entfernen @desktop", async ({ app }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await dockGo(app, "Einstellungen");
      await expect(app.locator("[data-testid=fleet-self]")).toHaveText("workstation");
      const invite = await peer.api<{ code: string }>("/api/fleet/invites", { body: {} });
      await app.getByLabel("Host hinzufügen — Adresse").fill(peer.origin);
      await app.getByLabel("Einladungscode vom anderen Hub").fill(invite.body.code.toLowerCase());
      await app.getByRole("button", { name: "Host verbinden" }).click();
      await expect(app.locator(".fleet-message.ok")).toHaveText("Verbunden mit home-server.");
      await expect(app.locator("[data-testid=fleet-peer]")).toContainText("home-server");
      await expect(app.locator("[data-testid=fleet-peer]")).toContainText(peer.origin);

      await app.getByLabel("Einladungscode vom anderen Hub").fill(invite.body.code);
      await app.getByLabel("Host hinzufügen — Adresse").fill(peer.origin);
      await app.getByRole("button", { name: "Host verbinden" }).click();
      await expect(app.locator(".fleet-message.reply-error")).toContainText("code already used");

      await app.locator("[data-testid=fleet-peer]").getByRole("button", { name: "Entfernen" }).click();
      await app.getByRole("button", { name: "Wirklich entfernen" }).click();
      await expect(app.locator("[data-testid=fleet-peer]")).toHaveCount(0);
    } finally {
      await peer.stop();
    }
  });

  test("T6.2: auf dem anderen Hub einen Einladungscode erzeugen", async ({ app }) => {
    await dockGo(app, "Einstellungen");
    await app.getByRole("button", { name: "Einladungscode erzeugen" }).click();
    await expect(app.locator(".fleet-invite code")).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await expect(app.locator(".fleet-invite")).toContainText("einmalig");
    // Das QR-Modul lädt nach: erst warten, sonst bricht der Abruf beim Schließen der Seite ab (BUG-0042).
    await expect(app.locator("img.fleet-qr")).toBeVisible();
  });

  test("BUG-0042: lädt das QR-Modul nicht, sagt die Seite es — der Code zum Eintippen bleibt", async ({ app }) => {
    await app.route("**/assets/qrcode-*.js", (route) => route.abort());
    await dockGo(app, "Einstellungen");
    await app.getByRole("button", { name: "Einladungscode erzeugen" }).click();
    await expect(app.locator(".fleet-invite code")).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await expect(app.locator(".fleet-invite")).toContainText("QR-Code konnte nicht geladen werden");
    await expect(app.locator("img.fleet-qr")).toHaveCount(0);
  });

  test("AI-P6-2: Einladung als QR-Code auf dem anderen Hub, mit der Kamera scannen und verbinden", async ({ app, context }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      const other = await context.newPage();
      await signIn(other, peer);
      await other.goto(peer.origin);
      await dockGo(other, "Einstellungen");
      await other.getByRole("button", { name: "Einladungscode erzeugen" }).click();
      await expect(other.locator(".fleet-invite-origin")).toContainText(peer.origin);
      const qr = await other.locator("img.fleet-qr").getAttribute("src");
      expect(qr).toMatch(/^data:image\//);
      await other.close();

      // The phone's camera, pointed at the other hub's screen.
      // Browser code as a string: the e2e tsconfig has no DOM types.
      await app.evaluate(`
        navigator.mediaDevices.getUserMedia = async () => {
          const img = new Image();
          img.src = ${JSON.stringify(qr)};
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 480;
          const ctx = canvas.getContext("2d");
          const paint = () => {
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, 480, 480);
            ctx.drawImage(img, 60, 60, 360, 360);
          };
          paint();
          setInterval(paint, 100);
          return canvas.captureStream(10);
        };
      `);
      await dockGo(app, "Einstellungen");
      await app.getByRole("button", { name: "QR-Code scannen" }).click();
      await expect(app.getByLabel("Host hinzufügen — Adresse")).toHaveValue(peer.origin);
      await expect(app.getByLabel("Einladungscode vom anderen Hub")).toHaveValue(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      await expect(app.locator(".fleet-scanner")).toHaveCount(0);
      await app.getByRole("button", { name: "Host verbinden" }).click();
      await expect(app.locator(".fleet-message.ok")).toHaveText("Verbunden mit home-server.");
    } finally {
      await peer.stop();
    }
  });

  async function pair(home: TestHub, peer: TestHub): Promise<void> {
    const invite = await peer.api<{ code: string }>("/api/fleet/invites", { body: {} });
    const res = await home.api("/api/fleet/peers", { body: { url: peer.origin, code: invite.body.code } });
    expect(res.status).toBe(201);
  }

  test("P129: Quell-Session bleibt bei Übergabe auf dem entfernten Hub @desktop", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      const source = await peer.createSession({ adapter: "dummy", prompt: "Quelle am Server", workspaceMode: "direct" });
      const target = await peer.api<{ id: string }>(`/api/sessions/${source}/handover`, {
        body: { adapter: "opencode", prompt: "Weiter am Server" },
      });
      expect(target.body.id).toBeTruthy();
      const prefix = hub.origin + "/#/hosts/home-server/sessions/";
      await app.goto(prefix + target.body.id);
      await app.reload();
      const link = app.getByRole("link", { name: "Quell-Session öffnen" });
      await expect(link).toHaveAttribute("href", "#/hosts/home-server/sessions/" + source);
      await link.click();
      await expect(app).toHaveURL(prefix + source);
      await expect(app.locator(".session-top-title").first()).toContainText("Quelle am Server");
    } finally {
      await peer.stop();
    }
  });

  test("T6.3/T6.4: beide Hosts in einer Übersicht, Aktionen landen beim richtigen Host @desktop", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      const local = await hub.createSession({ adapter: "opencode", prompt: "Lokal am PC" });
      const remote = await peer.createSession({ adapter: "opencode", prompt: "Auf dem Server" });
      await peer.until(async () => (await peer.api<{ status: string }>(`/api/sessions/${remote}`)).body.status === "idle", "remote idle");

      await app.reload();
      // EPIC-P47: Host-Zustände stehen in der Hosts-Ansicht statt der alten Chips.
      await app.locator("[data-testid=overview-switch-btn]", { hasText: "Hosts" }).click();
      await expect(app.locator(".host-card").filter({ hasText: "e2e-home-label" })).toContainText("verbunden");
      await expect(app.locator(".host-card").filter({ hasText: "home-server" })).toContainText("verbunden");
      await app.locator("[data-testid=overview-switch-btn]", { hasText: "Sessions" }).click();
      await expect(app.locator(".session-where").filter({ hasText: "home-server · alpha" })).toBeVisible();
      // The configured display label is independent of the host id and OS hostname.
      const overview = await hub.api<{ hosts: { self: boolean; label?: string }[] }>("/api/fleet");
      const selfLabel = overview.body.hosts.find((h) => h.self)?.label ?? "dieser Rechner";
      await expect(app.locator(".session-where").filter({ hasText: `${selfLabel} · alpha` })).toBeVisible();

      await app.locator(".session-card").filter({ hasText: "home-server · alpha" }).locator(".session-open").click();
      await expect(app).toHaveURL(new RegExp(`#/hosts/home-server/sessions/${remote}`));
      await app.getByRole("button", { name: "Chat" }).click();
      await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Auf dem Server/)).toBeVisible();
      await app.getByPlaceholder("Antworten…").fill("Vom Handy an den Server");
      await app.getByRole("button", { name: "Senden" }).click();
      await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Vom Handy an den Server .*\(fortgesetzt\)|Antwort auf: Vom Handy an den Server/)).toBeVisible();
      const remoteEvents = await peer.events(remote);
      expect(remoteEvents.some((e) => e.type === "user" && e.payload.text === "Vom Handy an den Server")).toBe(true);
      const localEvents = await hub.events(local);
      expect(localEvents.some((e) => e.payload.text === "Vom Handy an den Server")).toBe(false);
    } finally {
      await peer.stop();
    }
  });

  test("T6.3: neue Session auf dem gewählten Host starten", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      await app.reload();
      await app.getByRole("button", { name: "Neue Session" }).click();
      await app.getByLabel("Host").selectOption("home-server");
      await app.getByLabel("Adapter").selectOption("opencode");
      await expect(app.getByLabel("Projekt")).toContainText("alpha (main)");
      await app.getByPlaceholder("Refactore den Auth-Flow…").fill("Auf dem Server starten");
      await app.getByRole("button", { name: "Starten" }).click();
      await expect(app).toHaveURL(/#\/hosts\/home-server\/sessions\//);
      const id = decodeURIComponent(app.url().split("/sessions/")[1]!);
      expect((await peer.api(`/api/sessions/${id}`)).status).toBe(200);
      expect((await hub.api(`/api/sessions/${id}`)).status).toBe(404);
    } finally {
      await peer.stop();
    }
  });

  test("BUG-0311: neues Projekt wird auf dem gewählten Host angelegt", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      await app.reload();
      await app.getByRole("button", { name: "Neue Session" }).click();
      await app.getByLabel("Host").selectOption("home-server");
      await expect(app.getByLabel("Projekt")).toContainText("alpha (main)");
      await app.getByPlaceholder("neues Projekt (Name)").fill("fern-projekt");
      await app.getByRole("button", { name: "+ Anlegen" }).click();
      // Die Neuanlage läuft über die host-gebundene API: Liste und Pfad
      // kommen vom gewählten Host, nicht vom heimischen.
      await expect(app.getByLabel("Projekt")).toContainText("fern-projekt");
      expect(await app.getByLabel("Pfad").inputValue()).toContain(peer.projectsDir);
      const peerList = await peer.api<{ projects: { name: string }[] }>("/api/projects");
      expect(peerList.body.projects.some((p) => p.name === "fern-projekt")).toBe(true);
      const homeList = await hub.api<{ projects: { name: string }[] }>("/api/projects");
      expect(homeList.body.projects.some((p) => p.name === "fern-projekt")).toBe(false);
    } finally {
      await peer.stop();
    }
  });

  test("BUG-0311: Host steht in der Neuanlage über Projekt und Pfad", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      await app.reload();
      await app.getByRole("button", { name: "Neue Session" }).click();
      await expect(app.getByLabel("Host")).toBeVisible();
      // Pfad und wählbares Repo hängen vom Host ab — deshalb führt er das
      // Formular an, nicht Projekt/Pfad.
      const labels = await app.locator(".form-grid label").evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
      const at = (prefix: string) => labels.findIndex((t) => t.startsWith(prefix));
      expect(at("Host")).toBe(0);
      expect(at("Projekt")).toBeGreaterThan(at("Host"));
      expect(at("Pfad")).toBeGreaterThan(at("Host"));
    } finally {
      await peer.stop();
    }
  });

  test("T6.3/AC-P6-3: ein Host fällt aus — die anderen bleiben bedienbar, sein Stand bleibt sichtbar", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      await peer.createSession({ adapter: "dummy" });
      const local = await hub.createSession({ adapter: "opencode", prompt: "Lokal" });
      await app.reload();
      await app.locator("[data-testid=overview-switch-btn]", { hasText: "Hosts" }).click();
      await expect(app.locator(".host-card").filter({ hasText: "home-server" })).toContainText("verbunden");
      await peer.kill("SIGKILL");
      await expect(app.locator(".host-card").filter({ hasText: "home-server" })).toContainText(/veraltet/, { timeout: 15_000 });
      await expect(app.locator(".host-card").filter({ hasText: "home-server" })).toContainText(/Stand \d\d:\d\d/);
      await app.locator("[data-testid=overview-switch-btn]", { hasText: "Sessions" }).click();
      await expect(app.locator(".session-where").filter({ hasText: "home-server · alpha" })).toBeVisible();

      await app.locator(".session-card").filter({ hasText: "e2e-home-label · alpha" }).locator(".session-open").click();
      await app.getByRole("button", { name: "Chat" }).click();
      await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Lokal/)).toBeVisible();
      await hub.until(async () => (await hub.api<{ status: string }>(`/api/sessions/${local}`)).body.status === "idle", "idle");
      await app.getByPlaceholder("Antworten…").fill("Trotzdem weiter");
      await app.getByRole("button", { name: "Senden" }).click();
      await expect(app.locator(".tail-scroll").getByText(/Antwort auf: Trotzdem weiter/)).toBeVisible();
    } finally {
      await peer.stop();
    }
  });

  test("T6.2/AC-P6-4: widerrufene Kopplung wird in der Übersicht benannt", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      await app.reload();
      await app.locator("[data-testid=overview-switch-btn]", { hasText: "Hosts" }).click();
      await expect(app.locator(".host-card").filter({ hasText: "home-server" })).toContainText("verbunden");
      execFileSync(process.execPath, ["apps/hubctl/src/cli.ts", "token", "revoke", "fleet:workstation", "--db", `${peer.dataDir}/hub.db`]);
      await expect(app.locator(".host-card").filter({ hasText: "home-server" })).toContainText("Zugriff entzogen", { timeout: 15_000 });
    } finally {
      await peer.stop();
    }
  });

  test("T6.6: Meldungen, Befehle und Übernehmen gehören zum Host der Session", async ({ app, hub }) => {
    const peer = await TestHub.start({ hostId: "home-server", label: "home-server" });
    try {
      await pair(hub, peer);
      // The bell has taken its first look at the server: from now on its
      // notifications arrive as toasts.
      const firstLook = app.waitForResponse(/\/api\/hosts\/home-server\/notifications/);
      await app.reload();
      await firstLook;
      const remote = await peer.createSession({ adapter: "opencode", prompt: "Lege eine DATEI an" });

      // T8.6: "Zug fertig" lands in the bell (no toast over the content).
      await expect(app.getByRole("button", { name: /Benachrichtigungen \(\d+ neu\)/ })).toBeVisible({ timeout: 15_000 });
      await expect(app.locator(".toast").filter({ hasText: "Zug fertig" })).toHaveCount(0);
      await app.getByRole("button", { name: /Benachrichtigungen/ }).first().click();
      const item = app.locator(".notif-item").filter({ hasText: "home-server · alpha · Zug fertig" });
      await expect(item).toBeVisible({ timeout: 15_000 });
      await item.click();
      await expect(app).toHaveURL(new RegExp(`#/hosts/home-server/sessions/${remote}`));

      await sessionTab(app, "Bericht");
      await expect(app.locator("[data-testid=continue-open]")).toHaveText(/^ssh -t home-server 'cd .* && opencode --session ses_e2e_\w+'$/);
      await expect(app.locator("[data-testid=worktree-card]")).toContainText("auf home-server");
      await expect(app.locator("[data-testid=worktree-open]")).toHaveText(/^code --remote ssh-remote\+home-server /);

      await app.getByRole("button", { name: "Ins Projekt übernehmen" }).click();
      await app.getByRole("button", { name: "Jetzt übernehmen" }).click();
      await expect(app.locator(".apply-result.ok")).toContainText("nach main");
      const { existsSync } = await import("node:fs");
      expect(existsSync(`${peer.alpha}/e2e-change.txt`), "applied on the session's host").toBe(true);
      expect(existsSync(`${hub.alpha}/e2e-change.txt`), "not on this hub").toBe(false);
    } finally {
      await peer.stop();
    }
  });
});
