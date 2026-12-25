import { describe, expect, it } from "vitest";
import {
  applicationDirs,
  collectLauncherApps,
  execWords,
  launchArgv,
  launcherId,
  parseDesktopEntry,
  toDesktopApp,
  type LauncherEnv,
} from "../../../src/features/apps/domain/launcher-entry.ts";

/** EPIC-P125 (ADR-0167): Auswertung der Starter-Einträge mit den Regeln des Starters von Omarchy. */

const env: LauncherEnv = {
  home: "/home/mensch",
  dataHome: "/home/mensch/.local/share",
  dataDirs: ["/usr/local/share", "/usr/share"],
  desktops: ["Hyprland"],
  language: "de",
  hides: ["btop"],
};

const entry = (id: string, fields: string) => ({ id, content: `[Desktop Entry]\nType=Application\n${fields}\n` });

describe("parseDesktopEntry", () => {
  it("liest die Gruppe [Desktop Entry] mit Maskierungen, Sprachvariante und Schaltern", () => {
    const parsed = parseDesktopEntry(
      [
        "# Kommentar",
        "[Desktop Entry]",
        "Type=Application",
        "Name=Files",
        "Name[de]=Dateien",
        "Name[de_AT]=Akten",
        "Name[fr]=Fichiers",
        "Comment=Open\\sthe\\nfolder",
        "Icon=org.xfce.FileManager",
        "Exec=thunar %F",
        "Terminal=false",
        "NoDisplay=true",
        "OnlyShowIn=XFCE;GNOME;",
        "",
        "[Desktop Action open]",
        "Name=Aktion",
        "Exec=anderes",
      ].join("\r\n"),
      "de",
    );
    expect(parsed).toMatchObject({
      type: "Application",
      name: "Akten",
      comment: "Open the\nfolder",
      icon: "org.xfce.FileManager",
      exec: "thunar %F",
      terminal: false,
      noDisplay: true,
      onlyShowIn: ["XFCE", "GNOME"],
      notShowIn: [],
    });
  });

  it("nimmt die Sprache ohne Land, sonst den Grundwert; eine andere Sprache zählt nicht", () => {
    const text = "[Desktop Entry]\nName=Files\nName[de]=Dateien\nName[fr]=Fichiers\n";
    expect(parseDesktopEntry(text, "de")?.name).toBe("Dateien");
    expect(parseDesktopEntry(text, "en")?.name).toBe("Files");
    expect(parseDesktopEntry(text, null)?.name).toBe("Files");
  });

  it("ohne Gruppe oder mit leerem Grundwert bleibt es bei dem, was dasteht", () => {
    expect(parseDesktopEntry("Name=Nirgendwo\n", "de")).toMatchObject({ type: null, name: null });
    expect(parseDesktopEntry("[Desktop Entry]\nType=Directory\n", "de")?.type).toBe("Directory");
  });
});

describe("execWords", () => {
  it("Anführungszeichen und Rückstrich wie in der Spezifikation; leere Argumente bleiben", () => {
    expect(execWords(`omarchy-launch-webapp "http://127.0.0.1:5020" ''`)).toEqual(["omarchy-launch-webapp", "http://127.0.0.1:5020", ""]);
    expect(execWords(`sh -c "cd \\"a b\\" && exec x" --flag=val`)).toEqual(["sh", "-c", 'cd "a b" && exec x', "--flag=val"]);
    expect(execWords("printf 'a\\ b'")).toEqual(["printf", "a\\ b"]);
  });
});

describe("collectLauncherApps", () => {
  const files = [
    { id: "Google Maps", content: "[Desktop Entry]\nType=Application\nName=Google Maps\nExec=omarchy-launch-webapp https://maps.google.com\n" },
    entry("zen", "Name=Zenze\nComment[de]=Zeichnen\nIcon=zen\nExec=omarchy-launch-webapp \"https://example.org\""),
    entry("zen", "Name=System-Zen\nExec=anderes"),
    entry("kde4-konsole", "Name=Konsole\nExec=konsole %U\nTerminal=true"),
    entry("rechner", "Exec=gnome-calculator\nIcon=org.gnome.Calculator"),
    entry("hidden", "Name=Versteckt\nNoDisplay=true"),
    entry("gone", "Name=Weg\nHidden=true"),
    entry("onlygnome", "Name=Nur GNOME\nOnlyShowIn=GNOME;"),
    entry("nothypr", "Name=Nicht hier\nNotShowIn=Hyprland;GNOME;"),
    entry("btop", "Name=Aktivität"),
    entry("link", "Type=Link\nName=Verknüpfung"),
    { id: "kopflos", content: "Name=Ohne Gruppe\nExec=x\n" },
    { id: "pfad/strich", content: "[Desktop Entry]\nType=Application\nExec=x\n" },
    { id: "-schalter", content: "[Desktop Entry]\nType=Application\nName=Schalter\nExec=x\n" },
  ];

  it("führt genau die Einträge, die der Starter führt: Vorrang der ersten Fundstelle, alphabetisch", () => {
    const ids = collectLauncherApps(files, env).map((app) => `${app.id}:${app.name}:${app.kind}`);
    expect(ids).toEqual(["Google Maps:Google Maps:webapp", "kde4-konsole:Konsole:terminal", "rechner:rechner:app", "zen:Zenze:webapp"]);
  });

  it("eine ausgeblendete erste Fundstelle hält die Kennung besetzt", () => {
    const apps = collectLauncherApps([entry("x", "Name=Alt\nNoDisplay=true"), entry("x", "Name=Neu")], env);
    expect(apps).toEqual([]);
  });

  it("OnlyShowIn trifft die laufende Sitzung; ohne Ausblendungen im Weg steht der Eintrag", () => {
    const files = [entry("onlyhypr", "Name=Hier\nOnlyShowIn=Hyprland"), entry("nothypr", "Name=Weg\nNotShowIn=Hyprland")];
    expect(collectLauncherApps(files, env).map((app) => app.id)).toEqual(["onlyhypr"]);
    expect(collectLauncherApps(files, { ...env, desktops: ["GNOME"] }).map((app) => app.id)).toEqual(["nothypr"]);
  });

  it("der Vertrag trägt weder Exec noch Terminal-Kennzeichen", () => {
    const app = collectLauncherApps([entry("kde4-konsole", "Name=Konsole\nExec=konsole %U\nTerminal=true")], env)[0]!;
    expect(toDesktopApp(app)).toEqual({ id: "kde4-konsole", name: "Konsole", comment: null, icon: null, kind: "terminal" });
  });
});

describe("launchArgv — der Startweg des Starters", () => {
  const webapp = collectLauncherApps([entry("zen", "Exec=omarchy-launch-webapp \"https://example.org\"")], env)[0]!;
  const terminal = collectLauncherApps([entry("kde4-konsole", "Exec=konsole %U\nTerminal=true")], env)[0]!;
  const tui = collectLauncherApps([entry("nvim", "Exec=nvim %F\nTerminal=true")], env)[0]!;

  it("Programm und Web-App: gtk-launch, unter uwsm-app wenn es da ist", () => {
    expect(launchArgv(webapp, { uwsmApp: true, gtkLaunch: true, tui: false })).toEqual(["uwsm-app", "--", "gtk-launch", "--", "zen.desktop"]);
    expect(launchArgv(webapp, { uwsmApp: false, gtkLaunch: true, tui: false })).toEqual(["gtk-launch", "zen"]);
  });

  it("Terminal-Eintrag: omarchy-launch-tui mit Exec ohne Feldcodes, sonst gtk-launch", () => {
    expect(launchArgv(tui, { uwsmApp: true, gtkLaunch: true, tui: true })).toEqual(["omarchy-launch-tui", "nvim"]);
    expect(launchArgv(terminal, { uwsmApp: false, gtkLaunch: true, tui: false })).toEqual(["gtk-launch", "kde4-konsole"]);
  });

  it("ohne gtk-launch startet kein Programm und keine Web-App, ohne beide kein Terminal-Eintrag", () => {
    expect(launchArgv(webapp, { uwsmApp: true, gtkLaunch: false, tui: true })).toBe("no-launcher");
    expect(launchArgv(tui, { uwsmApp: false, gtkLaunch: false, tui: false })).toBe("no-launcher");
  });
});

describe("Verzeichnisse und Kennungen", () => {
  it("Reihenfolge des Starters; der Nix-Ordner nur, wo es ihn gibt", () => {
    const dirs = applicationDirs(env, (path) => path.endsWith("nix-profile/share/applications"));
    expect(dirs).toEqual([
      "/home/mensch/.local/share/applications",
      "/usr/local/share/applications",
      "/usr/share/applications",
      "/home/mensch/.nix-profile/share/applications",
    ]);
    expect(applicationDirs(env, () => false)).toHaveLength(3);
  });

  it("Kennung: ohne .desktop, Schrägstrich wird Bindestrich", () => {
    expect(launcherId("kde4/konsole.desktop")).toBe("kde4-konsole");
    expect(launcherId("org.gnome.Calculator.desktop")).toBe("org.gnome.Calculator");
  });
});
