import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, openHead, closeHead } from "../support/fixtures.ts";
import { repoRoot, type TestHub } from "../support/hub.ts";
import { standIn } from "../support/stand-in.ts";

/**
 * EPIC-P54 (ADR-0110): Ralph im Hub — die Schleife treibt jede promptbare CLI.
 * Am Test-Hub steht der Stand-in `e2e/support/ralph-agent.mjs` für den echten
 * Agenten; bewiesen wird der Weg durchs Start-Formular, die loop.*-Events und
 * das Menschen-Gate `wartend`. Echter Grind mit echtem LLM: T54.6 → P000.
 */
const agent = `node ${repoRoot}/e2e/support/ralph-agent.mjs {prompt}`;
/** BUG-0347: ein Zug, der läuft, bis die Prüfung ihn freigibt — die Oberfläche wird geprüft, während er läuft. */
const slowAgent = `node ${repoRoot}/e2e/support/ralph-agent-slow.mjs {prompt}`;
/** Gibt den laufenden Stand-in-Zug frei (die Datei im Projektverzeichnis). */
const releaseTurn = (hub: TestHub) => writeFileSync(`${hub.alpha}/e2e-turn-go`, "go");

/** BUG-0339/0340: die Notifications einer Loop-Session — Ziel statt Ordner, Zugende stumm, kein Doppel. */
type Feed = { sessionId: string; kind: string; level: string; title: string };
const feedFor = async (hub: TestHub, id: string): Promise<Feed[]> =>
  (await hub.api<{ items: Feed[] }>("/api/notifications?limit=200")).body.items.filter((n) => n.sessionId === id);


test.describe("Ralph im Hub (EPIC-P54)", () => {
  test.use({ hubOptions: { ralphHub: true } });

  test("Ralph-Loop im Start-Formular wählen, Grind läuft bis zum Menschen-Gate wartend (AC-P54-1)", async ({ app, hub }) => {
    // Zwei Aufgaben ins Projekt legen — die Saat des Loops liest sie aus epics/ (AC-P54-2).
    mkdirSync(`${hub.alpha}/epics`, { recursive: true });
    writeFileSync(`${hub.alpha}/epics/EPIC-T1-e2e.md`, "# EPIC-T1\n\n- [ ] **T1.1** Erste Aufgabe\n- [ ] **T1.2** Zweite Aufgabe\n");
    await app.getByRole("button", { name: "Neue Session" }).click();
    const loop = app.getByLabel("Loop", { exact: true });
    await loop.selectOption("ralph-hub");
    await app.getByLabel("Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)").fill("EPIC-T1");
    await app.getByLabel(/Agenten-Befehl/).fill(agent);
    await app.getByRole("button", { name: "Starten" }).click();
    await expect(app).toHaveURL(/#\/sessions\//, { timeout: 15_000 });

    const id = app.url().split("/sessions/")[1]!.split(/[?#]/)[0]!;
    // Der Grind: pro Turn eine Aufgabe, dann der prüfende Turn → wartend (Level 1).
    await expect
      .poll(async () => (await hub.events(id)).filter((e) => e.payload?.kind === "loop.notify" && e.payload?.status === "wartend").length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    const events = await hub.events(id);
    const progress = events.filter((e) => e.payload?.kind === "loop.progress");
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.at(-1)?.payload).toMatchObject({ done: 2, total: 2, status: "wartend" });
    // K5: kompakte Events, Turn-Ausgabe nur als Blob-Referenz.
    for (const e of events.filter((e) => String(e.payload?.loop) === "ralph-hub")) {
      expect(JSON.stringify(e).length).toBeLessThan(4 * 1024);
    }
    expect(events.some((e) => e.payload?.kind === "loop.turn" && typeof e.payload?.outputBlob === "string")).toBe(true);
    // Sichtbar im Chat: das Gate wartet auf Abnahme.
    await expect(app.getByText(/wartet auf Abnahme/).first()).toBeVisible({ timeout: 10_000 });
    // BUG-0339/0340: kein „Zug fertig“ für eine Loop-Session, eine Meldung je Aufgabe, das Ziel statt des Ordners.
    const feed = await feedFor(hub, id);
    expect(feed.filter((n) => n.kind === "session.turn_end")).toEqual([]);
    // Der Feed ist neueste zuerst.
    expect(feed.filter((n) => n.kind === "loop.task_done").map((n) => n.title)).toEqual(["EPIC-T1 · T1.2 erledigt", "EPIC-T1 · T1.1 erledigt"]);
    expect(feed.filter((n) => n.kind === "loop.notify")).toMatchObject([{ level: "warning", title: "EPIC-T1 · Loop wartet auf dich" }]);
  });

  test("Das Panel sagt jederzeit, was der Loop tut — auch vor der ersten Aufgabe; Pause ist sofort zu sehen (BUG-0347/0348/0349)", async ({ app, hub }) => {
    test.setTimeout(90_000);
    // Ein Ziel ohne Aufgabenzeilen: der Agent plant zuerst — vorher stand da nur „0 von 0 Aufgaben“.
    mkdirSync(`${hub.alpha}/epics`, { recursive: true });
    writeFileSync(`${hub.alpha}/epics/PRD-e2e.md`, "# PRD\n\nOhne Aufgabenzeilen — der Agent plant zuerst.\n");
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Loop", { exact: true }).selectOption("ralph-hub");
    await app.getByLabel("Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)").fill("PRD");
    await app.getByLabel(/Agenten-Befehl/).fill(slowAgent);
    await app.getByRole("button", { name: "Starten" }).click();
    await expect(app).toHaveURL(/#\/sessions\//, { timeout: 15_000 });
    const id = app.url().split("/sessions/")[1]!.split(/[?#]/)[0]!;
    const badge = async (text: string) => {
      await expect((await openHead(app)).locator(".loop-badge")).toHaveText(text);
      await closeHead(app);
    };
    const live = app.getByTestId("loop-live");

    // Zug 1 läuft: Nummer, Limit, laufende Uhr und der Grund, warum noch keine Aufgabe da ist.
    await expect(live).toContainText("Zug 1 von 10 läuft", { timeout: 15_000 });
    await expect(live.locator("time")).toHaveText(/^\d+:\d\d$/, { timeout: 10_000 });
    await expect(live).toContainText("Aufgaben erscheinen");
    await expect(app.getByTestId("loop-tasks")).toContainText("noch keine");

    // Pause mitten im Zug: sofort sichtbar — nicht erst, wenn der Zug endet.
    await app.getByRole("button", { name: "Pausieren" }).click();
    await badge("Loop · ralph-hub · pausiert");
    await expect(live).toContainText("Der laufende Zug endet noch");
    await app.getByRole("button", { name: "Weiter" }).click();
    await badge("Loop · ralph-hub");
    await expect(app.getByRole("button", { name: "Pausieren" })).toBeVisible();

    // Der Lauf geht weiter: nach dem Zug-Ende die Review, dann wartet er auf die Abnahme.
    releaseTurn(hub);
    await expect(live).toContainText("Review läuft", { timeout: 30_000 });
    releaseTurn(hub);
    await expect(live).toContainText("Wartet auf dich", { timeout: 30_000 });
    expect((await hub.events(id)).filter((e) => e.payload?.kind === "loop.command").map((e) => e.payload.command)).toEqual(["pause", "resume"]);
  });

  test("ohne Agenten-Befehl kein Start — Pflichtfeld blockiert laut (AC-P54-3)", async ({ app }) => {
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Loop", { exact: true }).selectOption("ralph-hub");
    await app.getByLabel("Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)").fill("EPIC-T1");
    // Mit einem Standard-Agenten des Hubs ist der Befehl freiwillig; „Eigener Befehl“ verlangt ihn (ADR-0140).
    await expect(app.getByRole("button", { name: "Starten" })).toBeEnabled();
    await app.getByLabel("Agent", { exact: true }).selectOption("");
    const start = app.getByRole("button", { name: "Starten" });
    await expect(start).toBeDisabled();
    await expect(app.locator(".loop-block")).toContainText(/fehlt/);
    await app.getByLabel(/Agenten-Befehl/).fill(agent);
    await expect(start).toBeEnabled();
  });

  test("Das Ziel kommt aus den Dokumenten des Projekts — Liste mit Suche statt getippter Kennung (ADR-0142)", async ({ app, hub }) => {
    // Was ein Projekt an Zielen trägt: ein Epic mit einer Aufgabe, ein ADR, ein Bug.
    mkdirSync(`${hub.alpha}/epics`, { recursive: true });
    mkdirSync(`${hub.alpha}/docs/adr`, { recursive: true });
    mkdirSync(`${hub.alpha}/bugs`, { recursive: true });
    writeFileSync(`${hub.alpha}/epics/EPIC-T1-e2e.md`, "# EPIC-T1 — Testepic\n\n- [ ] **T1.1** Erste Aufgabe\n");
    writeFileSync(`${hub.alpha}/docs/adr/0001-test.md`, "# ADR-0001 — Testentscheidung\n");
    writeFileSync(`${hub.alpha}/bugs/bug-0001-test.md`, "---\nstatus: open\n---\n\n# BUG-0001 — Testfehler\n");
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Loop", { exact: true }).selectOption("ralph-hub");
    const ziel = app.getByLabel("Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)");
    await app.getByText("Aus den Dokumenten des Projekts wählen").click();
    const list = app.locator(".loop-target-list");
    await expect(list).toContainText("EPIC-T1");
    await expect(list).toContainText("T1.1");
    await expect(list).toContainText("ADR-0001");
    await expect(list).toContainText("BUG-0001");
    // Die Suche grenzt ein; ein Antippeln setzt die Kennung ins Feld.
    const suche = app.getByLabel("Suchen: Epic, Aufgabe, Bug, ADR …");
    await suche.fill("ADR");
    await expect(list.locator("li")).toHaveCount(1);
    await list.getByRole("button", { name: /ADR-0001/ }).click();
    await expect(ziel).toHaveValue("ADR-0001");
    await suche.fill("T1.1");
    await list.getByRole("button", { name: /T1\.1/ }).click();
    await expect(ziel).toHaveValue("T1.1");
    // Gewählt ist gewählt: der Start nimmt die Kennung aus dem Feld, ohne dass jemand sie tippte.
    await app.getByRole("button", { name: "Starten" }).click();
    await expect(app).toHaveURL(/#\/sessions\//, { timeout: 15_000 });
    const id = app.url().split("/sessions/")[1]!.split(/[?#]/)[0]!;
    const created = (await hub.events(id)).find((e) => e.payload?.kind === "session.created");
    expect((created?.payload?.args as { loop?: { options?: Record<string, string> } })?.loop?.options?.target).toBe("T1.1");
    // BUG-0335: die Karte zeigt das gewählte Ziel als Namen — nicht „ohne Auftrag“.
    expect((await hub.api<{ title: string | null }>(`/api/sessions/${id}`)).body.title).toBe("EPIC-T1: Erste Aufgabe");
  });

  test("Agent und Modell kommen aus dem Katalog, der Befehl folgt dem Standard — kein Freitext nötig (ADR-0140, EPIC-P88 T88.8a)", async ({ app, hub }) => {
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Loop", { exact: true }).selectOption("ralph-hub");
    // Der Loop treibt den Agenten selbst: zur Wahl stehen die Harnesses des Hubs mit Standardform, in
    // Registry-Reihenfolge, der erste vorgewählt — der Weg „Eigener Befehl“ bleibt ausdrücklich wählbar.
    const agentSelect = app.getByLabel("Agent", { exact: true });
    await expect(agentSelect.locator("option")).toHaveText(["opencode", "claude", "codex", "cursor", "Eigener Befehl (unten)"]);
    await expect(agentSelect).toHaveValue("opencode");
    await expect(app.getByText(/ohne Rückfragen/)).toBeVisible();
    await agentSelect.selectOption("cursor");
    // … und das Modell ist der Katalog des Harness mit dessen Default, wie beim Start einer Session.
    const modell = app.getByLabel("Modell", { exact: true });
    await expect(modell.locator("option")).toHaveText(["Standard des Harness", "Auto (default) (Standard)", "Claude Sonnet 5", "Codex 5.3"]);
    await expect(modell).toHaveValue("auto");
    // „Standard des Harness“ bleibt die leere Wahl — die Vorberelegung setzt sich nicht sofort wieder durch.
    await modell.selectOption("");
    await expect(modell).toHaveValue("");
    await modell.selectOption("claude-sonnet-5");
    await app.getByLabel("Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)").fill("EPIC-T1");
    const start = app.getByRole("button", { name: "Starten" });
    await expect(start).toBeEnabled();
    await start.click();
    await expect(app).toHaveURL(/#\/sessions\//, { timeout: 15_000 });

    // Im Ereignis steht die Wahl; der Hub hat sie beim Start in die Standardform des Harness umgesetzt —
    // der Loop sah nur diesen Befehl, und er steht im Snapshot (K7), nicht an der früheren Stelle des Ereignisses.
    const id = app.url().split("/sessions/")[1]!.split(/[?#]/)[0]!;
    const created = (await hub.events(id)).find((e) => e.payload?.kind === "session.created");
    const options = (created?.payload?.args as { loop?: { options?: Record<string, string> } })?.loop?.options;
    expect(options).toMatchObject({ target: "EPIC-T1", agent: "cursor", model: "claude-sonnet-5" });
    expect(options?.command).toBeUndefined();
    const snapshot = JSON.parse(readFileSync(join(hub.dataDir, "loops", `${id}.json`), "utf8")) as { spec: { options: Record<string, string> } };
    expect(snapshot.spec.options.command).toBe(`${standIn("cursor-agent")} -p --output-format text --trust --force --model claude-sonnet-5 -- {prompt}`);
    // Und der Zug läuft damit: die Stand-in-CLI nimmt die Form an.
    await hub.until(async () => (await hub.events(id)).some((e) => e.payload?.kind === "loop.turn" && e.payload?.exit === 0), "Agenten-Zug mit dem Standardbefehl");
  });
});

/**
 * Startvertrag (#742, ADR-0129 Nachtrag): Dark startet nur auf Zielen, die ein Mensch festgelegt hat —
 * das Epic braucht Aufgaben und einen Abschnitt „Akzeptanzkriterien“, ein Bug „Erwartet“ und „Repro“ —,
 * und im Start-Dialog bestätigt der Mensch das ausdrücklich (Option `defined`). Die drei Formen sind
 * Vorbild `packages/loops/ralph-hub/test/support/dark-world.ts`.
 */
const darkEpic = (epic: string, task: string) => `# ${epic}\n\n**Status:** freigegeben\n\n## Aufgaben\n\n- [ ] **${task}** Eine Aufgabe\n\n## Akzeptanzkriterien\n\n- Die Aufgabe ist erledigt.\n`;
const darkBug = (number: number, title: string) => `---\nid: BUG-000${number}\nstatus: open\n---\n\n# ${title}\n\n## Erwartet\n\n- Der Bug ist behoben.\n\n## Repro\n\n1. Den Fehler ansehen.\n`;
const DARK_DEFINED = "Dark: Auftrag, Aufgaben, Abnahmekriterien und alle Freigaben sind in Epic/Ticket/PRD festgelegt und abgesegnet";

/** Ein lokales Bare-Repo als `origin` und der Anfangszustand der `gh`-Attrappe — kein Netz. */
function darkRepo(hub: TestHub) {
  const origin = join(hub.projectsDir, "..", "origin.git");
  const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git(hub.projectsDir, "init", "-q", "--bare", "-b", "main", origin);
  git(hub.alpha, "remote", "add", "origin", origin);
  const push = (path: string, content: string) => {
    mkdirSync(join(hub.alpha, path, ".."), { recursive: true });
    writeFileSync(join(hub.alpha, path), content);
    git(hub.alpha, "add", "-A");
    git(hub.alpha, "commit", "-q", "-m", path);
    git(hub.alpha, "push", "-q", "origin", "main");
  };
  const gh = () => JSON.parse(readFileSync(hub.ghState, "utf8")) as Record<string, unknown>;
  const setChecks = (conclusion: string | null) => writeFileSync(hub.ghState, JSON.stringify({ ...(existsSync(hub.ghState) ? gh() : { origin, prs: [], merge: "merge", viewFailures: 0 }), checks: [{ __typename: "CheckRun", name: "verify", status: conclusion ? "COMPLETED" : "IN_PROGRESS", conclusion }] }));
  const ghCalls = (prefix: string) => (existsSync(`${hub.ghState}.calls`) ? readFileSync(`${hub.ghState}.calls`, "utf8").trim().split("\n") : []).map((l) => (JSON.parse(l) as string[]).join(" ")).filter((c) => c.startsWith(prefix));
  setChecks("SUCCESS");
  return { git: (...args: string[]) => git(origin, ...args), push, setChecks, ghCalls };
}

interface DarkStatus {
  runs: Array<{ sessionId: string; target: string; outcome?: { result: string; reason?: string } }>;
}

test.describe("Dark Factory (EPIC-P91, ADR-0129)", () => {
  test.skip(process.platform === "win32", "dark läuft nur auf POSIX-Hosts");
  test.use({ hubOptions: { ralphDark: true } });

  test("Mensch startet dark mit Bestätigung → alle Gates grün, genau ein Merge durch den Connector (AC-P91-2)", async ({ app, hub }) => {
    test.setTimeout(90_000);
    const repo = darkRepo(hub);
    repo.push("epics/EPIC-T2-dark.md", darkEpic("EPIC-T2", "T2.1"));
    const base = repo.git("rev-parse", "main");
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Loop", { exact: true }).selectOption("ralph-hub");
    await expect(app.getByLabel("Betriebsart")).toHaveValue("goal-gate");
    await app.getByLabel("Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)").fill("EPIC-T2");
    await app.getByLabel(/Agenten-Befehl/).fill(agent);
    await app.getByLabel("Betriebsart").selectOption("dark");
    const start = app.getByRole("button", { name: "Starten" });
    await expect(start).toBeDisabled();
    await app.getByLabel(DARK_DEFINED).check();
    await app.getByLabel("Außenwirkung bestätigen").check();
    await start.click();
    await expect(app).toHaveURL(/#\/sessions\//, { timeout: 15_000 });
    const id = app.url().split("/sessions/")[1]!.split(/[?#]/)[0]!;

    await expect.poll(async () => (await hub.events(id)).find((e) => e.payload?.kind === "loop.notify" && e.payload?.mode === "dark")?.payload, { timeout: 45_000 }).toMatchObject({ status: "merged" });
    expect(repo.git("rev-parse", "main")).not.toBe(base);
    // EPIC-P105 T105.2: gemergt wird der Slice der Aufgabe — Zweig `ralph/<Ziel>/<Aufgabe>` —, nicht mehr der Laufzweig.
    expect(repo.git("rev-parse", "main")).toBe(repo.git("rev-parse", "ralph/EPIC-T2/T2.1"));
    expect(repo.ghCalls("pr merge")).toEqual([expect.stringContaining("pr merge 1 --auto --merge --match-head-commit")]);
    const events = await hub.events(id);
    expect(events.filter((e) => e.payload?.kind === "loop.progress" && (e.payload.gate as { state?: string } | undefined)?.state === "green").map((e) => (e.payload.gate as { name: string }).name)).toEqual(["verify", "review", "ci", "merge"]);
    for (const e of events) expect(JSON.stringify(e.payload).length).toBeLessThanOrEqual(4 * 1024);
    await expect(app.getByText("Loop · ralph-hub · dark").first()).toBeVisible({ timeout: 10_000 });
    expect((await hub.api<DarkStatus>("/api/dark-factory")).body.runs).toMatchObject([{ sessionId: id, target: "EPIC-T2", outcome: { result: "merged" } }]);
    // T91.12/AC-P91-8: das Projekt kennt Entire nicht — der Trail wird laut übersprungen, der Lauf merged trotzdem.
    expect(events.filter((e) => e.payload?.kind === "loop.trail").map((e) => e.payload.linked)).toEqual([false, false]);
    // BUG-0340: ein gemergter Lauf ist ein Ergebnis, keine Eskalation; BUG-0339: kein „Zug fertig“ dazu.
    const feed = await feedFor(hub, id);
    expect(feed.filter((n) => n.kind === "session.turn_end")).toEqual([]);
    expect(feed.filter((n) => n.kind === "loop.notify")).toMatchObject([{ level: "success", title: "EPIC-T2 · Loop fertig" }]);
  });

  test("rotes CI → der Lauf repariert, hält an, und „Weiter“ führt ihn zum Merge (AC-P91-11/12)", async ({ app, hub }) => {
    test.setTimeout(120_000);
    const repo = darkRepo(hub);
    repo.push("epics/EPIC-T3-weiter.md", darkEpic("EPIC-T3", "T3.1"));
    repo.setChecks("FAILURE");
    await app.getByRole("button", { name: "Neue Session" }).click();
    await app.getByLabel("Loop", { exact: true }).selectOption("ralph-hub");
    await app.getByLabel("Ziel (Epic, Aufgabe, Bug, ADR oder neuer Kurzname)").fill("EPIC-T3");
    await app.getByLabel(/Agenten-Befehl/).fill(agent);
    await app.getByLabel("Betriebsart").selectOption("dark");
    await app.getByLabel(DARK_DEFINED).check();
    await app.getByLabel("Außenwirkung bestätigen").check();
    await app.getByRole("button", { name: "Starten" }).click();
    await expect(app).toHaveURL(/#\/sessions\//, { timeout: 15_000 });
    const id = app.url().split("/sessions/")[1]!.split(/[?#]/)[0]!;
    const ends = async () => (await hub.events(id)).filter((e) => e.payload?.kind === "loop.notify" && e.payload?.mode === "dark").map((e) => e.payload.status);

    await expect.poll(ends, { timeout: 60_000 }).toEqual(["blocked"]);
    // BUG-0338: derselbe begründete Block wird höchstens einmal nachgearbeitet — das Fake-CI
    // bleibt rot, also hält der Lauf nach REPAIR-1 statt das Budget bis 3 zu verbrennen.
    expect((await hub.events(id)).filter((e) => e.payload?.kind === "loop.repair").map((e) => e.payload.attempt)).toEqual([1]);
    await expect(app.getByText(/„Weiter“ nimmt den Lauf wieder auf/).first()).toBeVisible({ timeout: 10_000 });
    // Auch ein Hub-Neustart verliert den angehaltenen Lauf nicht.
    await hub.restart();
    await app.reload();
    repo.setChecks("SUCCESS");
    await app.getByRole("button", { name: "Weiter", exact: true }).click();
    await expect.poll(ends, { timeout: 60_000 }).toEqual(["blocked", "merged"]);
    expect(repo.ghCalls("pr create")).toHaveLength(1);
    // Die Nacharbeit schiebt denselben Slice nach (T105.2) — ein PR, und sein Stand ist der gemergte.
    expect(repo.git("rev-parse", "main")).toBe(repo.git("rev-parse", "ralph/EPIC-T3/T3.1"));
    expect((await hub.api<DarkStatus>("/api/dark-factory")).body.runs.map((r) => r.outcome?.result)).toEqual(["merged"]);
    // BUG-0339/0340: vorher 11 Meldungen (7 × „Zug fertig“, Eskalation statt Ergebnis, Halt doppelt) —
    // jetzt genau der Halt (mit Gate) und das Ergebnis.
    const feed = await feedFor(hub, id);
    expect(feed.filter((n) => n.kind === "session.turn_end")).toEqual([]);
    expect(feed.filter((n) => n.kind === "loop.hold").map((n) => n.title)).toEqual(["EPIC-T3 · Loop wartet auf dich"]);
    expect(feed.filter((n) => n.kind === "loop.notify")).toMatchObject([{ level: "success", title: "EPIC-T3 · Loop fertig" }]);
  });

  test("„Bug angelegt“ startet per Automation; Hub-Neustart in der CI-Wartezeit ergibt keinen zweiten PR (AC-P91-3, K7)", async ({ hub }) => {
    test.setTimeout(120_000);
    const repo = darkRepo(hub);
    repo.push("bugs/bug-0001-alt.md", darkBug(1, "alt"));
    repo.setChecks(null);
    const { hostId } = (await hub.api<{ hostId: string }>("/api/fleet/hello")).body;
    // Startvertrag: eine Automation bestätigt das festgelegte Ziel über `defined`.
    const definition = {
      id: "dark-bugs", label: "Bugs", generation: 1, enabled: false, hostId, createdAtUtc: new Date().toISOString(),
      schedule: { kind: "event", event: "bug_created" },
      target: { kind: "loop", loop: "ralph-hub", mode: "dark", project: hub.alpha, command: agent, defined: true },
    };
    expect((await hub.api("/api/automations", { body: { definition } })).status).toBe(201);
    expect((await hub.api("/api/automations/dark-bugs/enable", { body: { enabled: true, generation: 1 } })).status).toBe(200);
    // Erst die Ausgangslage abwarten — der Altbestand löst nichts aus.
    const memo = join(hub.dataDir, "dark", "triggers.json");
    await hub.until(async () => existsSync(memo) && readFileSync(memo, "utf8").includes("BUG-0001"), "Ausgangslage gemerkt", 25_000);
    expect(await hub.sessions()).toEqual([]);
    repo.push("bugs/bug-0002-neu.md", darkBug(2, "neu"));

    await hub.until(async () => repo.ghCalls("pr view").length > 0, "Lauf wartet auf CI", 45_000);
    await hub.restart();
    repo.setChecks("SUCCESS");
    await expect.poll(async () => (await hub.api<DarkStatus>("/api/dark-factory")).body.runs.map((r) => `${r.target} ${r.outcome?.result ?? "offen"} ${r.outcome?.reason ?? ""}`.trim()), { timeout: 45_000 }).toEqual(["BUG-0002 merged"]);
    expect(repo.ghCalls("pr create")).toHaveLength(1);
    expect(repo.ghCalls("pr merge")).toHaveLength(1);
    await expect.poll(async () => (await hub.api<{ history: Array<{ state: string; outcome?: string }> }>("/api/automations/dark-bugs/history")).body.history.map((h) => `${h.state} ${h.outcome}`), { timeout: 15_000 }).toEqual(["settled succeeded"]);
  });
});
