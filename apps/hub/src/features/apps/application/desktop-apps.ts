import { DESKTOP_APP_ID, type DesktopAppStart, type DesktopAppsState } from "@ancientvoid/contracts";
import { indexIcons, isIndexedIcon, resolveIconPath } from "../domain/icon-index.ts";
import { collectLauncherApps, launchArgv, toDesktopApp, type LauncherApp } from "../domain/launcher-entry.ts";
import type { DesktopAppsApi, LauncherIcon, LauncherIo } from "./ports.ts";

/** Wie lange ein einmal gelesenes Symbolverzeichnis gilt; danach liest der nächste Abruf es neu. */
const ICON_INDEX_MS = 60_000;

/** EPIC-P125 (ADR-0167): die Einträge des Starters lesen und auf Verlangen des Menschen starten. Der Hub hält dazu keinen Zustand. */
export class DesktopApps implements DesktopAppsApi {
  private readonly io: LauncherIo;
  private icons: { indexed: Map<string, string>; themed: Map<string, string> } | null = null;
  private iconsAt = 0;

  constructor(io: LauncherIo) {
    this.io = io;
  }

  state(): DesktopAppsState {
    if (!this.io.hasCommand("gtk-launch")) return { available: false, reason: "no-launcher" };
    return { available: true, apps: this.read().map(toDesktopApp) };
  }

  async start(id: string): Promise<DesktopAppStart> {
    if (!DESKTOP_APP_ID.test(id)) return { ok: false, reason: "not-found", detail: null };
    // Die Liste wird unmittelbar vorher gelesen: Befehl und Argumente stammen aus dem Eintrag, nie aus der Anfrage.
    const app = this.read().find((candidate) => candidate.id === id);
    if (!app) return { ok: false, reason: "not-found", detail: null };
    const argv = launchArgv(app, {
      uwsmApp: this.io.hasCommand("uwsm-app"),
      gtkLaunch: this.io.hasCommand("gtk-launch"),
      tui: this.io.hasCommand("omarchy-launch-tui"),
    });
    if (argv === "no-launcher") return { ok: false, reason: "unavailable", detail: null };
    const started = await this.io.start(argv);
    return started.ok ? { ok: true, app: toDesktopApp(app) } : { ok: false, reason: "failed", detail: started.detail };
  }

  async icon(id: string): Promise<LauncherIcon | null> {
    if (!DESKTOP_APP_ID.test(id)) return null;
    const app = this.read().find((candidate) => candidate.id === id);
    if (!app) return null;
    const { indexed, themed } = this.iconIndex();
    const path = resolveIconPath(app.icon, indexed, themed);
    return path === null ? null : this.io.readIcon(path);
  }

  private read(): LauncherApp[] {
    return collectLauncherApps(this.io.readEntries(), this.io.env());
  }

  /** Das Verzeichnis wird gelesen, wenn es fehlt oder alt ist; ein leerer Versuch zählt nicht. */
  private iconIndex(): { indexed: Map<string, string>; themed: Map<string, string> } {
    const now = this.io.now();
    if (this.icons === null || now - this.iconsAt > ICON_INDEX_MS) {
      // Dieselbe Liste, zwei Blicke: erst Apps und Geräte wie beim Starter, dann der Rest des Themas.
      const files = this.io.readIconFiles();
      this.icons = {
        indexed: indexIcons(files.map((dir) => dir.filter(isIndexedIcon))),
        themed: indexIcons(files.map((dir) => dir.filter((path) => !isIndexedIcon(path)))),
      };
      this.iconsAt = this.icons.indexed.size === 0 ? 0 : now;
    }
    return this.icons;
  }
}
