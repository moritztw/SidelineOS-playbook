# SidelineOS Playbook Generator Plugin

Interaktives American-Football-Playbook- und Taktik-Editor-Plugin für [SidelineOS-Core](https://github.com/moritztw/SidelineOS-core) (`v0.2.0+`) auf Basis des offiziellen [SidelineOS-Plugin-Templates](https://github.com/moritztw/SidelineOS-templateplugin) (`@sidelineos/plugin-sdk` **v2.0**).

## Funktionsumfang

- **Multi-Format-Formationsbibliothek:** Schlanke eingebaute Basis-Formationen (1 pro Format & Unit für **11-Man Tackle**, **9-Man Tackle** und **5v5 Flag**) für sofortigen Offline-Start sowie unbegrenzte eigene Team-Formationen und 1-Klick-Nachladen aller 45 Standard-Formationen & Base-Plays aus [`sidelineos-playbook-baseplays`](https://github.com/moritztw/sidelineos-playbook-baseplays).
- **Interaktiver Vektor-Feld-Editor (SVG) mit responsiver Sidebar:**
  - Kompaktes 2-Spalten-Layout mit fester Werkzeug-Sidebar (Werkzeuge, Assignments, Details) für schnelles Arbeiten ohne unnötiges Scrollen.
  - Kontextgetrennte Offense- und Defense-Werkzeugleisten mit eindeutigen Zeichenmodi (`Route`, `Block`, `Motion` vs. `Laufweg / Blitz`, `Zone`, `Man-to-Man`).
  - Spieler **und Gegner-Dummies** direkt per Drag & Drop positionieren (0,5-Yard-Raster, Maus & Touch), einzelne Dummies hinzufügen/entfernen, Positionen/Blickwinkel (Shade/Ausrichtung) anpassen sowie vertikales Feld-Panning & Spiegelung an der LOS.
  - 1-Klick-Passrouten (`Go`, `Slant`, `Hitch`, `Out`, `In`, `Curl`, `Comeback`, `Post`, `Corner`, `Drag`, `Flat`, `Wheel`) mit **einstellbarer Routen-Tiefe / Steps** (`1–25 yd`), **verkettbare Pre-Snap Motion** (`Jet Motion`, `Orbit Motion` oder frei gezeichnet) + anschließender Post-Snap Route/Block, O-Line-Blocks (`Drive Block`, `Reach`, `Pull` mit Links-/Rechts-Richtungssteuerung) sowie **Defense-Zonen** (direkt verschieb- & per Anfasser in Breite/Tiefe skalierbar), **Man-to-Man Coverage** (dynamisch an gegnerische Spieler verknüpfbar mit `LOCK`/`BRACKET`/`SPY`/`PRESS`/`MAN`-Tags) und Blitz.
  - **Feld-Layouts:** Umschaltbar zwischen **Offenem Feld**, **Redzone** und **Goalline** (1–25 yd) inkl. 10-Yard-Endzone, Goal Line, End Line, Pylonen und authentischer Yard-Nummerierung.
  - **Play-Type-Kategorisierung, Filter & Gruppierung:** Plays lassen sich pro Unit nach Typ kategorisieren (`Run`, `Pass`, `Play Action`, `RPO`, `Screen`, `Blitz`, `Coverage`, Special Teams oder eigener Typ), filtern und wahlweise als flache Liste, nach **Formation** oder nach **Play-Type** gruppiert anzeigen.
  - Individuell einstellbare Linienstärke inkl. Reset auf Standard.
  - Ball-Hash-Umschaltung (`Links` / `Mitte` / `Rechts`) mit automatischer Core-/Sideline-Skalierung (`onHash`).
  - Links/Rechts-Spiegelung von Diagramm, Pre-Snap Motion, Ausrichtung, Man-Coverage-Verknüpfung, Play-Name, Hash und Assignment-Texten (direkt oder als Kopie).
- **Hybrid-Speicherung (`.play.md` im Team-Storage + SQL-Index):**
  - Jedes Play wird im kanonischen, menschen- und maschinenlesbaren `.play.md`-Format (YAML-Frontmatter + Markdown-Notizen/Assignments + `play-diagram`-JSON-Block) per Presigned URL im internen SidelineOS-Storage (`storage:team-rw`) unter Git-kompatiblen Pfaden abgelegt (`<saison>/<playbook>/plays/<play>.play.md`) – inklusive `storage_key`- und `content_sha256`-Tracking für künftige GitHub-Sync-Funktionen.
  - Graceful Degradation: Auch ohne konfigurierten Storage-Provider bleibt das Plugin über den SQL-Cache (`db:plugin-schema`) voll funktionsfähig.
  - **Vereintes Drucken & Exportieren (erweiterbar durch Plugins):**
    - Einheitlicher Dialog im Playbook-Manager und Play-Editor für **Browser-Druck**, **SVG** (Einzel-SVG bzw. `.zip`), **PNG** (2× Retina, Einzel-PNG bzw. `.zip`), **JSON** (`.playbook.json` / `.play.json`), **`.play.md`** sowie Umschalter zwischen **Feld-Ansicht (Farbig)** und **Druck-Ansicht (S&W)**.
    - **Native [`sidelineos-pdfme`](https://github.com/moritztw/sidelineos-pdfme) v0.4.0 Integration:** Erkennt freigegebene Vorlagen (`targetModules: ["playbook"]`) ebenenübergreifend (`user`/`club`/`team`) und unterstützt sowohl **Direkt-PDF (Option A)** als auch **Vorausgefüllte Nachbearbeitung per Handoff (Option C)** inkl. 1:1-Feldern (`playName`, `playbookName`, `teamName`, `season`, `formationName`, `formationTag`, `playType`, `ballHash`, `losYardLine`, `tags`, `coachingPoints`, `diagramImage`, `assignments`).
    - **Offenes `PlaybookExportProvider`-Interface:** Zusätzliche Plugins (z. B. Social-Media-Teilen) können sich per `registerPlaybookExportProvider()` oder `window.__SIDELINEOS_PLAYBOOK_EXPORTERS__` direkt im Export-Dialog einhängen.
  - **GitHub-Sync & Public Base-Plays (`#16`):**
    - **Öffentliche Repos & Base-Plays importieren:** Durchsuchen und selektives Importieren einzelner `.formation.json`- und `.play.md`-Dateien aus [`moritztw/sidelineos-playbook-baseplays`](https://github.com/moritztw/sidelineos-playbook-baseplays) (per `catalog.json`) oder jedem beliebigen öffentlichen GitHub-Repository (Fallback über GitHub Tree API) direkt über **„GitHub / Base-Plays“** im Playbook-Manager bzw. **„Aus Repo laden“** in der Formationsbibliothek.
    - **Bidirektionaler GitHub-Sync (Push & Pull):** Workspace-Konfiguration (Repository, Branch, optionaler Unterordner, AES-256-GCM-verschlüsseltes Fine-Grained PAT über `PLAYBOOK_GITHUB_SECRET`), **3-Wege-Diff & Konflikterkennung** (Lokal behalten, GitHub übernehmen oder Als Kopie anlegen) sowie **atomarer 1-Commit-Push** über die GitHub Git Data API.
    - **AI-Handshake & Generator für `sidelineos-playbook-baseplays`:** Verbindliche Spezifikation in [`docs/AI_HANDSHAKE_BASEPLAYS.md`](./docs/AI_HANDSHAKE_BASEPLAYS.md) sowie Export-Skript (`npm run export:baseplays`), das ein push-fertiges Repository inkl. aller 45 Formationen, 6 Base-Plays, `catalog.json` und Validierungs-Workflow erzeugt.
- **SDK v2.0 Rollen, Gruppen & Archivierung:**
  - `TEAM_ADMIN` (inkl. `CLUB_ADMIN`-Kaskade) und `STAFF` bearbeiten; `MEMBER` liest schreibgeschützt (optional gefiltert über `ctx.userGroups`).
  - Archivierte Teams (`ctx.isReadOnly`) erzwingen Schreibschutz im UI und Backend (`HTTP 409 TEAM_ARCHIVED_READ_ONLY`).
  - Eigenverwaltete Saisons im isolierten Plugin-Schema (`plugin_playbook`).

## Referenz & Danksagung (Drittanbieter-Code)

Die Football-Fachlogik dieses Plugins (Formations-Definitionen für 11-Man, 9-Man und 5v5 Flag, Hash-Skalierung `onHash()`, Positionsbenennung `playerNames()`, Standard-Passrouten `ROUTES`/`routePoints()`, Seiten-Spiegelung `swapSides()`/`mirroredName()` sowie Tag-Normalisierung `parseTags()`) basiert auf dem Open-Source-Projekt **[obsidian-football-playbook](https://github.com/AdrianMelendez/obsidian-football-playbook)** von **Adrián Meléndez** (veröffentlicht unter der **MIT-Lizenz**).

- Original-Repository: https://github.com/AdrianMelendez/obsidian-football-playbook
- Lizenzhinweis & vollständiger MIT-Lizenztext: siehe [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)

Da SidelineOS eine selbstgehostete Multi-Tenant-Web-Plattform ohne Obsidian-Vault oder `ExcalidrawAutomate` ist, wurden UI, SVG-Zeichen-Engine, Rollenmodell, Hybrid-Storage und PostgreSQL-Persistenz vollständig neu auf das SidelineOS-Plugin-SDK v2.0 aufgebaut.

## Entwicklung & Build

```bash
# Abhängigkeiten installieren
npm install --legacy-peer-deps

# Lokale Vorschau (SidelineOS-SDK-v2.0-Preview-Harness auf Port 3000)
npm run dev

# Typprüfung & automatisierte Tests (Domain, Backend-API & SDK-v2.0-Compliance)
npm run lint
npm test

# Produktive Plugin-Bundles (dist/client.js, dist/server.js, dist/client.css)
npm run build:plugin

# Release-Archiv für SidelineOS-Core erzeugen (build-release/playbook.tar.gz)
npm run pack:plugin

# Push-fertiges Base-Plays-Repository (45 Formationen + Base-Plays + catalog.json) erzeugen
npm run export:baseplays
```

## Installation in SidelineOS-Core v0.2.0+

1. **Per GitHub Release:** Tag `v2.0.0` pushen → GitHub Actions erstellt automatisch `playbook.tar.gz`, `playbook.tar.gz.sha256` und `plugin.json`. Im SidelineOS-Plugin-Store installieren.
2. **Per Dev Git Clone & Build:** In SidelineOS-Core `DEV_ALLOW_GIT_INSTALL="true"` setzen und dieses Repository im System-Plugin-Store angeben.

## Lizenz

Dieses Plugin steht unter der **GNU Affero General Public License v3.0 oder neuer (`AGPL-3.0-or-later`)** – siehe [`LICENSE`](./LICENSE). Übernommene MIT-Module sind in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) ausgewiesen.
