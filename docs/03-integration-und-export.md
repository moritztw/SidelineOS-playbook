---
title: Integrationen, Export & Entity-Embed-System
plugin: playbook
sdkVersion: "3.0"
order: 3
---

# Integrationen, Export & Entity-Embed-System

## 1. Einheitliches `Import / Export`-Menü

Über alle Ansichten hinweg (**Playbooks**, **Play-Editor**, **Formationen**) steht dasselbe strukturierte Menü **Import / Export** bereit. Nicht anwendbare Aktionen (z. B. Einzel-Play-Export außerhalb des Editors oder Import im Lesemodus) bleiben sichtbar, sind jedoch deaktiviert und mit kurzem Hinweis versehen:

- **Export & Drucken:** Aktuelles Play/Board oder ganzes Buch drucken/exportieren (Browser-Druck, SVG/ZIP, 2× PNG/ZIP, `.playbook.json`, `.play.md`, `sidelineos-pdfme` v0.4.0, registrierte Export-Plugins).
- **Import:** Buch-Import (`.json`) und Einzel-Play-Import (`.play.md` v1 & v2).
- **Freigabe & Übertragen:** Buch in einen anderen Workspace klonen sowie Sichtbarkeit & Profil-Freigabe verwalten (`user`-Scope).
- **GitHub:** Base-Plays & Formationen aus öffentlichen Repos laden oder bidirektionalen 3-Wege-Sync (Push/Pull) nutzen.

## 2. Einheitliches Entity-, Preset- & Embed-System (SDK v3.0, Säule 1)

Das Plugin stellt seine Inhalte über `manifest.entities[]` systemweit für Anhänge (`core.entity_links`), Startseiten-Pins (**Mein Bereich** & **Space-Hub**), Live-Bühnen (`SidelineOS-rooms`), Mobile-Clients (`SidelineOS-mobile`) und Daten-Analysen (`SidelineOS-stats`) bereit:

- **Konkrete Inhalte (`kind: 'item'`):**
  - `play` (`sideline://playbook/play/:id`) und `playbook` (`sideline://playbook/playbook/:id`).
  - Unterstützen alle 4 Darstellungsmodi (`chip`, `card`, `embed`, `stage`), `supportsLiveSync: true` und Quick-Create.
- **Dynamische Presets (`kind: 'preset'`):**
  - `latest-play` (`sideline://playbook/preset/latest-play`): zeigt das neueste sichtbare Play im gewählten Bezugskontext (`space`, `viewer`, `pin_creator`, `member`).
  - `last-viewed-play` (`sideline://playbook/preset/last-viewed-play`): persönlicher Schnellzugriff über `mod_playbook_play_views` (`POST /plays/:id/view`). **Datenschutzregel:** strikt auf `allowedSubjectModes: ['viewer']` begrenzt – fremde Ansichtshistorien werden serverseitig niemals ausgeliefert.
- **`EntityEmbed` & Live-Bühne (`stage`):**
  - Rendert Chips, Vorschaukarten (inkl. Live-Diagramm & `summaryFields`), interaktive Embed-Viewer (Folien-Wechsel, Spiegelung, Notizen/Assignments) sowie Live-Sync-Bühnen (`liveSession` mit `presenter`-Broadcast und `spectator`-Synchronisierung).
- **Backend-Hooks & Zero-Leak-Sicherheit:**
  - `listPickableEntities`: speist den globalen Core-Entity-Picker (`GET /api/v3/entities/pick`) strikt im aktiven Scope inkl. Unit-Filter.
  - `resolveEntities`: Batch-Auflösung (max. 50 URIs) inkl. mobiler `summaryFields` und strenger Zero-Leak-Prüfung (`accessible: false`, `title: 'Geschützter Inhalt'`, `unavailableReason: 'FORBIDDEN'`).
  - `exportEntityData` (`entities:data-export`): exportiert typisierte Datensätze (`sideline.play-diagram.v1` für `play`, `sideline.playbook-summary.v1` für `playbook`) nach vorheriger Leserechtsprüfung.

## 3. Weitere SDK-v3.0-Ökosystem-Integrationen

- **Globale Suche (`⌘K` / `searchEntities`):** Durchsucht Bücher und Boards über den persönlichen Workspace und alle Mitglieds-Spaces hinweg unter Einhaltung der `userTags`-Unit-Filter. Ergebnisse liefern kanonische Deep-Link-URIs (`sideline://playbook/playbook/:id`, `sideline://playbook/play/:id`).
- **Zugriffs-Grants (`ctx.grants`):** Persönliche `shared_users`-Freigaben werden automatisch mit der Core-Grants-Tabelle synchronisiert (`grant` / `revoke`).
- **Metriken (`ctx.metrics`):** Zähler (`playbook.created`, `play.created`, `play.saved`, `play.mirrored`) werden strikt non-blocking (Fire-and-Forget) gesendet.
- **GitHub-Sync & Base-Plays:** Unterstützt öffentliches Stöbern in [`moritztw/sidelineos-playbook-baseplays`](https://github.com/moritztw/sidelineos-playbook-baseplays) sowie verschlüsselten Push/Pull (AES-256-GCM via `PLAYBOOK_GITHUB_SECRET`). Details zum Base-Plays-Format siehe [`AI_HANDSHAKE_BASEPLAYS.md`](./AI_HANDSHAKE_BASEPLAYS.md).
- **`sidelineos-pdfme` v0.4.0:** Automatisches Space-Routing (`/api/v3/plugins/pdfme/spaces/:spaceId/export` bzw. `/me/export`) inkl. automatischem `/me`-Fallback bei `409`/`423`-Sperre.
