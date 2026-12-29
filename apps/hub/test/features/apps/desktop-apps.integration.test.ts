import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { FastifyInstance } from "fastify";
import { basicFeatures } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";

/**
 * EPIC-P125 (ADR-0167): Der Hub liest den Starter und startet seine Einträge — nur für den Menschen.
 * Der Starter ist nachgebaut: eigene XDG-Verzeichnisse, ein eigener Pfad mit `gtk-launch`, `uwsm-app`
 * und `omarchy-launch-tui`, die nur vermerken. Nichts öffnet ein Fenster.
 */
const SAVED_KEYS = ["HOME", "PATH", "XDG_DATA_HOME", "XDG_DATA_DIRS", "XDG_CURRENT_DESKTOP", "LC_ALL", "LC_MESSAGES", "OMARCHY_PATH"] as const;
/** Ein gültiges Bild 1 × 1 und eines, das kein Bild ist. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="#f0f" /></svg>\n';
/** Eine ICO-Datei: der Behälterkopf, ein Verzeichniseintrag (16 × 16), dann das Bild — so steht „magic-keys“ am Rechner des Nutzers. */
const ICO = Buffer.concat([Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 16, 16, 0x00, 0x00, 0x01, 0x00, 32, 0x00, 0x00, 0x00, 0x00, 0x00, 22, 0x00, 0x00, 0x00]), PNG]);

describe("apps routes (integration, EPIC-P125)", () => {
  let base: string;
  let bin: string;
  let marker: string;
  let app: FastifyInstance;
  let token: string;
  let agentToken: string;
  const saved: Partial<Record<(typeof SAVED_KEYS)[number], string | undefined>> = {};

  const write = async (path: string, content: string | Uint8Array, mode = 0o644) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { mode });
    await chmod(path, mode);
  };
  const launcher = (name: string) => join(bin, name);
  const gtkLaunchOk = () => write(launcher("gtk-launch"), `#!/bin/sh\nprintf 'gtk-launch %s\\n' "$*" >> "${marker}"\n`, 0o755);
  /** Die Kopfzeilen werden je Aufruf gebildet: Die Token entstehen erst in `beforeAll`. */
  const as = (tokenOf: () => string) => ({ get headers() { return { authorization: `Bearer ${tokenOf()}` }; } });
  const human = as(() => token);
  const agent = as(() => agentToken);

  beforeAll(async () => {
    for (const key of SAVED_KEYS) saved[key] = process.env[key];
    base = await mkdtemp(join(tmpdir(), "av-apps-int-"));
    bin = join(base, "bin");
    marker = join(base, "aufrufe.log");
    await mkdir(bin);
    // Der Pfad enthält nur die nachgebauten Befehle und Node: Was dieser Rechner sonst an Startern hat, spielt keine Rolle.
    process.env.PATH = `${bin}:${dirname(process.execPath)}`;
    process.env.HOME = join(base, "home");
    process.env.XDG_DATA_HOME = join(base, "nutzer");
    process.env.XDG_DATA_DIRS = join(base, "system");
    process.env.XDG_CURRENT_DESKTOP = "Hyprland";
    // Die Sprache kommt über LC_MESSAGES: LC_ALL ginge vor, und eine unbekannte locale dort ließe jede Shell murren.
    delete process.env.LC_ALL;
    process.env.LC_MESSAGES = "de_DE.UTF-8";
    process.env.OMARCHY_PATH = join(base, "omarchy");
    const user = join(base, "nutzer", "applications");
    await write(join(user, "zen.desktop"), '[Desktop Entry]\nType=Application\nName=Zen\nName[de]=Zenze\nComment[de]=Zeichnen\nIcon=zen\nExec=omarchy-launch-webapp "https://example.org"\n');
    await write(join(user, "kde4", "konsole.desktop"), "[Desktop Entry]\nType=Application\nName=Konsole\nExec=konsole %U\nTerminal=true\n");
    await write(join(user, "kopflos.desktop"), "Name=Ohne Gruppe\nExec=x\n");
    await write(join(user, "rechner.desktop"), "[Desktop Entry]\nType=Application\nName=Rechner\nExec=gnome-calculator\nIcon=org.gnome.Calculator\n");
    await write(join(user, "hidden.desktop"), "[Desktop Entry]\nType=Application\nName=Versteckt\nNoDisplay=true\nExec=x\n");
    await write(join(user, "onlygnome.desktop"), "[Desktop Entry]\nType=Application\nName=Nur GNOME\nOnlyShowIn=GNOME;\nExec=x\n");
    await write(join(user, "btop.desktop"), "[Desktop Entry]\nType=Application\nName=Aktivität\nExec=btop\n");
    await write(join(base, "system", "applications", "zen.desktop"), "[Desktop Entry]\nType=Application\nName=System-Zen\nExec=anderes\n");
    await write(join(base, "omarchy", "default", "omarchy", "launcher.hides"), "btop\ncmake-gui\n");
    // T125.5: Symbolverzeichnisse wie beim Starter — eigene vor System, in beiden die Ordner eines Themas.
    await write(join(user, "kaputt.desktop"), "[Desktop Entry]\nType=Application\nName=Kaputt\nExec=x\nIcon=broken\n");
    await write(join(user, "hyonix.desktop"), "[Desktop Entry]\nType=Application\nName=Hyonix\nExec=x\nIcon=netz\n");
    // Ein absoluter Pfad in Icon= geht an den Bildlader des Starters, und der kennt auch ICO.
    const ico = join(base, "nutzer", "icons", "mk.ico");
    await write(ico, ICO);
    await write(join(user, "magic-keys.desktop"), `[Desktop Entry]\nType=Application\nName=Magic Keys\nExec=x\nIcon=${ico}\n`);
    const userIcons = join(base, "nutzer", "icons", "hicolor");
    const systemIcons = join(base, "system", "icons", "Adwaita");
    await write(join(userIcons, "48x48", "apps", "zen.png"), PNG);
    await write(join(userIcons, "scalable", "apps", "zen.svg"), SVG);
    await write(join(userIcons, "48x48", "apps", "broken.png"), "kein Bild\n");
    await write(join(systemIcons, "256x256", "apps", "zen.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" /></svg>\n');
    await write(join(systemIcons, "48x48", "apps", "org.gnome.Calculator.png"), PNG);
    await write(join(systemIcons, "48x48", "mimetypes", "application-x-executable.png"), PNG);
    // Ein Symbol außerhalb von Apps und Geräten: Der Starter findet es über das Thema, nicht über sein Verzeichnis.
    await write(join(systemIcons, "22x22", "places", "netz.png"), PNG);

    const hubDir = join(base, "hub");
    const db = new HubDatabase(join(hubDir, "hub.db"));
    const store = new EventStore(join(hubDir, "sessions"));
    const registry = new AdapterRegistry();
    registry.register("dummy", () => ({
      id: "dummy",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: false, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: false, interrupt: false }) }),
      async start(_spec, ctx) {
        return { sessionId: ctx.sessionId };
      },
      async steer() {
        return { ok: true };
      },
      async recover(sessionId) {
        return { sessionId };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    }));
    const sessions = createSessionManager({ db, events: store, adapters: registry, workers: new ProcessRunner() });
    await sessions.recoverAll();
    const tokens = new TokenService(db);
    token = tokens.issue("mensch").token;
    agentToken = tokens.issue("agent:e2e").token;
    app = await createHubApp(hubAppDeps({ session: sessions, db, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, store, projectRoots: [base], dataDir: join(hubDir, "data") }));
  }, 60_000);

  afterAll(async () => {
    await app.close();
    for (const key of SAVED_KEYS) {
      const value = saved[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("liest den Starter mit dessen Regeln: Vorrang des Nutzers, Sprache, ausgeblendete fehlen", async () => {
    await gtkLaunchOk();
    const res = await app.inject({ method: "GET", url: "/api/apps/desktop", ...human });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      available: true,
      apps: [
        { id: "hyonix", name: "Hyonix", comment: null, icon: "netz", kind: "app" },
        { id: "kaputt", name: "Kaputt", comment: null, icon: "broken", kind: "app" },
        { id: "kde4-konsole", name: "Konsole", comment: null, icon: null, kind: "terminal" },
        { id: "magic-keys", name: "Magic Keys", comment: null, icon: join(base, "nutzer", "icons", "mk.ico"), kind: "app" },
        { id: "rechner", name: "Rechner", comment: null, icon: "org.gnome.Calculator", kind: "app" },
        { id: "zen", name: "Zenze", comment: "Zeichnen", icon: "zen", kind: "webapp" },
      ],
    });
  });

  it("ein Agenten-Token liest und startet nichts (403)", async () => {
    await gtkLaunchOk();
    await rm(marker, { force: true });
    expect((await app.inject({ method: "GET", url: "/api/apps/studio/film", ...agent })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: "/api/apps/studio/schnitt/1", ...agent })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/apps/studio/montage", payload: { rev: 1 }, ...agent })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/apps/studio/start", ...agent })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/apps/studio/projekt", payload: { rev: 1 }, ...agent })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/api/apps/studio/animatic", payload: { rev: 1 } })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/api/apps/studio/stand" })).statusCode).toBe(401);
    const read = await app.inject({ method: "GET", url: "/api/apps/desktop", ...agent });
    const start = await app.inject({ method: "POST", url: "/api/apps/desktop/zen/start", ...agent });
    expect(read.statusCode).toBe(403);
    expect(start.statusCode).toBe(403);
    await expect(readFile(marker, "utf8")).rejects.toThrow();
  });

  it("ohne Token bleibt beides zu (401)", async () => {
    expect((await app.inject({ method: "GET", url: "/api/apps/desktop" })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/api/apps/desktop/zen/start" })).statusCode).toBe(401);
  });

  it("ein Mensch startet eine Web-App ohne uwsm-app: gtk-launch mit der Kennung", async () => {
    await gtkLaunchOk();
    await rm(marker, { force: true });
    const res = await app.inject({ method: "POST", url: "/api/apps/desktop/zen/start", ...human });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, app: { id: "zen", name: "Zenze", comment: "Zeichnen", icon: "zen", kind: "webapp" } });
    expect(await readFile(marker, "utf8")).toBe("gtk-launch zen\n");
  });

  it("mit uwsm-app läuft derselbe Aufruf wie im Starter", async () => {
    await write(launcher("uwsm-app"), `#!/bin/sh\nprintf 'uwsm-app %s\\n' "$*" >> "${marker}"\n[ "$1" = "--" ] && shift\nexec "$@"\n`, 0o755);
    await gtkLaunchOk();
    await rm(marker, { force: true });
    const res = await app.inject({ method: "POST", url: "/api/apps/desktop/zen/start", ...human });
    expect(res.statusCode).toBe(200);
    expect(await readFile(marker, "utf8")).toBe("uwsm-app -- gtk-launch -- zen.desktop\ngtk-launch -- zen.desktop\n");
    await rm(launcher("uwsm-app"));
  });

  it("ein Terminal-Eintrag geht über omarchy-launch-tui, ohne Feldcodes", async () => {
    await write(launcher("omarchy-launch-tui"), `#!/bin/sh\nprintf 'tui %s\\n' "$*" >> "${marker}"\n`, 0o755);
    await gtkLaunchOk();
    await rm(marker, { force: true });
    const res = await app.inject({ method: "POST", url: "/api/apps/desktop/kde4-konsole/start", ...human });
    expect(res.statusCode).toBe(200);
    expect(await readFile(marker, "utf8")).toBe("tui konsole\n");
    await rm(launcher("omarchy-launch-tui"));
  });

  it("eine unbekannte oder unzulässige Kennung startet nichts (404)", async () => {
    await gtkLaunchOk();
    await rm(marker, { force: true });
    for (const id of ["hidden", "btop", "fehlt", "a%20b"]) {
      const res = await app.inject({ method: "POST", url: `/api/apps/desktop/${id}/start`, ...human });
      expect(res.statusCode, id).toBe(404);
      expect(res.json()).toEqual({ ok: false, reason: "not-found", detail: null });
    }
    // Ein kodierter Schrägstrich oder ein `..`-Abschnitt — auch kodiert, die Adressauflösung nimmt ihn vorweg — trifft die
    // Route gar nicht: Fastifys eigenes 404, ebenfalls ohne Start.
    for (const url of ["/api/apps/desktop/zen%2Fstart/start", "/api/apps/desktop/../start", "/api/apps/desktop/%2E%2E/start"]) {
      expect((await app.inject({ method: "POST", url, ...human })).statusCode, url).toBe(404);
    }
    await expect(readFile(marker, "utf8")).rejects.toThrow();
  });

  it("endet der Start sofort mit einem Fehler, kommt der Grund (500, failed)", async () => {
    await write(launcher("gtk-launch"), '#!/bin/sh\necho "kein Eintrag: $1" >&2\nexit 2\n', 0o755);
    const res = await app.inject({ method: "POST", url: "/api/apps/desktop/zen/start", ...human });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ ok: false, reason: "failed", detail: "kein Eintrag: zen" });
  });

  it("T125.5: das Symbol kommt als Datei aus dem Verzeichnis des Starters — SVG vor PNG, eigenes vor System, Skript gesperrt", async () => {
    await gtkLaunchOk();
    const svg = await app.inject({ method: "GET", url: "/api/apps/desktop/zen/icon", ...human });
    expect(svg.statusCode).toBe(200);
    expect(svg.headers["content-type"]).toBe("image/svg+xml");
    expect(svg.headers["content-security-policy"]).toBe("sandbox; default-src 'none'");
    expect(svg.headers["x-content-type-options"]).toBe("nosniff");
    expect(svg.rawPayload.toString("utf8")).toBe(SVG);
    const png = await app.inject({ method: "GET", url: "/api/apps/desktop/rechner/icon", ...human });
    expect(png.statusCode).toBe(200);
    expect(png.headers["content-type"]).toBe("image/png");
    expect([...png.rawPayload]).toEqual([...PNG]);
  });

  it("T125.5: ohne Symbol im Eintrag kommt das allgemeine Programmsymbol; eine Datei ohne Bild, eine unbekannte Kennung und ein Agent bekommen nichts", async () => {
    const fallback = await app.inject({ method: "GET", url: "/api/apps/desktop/kde4-konsole/icon", ...human });
    expect(fallback.statusCode).toBe(200);
    expect([...fallback.rawPayload]).toEqual([...PNG]);
    // Ein Name außerhalb von Apps und Geräten kommt aus dem Rest des Themas.
    expect([...(await app.inject({ method: "GET", url: "/api/apps/desktop/hyonix/icon", ...human })).rawPayload]).toEqual([...PNG]);
    for (const id of ["kaputt", "fehlt"]) {
      expect((await app.inject({ method: "GET", url: `/api/apps/desktop/${id}/icon`, ...human })).statusCode, id).toBe(404);
    }
    expect((await app.inject({ method: "GET", url: "/api/apps/desktop/zen/icon", ...agent })).statusCode).toBe(403);
  });

  it("T125.5: eine ICO-Datei hinter einem absoluten Icon= kommt als Bild — der Starter zeigt sie mit seinem Bildlader auch", async () => {
    const res = await app.inject({ method: "GET", url: "/api/apps/desktop/magic-keys/icon", ...human });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/x-icon");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect([...res.rawPayload]).toEqual([...ICO]);
  });

  it("ohne Starter auf diesem Rechner: Zustand unavailable, Start 501", async () => {
    await rm(launcher("gtk-launch"));
    const state = await app.inject({ method: "GET", url: "/api/apps/desktop", ...human });
    expect(state.json()).toEqual({ available: false, reason: "no-launcher" });
    const res = await app.inject({ method: "POST", url: "/api/apps/desktop/zen/start", ...human });
    expect(res.statusCode).toBe(501);
    expect(res.json()).toEqual({ ok: false, reason: "unavailable", detail: null });
  });
});
