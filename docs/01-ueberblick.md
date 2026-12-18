---
title: Überblick & Architektur
plugin: playbook
sdkVersion: "3.0"
order: 1
---

# SidelineOS Playbook – Überblick & Architektur

Das **Playbook-Plugin** (`playbook`, v3.0) ist das zentrale Zeichen-, Taktik- und Trainingsboard-Modul für **SidelineOS-Core (`v0.3.0+`)** auf Basis von `@sidelineos/plugin-sdk` **v3.0**.

## Kernfunktionen

- **Multi-Sport-Bücher (`bookType`):**
  - **Playbook (`playbook`):** Klassische Spielzüge (11-Man Tackle, 9-Man Tackle, 5v5 Flag).
  - **Drillbook (`drillbook`):** Trainingsübungen & Stationen auf einem skalierbaren Drill-Raster (`drill-grid`) inkl. Trainings-Equipment (Hütchen, Ball, Dummy, Tor, Field Goal, Blocking Bags).
  - **Taktikbuch (`tactics`):** Fußball-Taktikboards für Halbfeld (`soccer-half`) und Ganzfeld (`soccer-full`) inkl. 1-Klick-Formationen (`4-3-3`, `4-4-2`, `3-5-2`, `4-2-3-1`, `7v7`).
- **DB-First-Architektur (`sidelineos-play/v2`):**
  - Jedes Speichern eines Boards erfolgt atomar in genau **einem HTTP-Request** (`PUT /plays/:id`) direkt in PostgreSQL (`plugin_playbook`).
  - Das kanonische Markdown-Format `.play.md` (`sidelineos-play/v2`) wird serverseitig erzeugt, in `document_md` abgelegt und mit `content_sha256` versehen – verlustfrei exportierbar und Git-kompatibel.
- **Unified Space Model (`user` & `space`):**
  - Funktioniert sowohl im **persönlichen Workspace** (`scope: user`) als auch in beliebigen **Team-/Club-/Abteilungs-Spaces** (`scope: space`).
  - Bücher lassen sich inkl. aller Boards und referenzierten Team-Formationen zwischen Workspaces klonen (`POST /playbooks/:id/clone`).

## Rollen, Berechtigungen & Schreibschutz

| Kontext / Rolle | Lesen | Schreiben / Löschen | Besonderheiten |
| --- | --- | --- | --- |
| Persönlicher Bereich (`user`) | Ja | Ja (Eigentümer) | Profil-Freigabe (`private`, `public_profile`, `shared_users`) inkl. `ctx.grants`-Sync |
| Space `SPACE_ADMIN` / `STAFF` | Alle Units | Ja | Vollzugriff im aktiven Space |
| Space `MEMBER` | Gefiltert nach `userTags` (`OFFENSE`, `DEFENSE`, `SPECIAL_TEAMS`) | Nein (`403`) | Ohne Unit-Tags sind alle Units lesbar |
| Space `GUEST` | Lesemodus | Nein (`403`) | Keine Schreibaktionen |
| Space `ARCHIVED` | Ja | Nein (`409 SPACE_ARCHIVED`) | Globales Schreibschutz-Banner im UI |
| Space `LOCKED` (Offline-Checkout) | Ja | Nein (`423 SPACE_LOCKED`) | Anzeige des Lock-Owners im Banner |

## Weiterführende Kapitel

- [02 – Bedienung & Editor-Workflow](./02-bedienung.md)
- [03 – Integrationen, Export & Entity-Attachments](./03-integration-und-export.md)
- [04 – Entwicklung, Datenbankschema & Release](./04-entwicklung.md)
