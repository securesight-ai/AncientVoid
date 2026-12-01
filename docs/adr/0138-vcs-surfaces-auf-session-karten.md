# ADR-0138 — VCS-Surfaces auf Session-Karten (Registry)

**Status:** akzeptiert (Nutzerauftrag 01.12.2026) ·
**Betrifft:** Nachtrag zu [ADR-0056](0056-forge-modul-gitlab-im-session-kontext.md),
[ADR-0071](0071-git-commit-graph.md), [ADR-0132](0132-entire-neben-git.md);
`packages/contracts/src/vcs/`, `packages/core/src/modules/vcs/`,
`apps/hub/src/modules/vcs/`, `apps/pwa/src/features/{overview,vcs,settings}/`

## Kontext

Auf der Übersicht sollen je Session nur die **verfügbaren**
Versionsflächen als Kürzel-Knöpfe (`git` / `gl` / `gh` / `et`) erscheinen.
Jedes Projekt ist ein Git-Repo; Provider sollen parallel und erweiterbar
angebunden werden, ohne die Karten-Optik sonst umzubauen. Farben je Provider
sind Gerätevorliebe (Appearance).

## Entscheidung

1. **Contract `VcsSurface`.** Jeder Provider liefert `id`, `abbrev`,
   `open` (`session-tab` oder `external`) und optional `externalUrl`.
2. **Erkennung im Hub** aus dem Session-Workdir (`origin` + Forge-Link),
   Route `GET /api/vcs-surfaces?session=…` (Zielwahl wie Git-Graph).
3. **Hybrid-Open in der PWA.** Session-Tab wenn vorhanden, sonst externe
   URL. GitHub hat noch kein Session-Panel → nur extern.
4. **Registry in der PWA** mappt `id` → Label/i18n/CSS-Variable; neue
   Provider brauchen Detector + Registry-Zeile, keinen Card-Fork.
5. **Appearance `vcsColors`.** Dezente Defaults, überschreibbar in
   Darstellung; CSS-Variablen `--vcs-<id>`.

## Konsequenzen

- ADR-0056 bleibt: kein zweites volles GitHub-ForgePanel nur für den Knopf.
- Kartenlayout bleibt; nur die Action-Leiste bekommt links eine VCS-Rail.
