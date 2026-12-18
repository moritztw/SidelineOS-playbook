---
title: Integrationen, Export & Entity-Attachments
plugin: playbook
sdkVersion: "3.0"
order: 3
---

# Integrationen, Export & Entity-Attachments

## 1. Einheitliches `Import / Export`-Menü

Über alle Ansichten hinweg (**Playbooks**, **Play-Editor**, **Formationen**) steht dasselbe strukturierte Menü **Import / Export** bereit. Nicht anwendbare Aktionen (z. B. Einzel-Play-Export außerhalb des Editors oder Import im Lesemodus) bleiben sichtbar, sind jedoch deaktiviert und mit kurzem Hinweis versehen:

- **Export & Drucken:** Aktuelles Play/Board oder ganzes Buch drucken/exportieren (Browser-Druck, SVG/ZIP, 2× PNG/ZIP, `.playbook.json`, `.play.md`, `sidelineos-pdfme` v0.4.0, registrierte Export-Plugins).
- **Import:** Buch-Import (`.json`) und Einzel-Play-Import (`.play.md` v1 & v2).
- **Freigabe & Übertragen:** Buch in einen anderen Workspace klonen sowie Sichtbarkeit & Profil-Freigabe verwalten (`user`-Scope).
- **GitHub:** Base-Plays & Formationen aus öffentlichen Repos laden oder bidirektionalen 3-Wege-Sync (Push/Pull) nutzen.

## 2. Generische Entity-Attachments (`EntitySlot`, Option 4B)

Das Plugin registriert zwei SDK-v3.0-EntitySlots (`calendar:event` und Wildcard `*`), sodass sich **einzelne Boards, mehrere Boards oder ganze Bücher** an beliebige SidelineOS-Entitäten anhängen lassen (z. B. Trainingstermine im Kalender, Meetings, Spieltage):

- **Mehrfachauswahl in 1 Schritt:** Über den integrierten Picker (`GET /attachments/picker`) lassen sich Bücher und einzelne Boards kombiniert auswählen und mit einer optionalen Notiz verknüpfen (`POST /attachments`).
- **Schutz vor toten Links (Deleted-Item-Tombstones):**
  - Wird ein verknüpftes Board (`DELETE /plays/:id`) oder ein ganzes Buch (`DELETE /playbooks/:id`) gelöscht, bleiben bestehende Verknüpfungen erhalten.
  - Das System friert den letzten Titel ein (`item_title_snapshot`), setzt `item_deleted_at` und liefert `isDeleted: true` sowie `uri: null`.
  - Im `EntitySlot` erscheinen gelöschte Originale eindeutig mit **„Gelöscht“**-Badge, durchgestrichenem Titel und Löschdatum (nicht anklickbar); berechtigte Coaches können den Eintrag manuell entfernen.
  - Umbenennungen aktiver Bücher oder Boards aktualisieren `item_title_snapshot` automatisch.

## 3. Weitere SDK-v3.0-Ökosystem-Integrationen

- **Globale Suche (`⌘K` / `searchEntities`):** Durchsucht Bücher und Boards über den persönlichen Workspace und alle Mitglieds-Spaces hinweg unter Einhaltung der `userTags`-Unit-Filter. Ergebnisse liefern Deep-Link-URIs (`sideline://playbook/book/:id`, `sideline://playbook/play/:id`).
- **Zugriffs-Grants (`ctx.grants`):** Persönliche `shared_users`-Freigaben werden automatisch mit der Core-Grants-Tabelle synchronisiert (`grant` / `revoke`).
- **Metriken (`ctx.metrics`):** Zähler (`playbook.created`, `play.created`, `play.saved`, `play.mirrored`, `attachment.created`) werden strikt non-blocking (Fire-and-Forget) gesendet.
- **GitHub-Sync & Base-Plays:** Unterstützt öffentliches Stöbern in [`moritztw/sidelineos-playbook-baseplays`](https://github.com/moritztw/sidelineos-playbook-baseplays) sowie verschlüsselten Push/Pull (AES-256-GCM via `PLAYBOOK_GITHUB_SECRET`). Details zum Base-Plays-Format siehe [`AI_HANDSHAKE_BASEPLAYS.md`](./AI_HANDSHAKE_BASEPLAYS.md).
- **`sidelineos-pdfme` v0.4.0:** Automatisches Space-Routing (`/api/v3/plugins/pdfme/spaces/:spaceId/export` bzw. `/me/export`) inkl. automatischem `/me`-Fallback bei `409`/`423`-Sperre.
