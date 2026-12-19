---
title: Entwicklung, Datenbankschema & Release
plugin: playbook
sdkVersion: "3.0"
order: 4
---

# Entwicklung, Datenbankschema & Release

## Verzeichnisstruktur

```text
├── plugin.json                      # SDK-v3.0-Manifest (Permissions, profileTabs, entities, entityRoutes)
├── migrations/
│   ├── 001_playbook_init.sql        # Basis-Tabellen (unveränderlich – Core SHA-256)
│   ├── 002_playbook_v2_metadata.sql # Storage-Key, SHA-256, Play-Type (unveränderlich)
│   ├── 003_playbook_multiscope.sql  # Multi-Scope & Profil-Sichtbarkeit (unveränderlich)
│   ├── 004_github_sync.sql          # GitHub-Sync-Konfiguration & 3-Wege-State (unveränderlich)
│   ├── 005_sdk_v3_spaces_and_boards.sql # Space-Migration, Multi-Sport-Spalten & Blöcke (unveränderlich)
│   └── 006_entity_views.sql         # Persönliche Play-Ansichtshistorie (`last-viewed-play`)
├── src/
│   ├── sdk.d.ts                     # Vollständiger lokaler @sidelineos/plugin-sdk v3.0 Typvertrag
│   ├── server.ts                    # Backend-Plugin (CRUD, Entity-Hooks, View-Tracking, Grants, Metrics)
│   ├── client.tsx                   # Frontend-Einstieg (HauptAnsicht, ProfileTab, EntityEmbed)
│   ├── domain/                      # Reine Fachlogik (Formationen, Routen, Annotationen, Blöcke, Packs, Entities)
│   ├── services/                    # API-Client, GitHub-Client & GitHub-Routen
│   ├── ui/                          # React-Komponenten (Editor, Manager, EntityEmbed, Präsentation, Export)
│   └── preview/                     # Lokaler Standalone-Preview-Harness inkl. In-Memory-DB
├── scripts/
│   ├── build.mjs                    # esbuild-Bundling (Core-Externals + gescopetes CSS)
│   ├── pack.mjs                     # USTAR-.tar.gz-Release-Archiv + SHA-256
│   └── export-baseplays-repo.mjs    # Generator für sidelineos-playbook-baseplays
└── tests/
    ├── domain.test.mjs              # Domain- & Serialisierungs-Tests
    ├── server.test.mjs              # Backend-API-, RBAC-, Tombstone- & SDK-v3.0-Tests
    └── plugin.test.mjs              # Manifest-, Bundle-, CSS-Zero-Leak-, Migrations- & Docs-Tests
```

## Lokale Befehle

```bash
# Abhängigkeiten installieren
npm install --legacy-peer-deps

# Lokale Vorschau auf Port 3000 starten
npm run dev

# Typprüfung (TypeScript)
npm run lint

# Automatisierte Test-Suite (Domain, Server, Manifest, CSS-Zero-Leak, Docs)
npm test

# Produktive Plugin-Bundles (dist/client.js, dist/server.js, dist/client.css)
npm run build:plugin

# Signierbares Release-Archiv erzeugen (build-release/playbook.tar.gz)
npm run pack:plugin
```

## Architektur- & Sicherheitsregeln

1. **Migrationen `001`–`004` niemals ändern:** SidelineOS-Core prüft SHA-256-Prüfsummen angewandter Migrationen. Neue Schemaänderungen gehören ausschließlich in neue Migrationsdateien.
2. **Exakte 6 Core-Externals:** `dist/client.js` bindet ausschließlich `react`, `react/jsx-runtime`, `react-dom`, `react-dom/client`, `lucide-react` und `zod` als Externals ein und importiert zur Laufzeit niemals `@sidelineos/plugin-sdk`.
3. **CSS-Zero-Leak & Theme-Tokens:** Jede Regel in `dist/client.css` ist strikt auf `.playbook-plugin-root` gescoped. Es werden ausschließlich `--sl-*`-Design-Tokens verwendet (`bg-sl-surface`, `text-sl-heading`, `border-sl-border`, …) – keinerlei `slate-*`-Klassen.
4. **Sicherheit:** Ausschließlich parametrisiertes SQL (`$1, $2, …`), serverseitige RBAC- und Statusprüfungen (`403`/`409`/`423`), strenge `sideline://`-URI-Validierung und keinerlei `dangerouslySetInnerHTML`.
5. **Umgebungsvariablen:** Siehe [`.env.example`](https://github.com/moritztw/SidelineOS-playbook/blob/main/.env.example) im Repository (insbesondere `PLAYBOOK_GITHUB_SECRET` für die AES-256-GCM-Verschlüsselung gespeicherter GitHub-Tokens).

## Release & Docs-Sync

- **Plugin-Release:** Ein Git-Tag `v3.x.y` startet `.github/workflows/release.yml` (Lint, Tests, `pack:plugin`, GitHub-Release mit `playbook.tar.gz`, `.sha256` und `plugin.json`).
- **Docs-as-Code-Sync:** `.github/workflows/sync-docs.yml` prüft bei Änderungen an `docs/**`, `README.md`, `plugin.json` oder `package.json` alle Doku-Kapitel und das SVG-Logo, erzeugt `meta.json` und spiegelt die Dokumentation via `DOCS_SYNC_TOKEN` nach `moritztw/SidelineOS` (`content/playbook/`).
