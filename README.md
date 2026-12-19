<p align="center">
  <img src="./docs/assets/playbook-logo.svg" alt="SidelineOS Playbook Logo" width="88" height="88" />
</p>

# SidelineOS Playbook Generator Plugin (v3.0)

Multi-Sport-Playbook-, Drillbook- und Taktik-Editor-Plugin für [SidelineOS-Core](https://github.com/moritztw/SidelineOS-core) (`v0.3.0+`) auf Basis von `@sidelineos/plugin-sdk` **v3.0** (Unified Space Model).

## Dokumentation (Docs-as-Code)

- **[01 – Überblick & Architektur](./docs/01-ueberblick.md):** Multi-Sport-Bücher, Unified Space Model, Rollen & Schreibschutz (`403`/`409`/`423`).
- **[02 – Bedienung & Editor-Workflow](./docs/02-bedienung.md):** 2-Tab-Sidebar (`Grafik` | `Text`), Gelenk-Abzweigungen, Drillbook-Equipment, Fußball-Taktik, Textmodule & Vollbild-Präsentation.
- **[03 – Integrationen, Export & Entity-Embed-System](./docs/03-integration-und-export.md):** Einheitliches `Import / Export`-Menü, Säule-1 `manifest.entities[]` & `EntityEmbed` (`chip`/`card`/`embed`/`stage`), dynamische Presets, `exportEntityData`, `⌘K`-Suche, `ctx.grants`, `ctx.metrics`, GitHub-Sync & `sidelineos-pdfme`.
- **[04 – Entwicklung, Datenbankschema & Release](./docs/04-entwicklung.md):** Projektstruktur, Befehle, Core-Externals, CSS-Zero-Leak-Audit & Workflows.
- **[AI-Handshake Base-Plays](./docs/AI_HANDSHAKE_BASEPLAYS.md):** Spezifikation & Generator für [`sidelineos-playbook-baseplays`](https://github.com/moritztw/sidelineos-playbook-baseplays).

## Funktionsumfang im Überblick

- **Multi-Sport-Bücher & 6 Spielfelder:** `Playbook` (11-Man Tackle, 9-Man Tackle, 5v5 Flag), `Drillbook` (`drill-grid` + 6 Equipment-Typen) und `Taktikbuch` (`soccer-half`, `soccer-full` + 1-Klick-Formationen & Fußball-Aktionen) mit 1-Klick-Werkzeug-Pack-Umschalter.
- **Interaktiver SVG-Editor:** Strenge 2-Tab-Sidebar (`Grafik` | `Text`), allgemeine Zeichenwerkzeuge (Pfeil, Linie, T-Linie, Text, Nr., Rechteck, Dreieck, Ellipse) mit Ecken-Handles, verschiebbaren Gelenken, Doppelklick-Gelenkeinfügung, verankerten Abzweigungen ab Gelenk inkl. Standard-Routen sowie `Entf`-Hotkey.
- **Modulare Textbausteine & DB-First (`sidelineos-play/v2`):** Kombinierbare Blöcke (`football_meta`, `assignments`, `richtext`, `table`, `checklist`, `meta`), atomare 1-Request-Speicherung in PostgreSQL (`plugin_playbook`) und kanonisches `.play.md` (v1 & v2 kompatibel).
- **Einheitliches `Import / Export`-Menü:** Identischer Aufbau in allen Ansichten für Browser-Druck, SVG/ZIP, 2× PNG/ZIP, `.playbook.json`, `.play.md`, `sidelineos-pdfme` v0.4.0, Klonen zwischen Workspaces, Profil-Freigabe sowie GitHub-Sync (Push/Pull & Base-Plays).
- **SDK-v3.0-Ökosystem & Präsentation:** Einheitliches Entity-, Preset- & Embed-System (`manifest.entities[]`, `EntityEmbed` in `chip`/`card`/`embed`/`stage`, Presets `latest-play` & `last-viewed-play`, `exportEntityData`), globale `⌘K`-Suche (`searchEntities`), `ctx.grants`-Sync, non-blocking `ctx.metrics` und ablenkungsfreier Vollbild-Präsentationsmodus.

## Entwicklung & Build

```bash
# Abhängigkeiten installieren
npm install --legacy-peer-deps

# Lokale Vorschau (SDK-v3.0-Preview-Harness auf Port 3000)
npm run dev

# Typprüfung & automatisierte Tests (Domain, Backend-API, SDK-v3.0-Compliance & Docs)
npm run lint
npm test

# Produktive Plugin-Bundles (dist/client.js, dist/server.js, dist/client.css)
npm run build:plugin

# Release-Archiv für SidelineOS-Core erzeugen (build-release/playbook.tar.gz)
npm run pack:plugin

# Push-fertiges Base-Plays-Repository (45 Formationen + Base-Plays + catalog.json) erzeugen
npm run export:baseplays
```

## Installation in SidelineOS-Core v0.3.0+

1. **Per GitHub Release:** Tag `v3.0.0` pushen → GitHub Actions erstellt automatisch `playbook.tar.gz`, `playbook.tar.gz.sha256` und `plugin.json`. Im SidelineOS-Plugin-Store installieren.
2. **Per Dev Git Clone & Build:** In SidelineOS-Core `DEV_ALLOW_GIT_INSTALL="true"` setzen und dieses Repository im System-Plugin-Store angeben.

## Referenz & Danksagung (Drittanbieter-Code)

Die Football-Fachlogik dieses Plugins (Formations-Definitionen für 11-Man, 9-Man und 5v5 Flag, Hash-Skalierung `onHash()`, Positionsbenennung `playerNames()`, Standard-Passrouten `ROUTES`/`routePoints()`, Seiten-Spiegelung `swapSides()`/`mirroredName()` sowie Tag-Normalisierung `parseTags()`) basiert auf dem Open-Source-Projekt **[obsidian-football-playbook](https://github.com/AdrianMelendez/obsidian-football-playbook)** von **Adrián Meléndez** (veröffentlicht unter der **MIT-Lizenz**).

- Original-Repository: https://github.com/AdrianMelendez/obsidian-football-playbook
- Lizenzhinweis & vollständiger MIT-Lizenztext: siehe [`THIRD_PARTY_NOTICES.md`](https://github.com/moritztw/SidelineOS-playbook/blob/main/THIRD_PARTY_NOTICES.md)

## Lizenz

Dieses Plugin steht unter der **GNU Affero General Public License v3.0 oder neuer (`AGPL-3.0-or-later`)** – siehe [`LICENSE`](https://github.com/moritztw/SidelineOS-playbook/blob/main/LICENSE). Übernommene MIT-Module sind in [`THIRD_PARTY_NOTICES.md`](https://github.com/moritztw/SidelineOS-playbook/blob/main/THIRD_PARTY_NOTICES.md) ausgewiesen.
