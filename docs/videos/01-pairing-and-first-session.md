# 01 — Pair your phone, start your first session

**Ziel:** From zero to a monitored coding agent in under three minutes.
**Dauer:** ≤ 180 s · **Sprache:** EN · **Seed-Szenen:** Fresh demo hub, pairing dialog with avt_ token, new-session form, first turn streaming
**Playlist:** AncientVoid Features · **Endcard:** github.com/securesight-ai/AncientVoid · Guide: docs/guide/README.md
**Status:** Skript fertig — Aufnahme/Publish sind Nutzeraufgaben (docs/demo-media.md, Video-Export-Checkliste).

## Shot-Liste

| # | Szene (Seed-Zustand) | Dauer | Overlay/Text |
|---|---|---|---|
| 1 | Demo-Hub Öffner (overview-01-Szene) | 6 s | „AncientVoid — agents in your pocket“ |
| 2 | Fokus-Flow der Feature-Story | ~100 s | Schrittnamen als Overlay |
| 3 | Ergebnis/Zustand nach der Aktion | ~20 s | einer Satz Ergebnis |
| 4 | Endcard | 6 s | Repo-URL + Guide-Link |

## Sprechtext (EN, ca. 185 Wörter)

> You are looking at AncientVoid, a local-first hub for coding agents. In the next three minutes you will pair your phone and start your first monitored session. Run setup dot sh on your machine. It installs the hub, binds it to your tailnet, and prints a device token. Open the hub address on your phone, paste the token once, and the devices are paired. Back on the desktop, press the plus button. Pick the project, pick the adapter, type what you want done, and press Starten. The session appears instantly on both screens. On the phone you now see the live turn: the agent's steps stream in, folded into one turn card, with a status line that only claims what was measured. If the hub restarts, the session survives; state is rebuilt from the event log. One honest limitation: AncientVoid speaks to agents through adapters, so a brand-new CLI needs an adapter first. Everything you saw runs on your hardware; nothing leaves your tailnet. The repo link and the full guide with screenshots are on the endcard. Give it a star if this looks useful.

## Aufnahme-Hinweise

- Nur Demo-Seed-Daten (`npm run demo:seed`); nie den Alltagshub filmen.
- Vollbild, Do-not-disturb, eigenes Browser-Profil ohne echte Accounts.
- Untertitel: Englisch (stummes Autoplay); Thumbnail aus Guide-Screenshot.
