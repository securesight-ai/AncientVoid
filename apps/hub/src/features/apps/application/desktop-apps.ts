import { DESKTOP_APP_ID, type DesktopAppStart, type DesktopAppsState } from "@ancientvoid/contracts";
import { indexIcons, isIndexedIcon, resolveIconPath } from "../domain/icon-index.ts";
import { collectLauncherApps, launchArgv, toDesktopApp, type LauncherApp } from "../domain/launcher-entry.ts";
import type { DesktopAppsApi, LauncherIcon, LauncherIo } from "./ports.ts";

/** Wie lange ein einmal gelesenes Symbolverzeichnis gilt; danach liest der nächste Abruf es neu. */
const ICON_INDEX_MS = 60_000;
/** Wie lange eine gelesene Starter-Liste für Liste und Symbole gilt. Der Start liest immer frisch. */
const LIST_MS = 5_000;

type IconIndex = { indexed: Map<string, string>; themed: Map<string, string> };

/** EPIC-P125 (ADR-0167): die Einträge des Starters lesen und auf Verlangen des Menschen starten. Der Hub hält dazu keinen Zustand. */
export class DesktopApps implements DesktopAppsApi {
  private readonly io: LauncherIo;
  private icons: Promise<IconIndex> | null = null;
  private iconsAt = 0;
  private list: { at: number; apps: LauncherApp[] } | null = null;

  constructor(io: LauncherIo) {
    this.io = io;
  }

  state(): DesktopAppsState {
    if (!this.io.hasCommand("gtk-launch")) return { available: false, reason: "no-launcher" };
    return { available: true, apps: this.listed().map(toDesktopApp) };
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
    const app = this.listed().find((candidate) => candidate.id === id);
    if (!app) return null;
    const { indexed, themed } = await this.iconIndex();
    const path = resolveIconPath(app.icon, indexed, themed);
    return path === null ? null : this.io.readIcon(path);
  }

  private read(): LauncherApp[] {
    return collectLauncherApps(this.io.readEntries(), this.io.env());
  }

  /** Liste und Symbole: Ein Sturm von hundert Symbolanfragen läse die Einträge sonst hundertmal. */
  private listed(): LauncherApp[] {
    const now = this.io.now();
    if (this.list === null || now - this.list.at > LIST_MS) this.list = { at: now, apps: this.read() };
    return this.list.apps;
  }

  /**
   * Das Verzeichnis wird gelesen, wenn es fehlt oder alt ist; gleiche Zeitpunkte teilen sich den einen Lesevorgang.
   * Dieselbe Liste, zwei Blicke: erst Apps und Geräte wie beim Starter, dann der Rest des Themas.
   */
  private iconIndex(): Promise<IconIndex> {
    const now = this.io.now();
    if (this.icons === null || now - this.iconsAt > ICON_INDEX_MS) {
      this.iconsAt = now;
      this.icons = this.io.readIconFiles().then((files) => {
        const index: IconIndex = {
          indexed: indexIcons(files.map((dir) => dir.filter(isIndexedIcon))),
          themed: indexIcons(files.map((dir) => dir.filter((path) => !isIndexedIcon(path)))),
        };
        // Ein leerer Versuch zählt nicht: Der nächste Abruf liest erneut.
        if (index.indexed.size === 0) this.iconsAt = 0;
        return index;
      });
    }
    return this.icons;
  }
}
