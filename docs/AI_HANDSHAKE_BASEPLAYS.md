# KI-Handshake & Gestaltungsleitfaden — `sidelineos-playbook-baseplays`

Dieses Dokument dient als verbindliches Briefing für KI-Assistenten, die das Repository **`https://github.com/moritztw/sidelineos-playbook-baseplays`** initialisieren oder neue Basis-Formationen (`.formation.json`) und Base-Plays (`.play.md`) für das SidelineOS-Plugin **`SidelineOS-playbook`** erstellen und pflegen.

---

## 1. Repository-Auftrag & Dateistruktur

Das Repository stellt einen statischen, per
`https://raw.githubusercontent.com/moritztw/sidelineos-playbook-baseplays/main/catalog.json`
abrufbaren Community- und Grundstamm-Katalog für **11-Man Tackle**, **9-Man Tackle** und **5v5 Flag** (Offense, Defense, Special Teams) bereit.

Das Plugin `SidelineOS-playbook` hält im eigenen Bundle nur noch jeweils **1 Minimal-Startformation** pro Format & Seite als Offline-Fallback vor; alle weiteren Basis-Formationen und kuratierten Base-Plays werden gezielt aus diesem Repository geladen.

```text
sidelineos-playbook-baseplays/
├── .github/workflows/validate.yml    # Pflicht-CI: prüft Schema, Pfade, Spieleranzahl & SHA-256
├── AI_HANDSHAKE.md                   # Dieses Dokument
├── LICENSE                           # MIT-Lizenz (kompatibel mit obsidian-football-playbook)
├── THIRD_PARTY_NOTICES.md            # Nachweis für übernommene Grundformationen
├── README.md
├── catalog.json                      # Katalog-Index (schemaVersion: 1)
├── scripts/validate-catalog.mjs      # Zero-Dependency-Prüfskript (--update-hashes)
├── formations/
│   └── <format-slug>/                # 11-man-tackle | 9-man-tackle | 5v5-flag
│       └── <side>/                   # offense | defense | special_teams
│           └── <slug>.formation.json # Schema: sidelineos-formation/v1
└── plays/
    └── <format-slug>/
        └── <side>/
            └── <slug>.play.md        # Schema: sidelineos-play/v1
```

---

## 2. Verbindlicher `catalog.json`-Vertrag (`schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-11T00:00:00.000Z",
  "repository": "moritztw/sidelineos-playbook-baseplays",
  "formations": [
    {
      "id": "11-man-tackle-offense-shotgun-trips-right",
      "name": "Shotgun Trips Right",
      "format": "11-man tackle",
      "side": "offense",
      "version": "1.0.0",
      "descriptionDe": "11-Man Shotgun-Formation mit 3 Receivern rechts (Trips).",
      "descriptionEn": "11-Man Shotgun formation with 3 receivers to the right (Trips).",
      "tags": ["shotgun", "trips", "11-personnel"],
      "path": "formations/11-man-tackle/offense/shotgun-trips-right.formation.json",
      "sha256": "<64-hex>"
    }
  ],
  "plays": [
    {
      "id": "11-man-tackle-offense-trips-right-mesh",
      "name": "Trips Right — Mesh",
      "format": "11-man tackle",
      "side": "offense",
      "formation": "Shotgun Trips Right",
      "playType": "pass",
      "version": "1.0.0",
      "descriptionDe": "Klassisches Mesh-Konzept gegen Man- und Cover-3-Defense.",
      "descriptionEn": "Classic Mesh passing concept against Man and Cover 3.",
      "tags": ["pass", "mesh", "3rd-down"],
      "path": "plays/11-man-tackle/offense/trips-right-mesh.play.md",
      "sha256": "<64-hex>"
    }
  ]
}
```

### Feldregeln
- `id`: `^[a-z0-9][a-z0-9-]{2,80}[a-z0-9]$`, eindeutig innerhalb von `formations` bzw. `plays`.
- `format`: exakt `"11-man tackle" | "9-man tackle" | "5v5 flag"`.
- `side`: exakt `"offense" | "defense" | "special_teams"`.
- `version`: SemVer `^\d+\.\d+\.\d+$` (bei inhaltlichen Änderungen hochzählen).
- `path`: relativer POSIX-Pfad ohne `..` oder führendes `/`.
- `sha256`: 64-stelliger lowercase SHA-256-Hash der referenzierten Datei (`--update-hashes`).

---

## 3. Dateiformate & Koordinatensystem

### Spielfeld-Koordinaten (Yards, bezogen auf Ball-Mitte & LOS)
- `x = 0`: Feldmitte (Ball bei `ballHash: "middle"`). Negativ = links, Positiv = rechts.
  - Zulässiger Bereich je Format:
    - `11-man tackle`: Breite `53.3 yd` (`x ∈ [-26, 26]`), Feldlänge `100 yd` + `2×10 yd` Endzonen (`120 yd` gesamt).
    - `9-man tackle`: Breite `40 yd` (`x ∈ [-19.5, 19.5]`), Feldlänge `100 yd` + `2×10 yd` Endzonen.
    - `5v5 flag`: Breite `30 yd` (`x ∈ [-14.5, 14.5]`), Feldlänge `50 yd` + `2×10 yd` Endzonen (`70 yd` gesamt).
- `y`: Abstand zur Line of Scrimmage (`y = 0`):
  - **Formations-Tupel (`[label, x, y]`):** `y > 0` liegt jeweils **hinter der eigenen LOS** (für Offense wie Defense positiv gespeichert; beim Rendern spiegelt das Plugin die Defense automatisch über die LOS).
  - **Diagramm-Spieler (`play.diagram.players`):** Offense nutzt `y > 0` (unterhalb der LOS), Defense nutzt `y < 0` (oberhalb der LOS). Routen-Punkte sind relativ zum Spieler (`[0, 0]` = Startposition).

### A) Formations-Datei (`*.formation.json` — `sidelineos-formation/v1`)
```json
{
  "schema": "sidelineos-formation/v1",
  "id": "11-man-tackle-offense-shotgun-trips-right",
  "format": "11-man tackle",
  "side": "offense",
  "name": "Shotgun Trips Right",
  "players": [
    ["LT", -2.6, 0.6],
    ["LG", -1.3, 0.6],
    ["C", 0, 0.6],
    ["RG", 1.3, 0.6],
    ["RT", 2.6, 0.6],
    ["X", -20, 0.6],
    ["Y", 9, 1.5],
    ["H", 14, 1.5],
    ["Z", 20, 0.6],
    ["QB", 0, 5],
    ["RB", -1.5, 5]
  ]
}
```
- **Pflicht:** Exakte Spielerzahl je Format (`11`, `9` oder `5`).

### B) Play-Datei (`*.play.md` — `sidelineos-play/v1`)
1. YAML-Frontmatter mit `schema: sidelineos-play/v1`, `id`, `name`, `season`, `side`, `format`, `formation`, `playType`, `ballHash`, `tags`.
2. Menschenlesbare Markdown-Abschnitte (`# <Name>`, `## Coaching Notes`, `## Assignments`).
3. Deterministischer ```` ```play-diagram ```` JSON-Codeblock (`format`, `primarySide`, `ballHash`, `losYardLine`, `fieldSpanYards`, `players` inkl. `route`, `preSnapMotion`).

---

## 4. Initialisierung & Qualitätssicherung

Das vollständige Start-Repository (inkl. aller 45 bisherigen Standard-Formationen und 6 Starter-Base-Plays) kann direkt aus `SidelineOS-playbook` generiert werden:

```bash
node scripts/export-baseplays-repo.mjs
# Ergebnis liegt push-fertig in: build-release/sidelineos-playbook-baseplays/
```

Vor jedem Commit im Repository `sidelineos-playbook-baseplays` ausführen:

```bash
node scripts/validate-catalog.mjs --update-hashes
node scripts/validate-catalog.mjs
```

---

## 5. Lizenz & Attribution

Die Basis-Formationen (11-Man, 9-Man, 5v5 Flag Offense/Defense) stammen ursprünglich aus **[obsidian-football-playbook](https://github.com/AdrianMelendez/obsidian-football-playbook)** von Adrián Meléndez (**MIT-Lizenz**). `LICENSE` und `THIRD_PARTY_NOTICES.md` müssen im Repo erhalten bleiben.
