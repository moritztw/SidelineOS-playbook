# SidelineOS Playbook Plugin

Interaktives American-Football-Playbook- und Taktik-Editor-Plugin für [SidelineOS-Core](https://github.com/moritztw/SidelineOS-core) auf Basis des offiziellen [SidelineOS-Plugin-Templates](https://github.com/moritztw/SidelineOS-templateplugin) (`@sidelineos/plugin-sdk` v1.0).

## Funktionsumfang

- **Multi-Format-Formationsbibliothek:** Eingebaute Standard-Formationen für **11-Man Tackle**, **9-Man Tackle** und **5v5 Flag** (Offense & Defense) sowie Speichern eigener Team-Formationen.
- **Interaktiver Vektor-Feld-Editor (SVG):**
  - Spieler direkt per Drag & Drop positionieren (0,5-Yard-Raster, Maus & Touch).
  - 1-Klick-Passrouten (`Go`, `Slant`, `Hitch`, `Out`, `In`, `Curl`, `Comeback`, `Post`, `Corner`, `Drag`, `Flat`, `Wheel`) sowie `Block`, `Reach`, `Pull`, `Jet Motion`, `Blitz` und Zone-Coverages.
  - Freies Zeichnen eigener Routen per Wegpunkte.
  - Ball-Hash-Umschaltung (`Links` / `Mitte` / `Rechts`) mit automatischer Core-/Sideline-Skalierung (`onHash`).
  - Links/Rechts-Spiegelung von Diagramm, Play-Name, Hash und Assignment-Texten (direkt oder als Kopie).
  - Optionale abgeblendete Gegner-Formation und automatischer Perspektivwechsel bei Defense-Plays.
- **Spieler-Assignments & Notizen:** Strukturierte Positionstabelle inkl. Coaching-Reads und Tags.
- **Multi-Tenant, Rollen & Units:** Team- und Saison-Isolation im eigenen PostgreSQL/PGlite-Schema (`plugin_playbook`); `TEAM_ADMIN` und `COACH` bearbeiten, `PLAYER` liest schreibgeschützt (gefiltert nach `userUnits`).
- **Austausch & Druck:** Validierter JSON-Import/-Export (`sidelineos-football-playbook` v1), SDK-Scope-Hooks (`listExportableItems`, `exportScope`, `importScope`) sowie dedizierte Druck-/PDF-Ausgabe (`@media print`).

## Referenz & Danksagung (Drittanbieter-Code)

Die Football-Fachlogik dieses Plugins (Formations-Definitionen für 11-Man, 9-Man und 5v5 Flag, Hash-Skalierung `onHash()`, Positionsbenennung `playerNames()`, Standard-Passrouten `ROUTES`/`routePoints()`, Seiten-Spiegelung `swapSides()`/`mirroredName()` sowie Tag-Normalisierung `parseTags()`) basiert auf dem Open-Source-Projekt **[obsidian-football-playbook](https://github.com/AdrianMelendez/obsidian-football-playbook)** von **Adrián Meléndez** (veröffentlicht unter der **MIT-Lizenz**).

- Original-Repository: https://github.com/AdrianMelendez/obsidian-football-playbook
- Lizenzhinweis & vollständiger MIT-Lizenztext: siehe [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)

Da SidelineOS eine selbstgehostete Multi-Tenant-Web-Plattform ohne Obsidian-Vault oder `ExcalidrawAutomate` ist, wurden UI, SVG-Zeichen-Engine, Rollenmodell und PostgreSQL-Persistenz vollständig neu auf das SidelineOS-Plugin-SDK aufgebaut.

## Entwicklung & Build

```bash
# Abhängigkeiten installieren
npm install --legacy-peer-deps

# Lokale Vorschau (SidelineOS-Preview-Harness auf Port 3000)
npm run dev

# Typprüfung & automatisierte Tests (Domain, Backend-API & Bundle-Validierung)
npm run lint
npm test

# Produktive Plugin-Bundles (dist/client.js, dist/server.js, dist/client.css)
npm run build:plugin

# Release-Archiv für SidelineOS-Core erzeugen (build-release/sideline-plugin-v1.tar.gz)
npm run pack:plugin
```

## Installation in SidelineOS-Core

1. **Per GitHub Release:** Tag `v0.1.0` pushen → GitHub Actions erstellt automatisch `sideline-plugin-v1.tar.gz`, `.sha256` und `plugin.manifest.json`. Im SidelineOS-Sysadmin-Store installieren.
2. **Per Dev Git Clone & Build:** In SidelineOS-Core `DEV_ALLOW_GIT_INSTALL="true"` setzen und dieses Repository im Sysadmin-Plugin-Store angeben.

## Lizenz

Dieses Plugin steht unter der **GNU Affero General Public License v3.0 oder neuer (`AGPL-3.0-or-later`)** – siehe [`LICENSE`](./LICENSE). Übernommene MIT-Module sind in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) ausgewiesen.
