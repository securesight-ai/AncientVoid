import { DESKTOP_APP_ID, type DesktopAppStart, type DesktopAppsState } from "@ancientvoid/contracts";
import { collectLauncherApps, launchArgv, toDesktopApp, type LauncherApp } from "../domain/launcher-entry.ts";
import type { DesktopAppsApi, LauncherIo } from "./ports.ts";

/** EPIC-P125 (ADR-0167): die Einträge des Starters lesen und auf Verlangen des Menschen starten. Der Hub hält dazu keinen Zustand. */
export class DesktopApps implements DesktopAppsApi {
  private readonly io: LauncherIo;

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

  private read(): LauncherApp[] {
    return collectLauncherApps(this.io.readEntries(), this.io.env());
  }
}
