---
title: Bedienung & Editor-Workflow
plugin: playbook
sdkVersion: "3.0"
order: 2
---

# Bedienung & Editor-Workflow

## 1. Bücher & Boards verwalten

Im Tab **Playbooks** werden alle Bücher des aktiven Workspaces verwaltet:

- **Neues Buch anlegen:** Auswahl von **Buch-Typ** (`Playbook`, `Drillbook`, `Taktikbuch`), **Sportart** (`Football`, `Universal / Drill`, `Fußball`), **Standard-Spielfeld** sowie Saison und Unit.
- **Filter & Gruppierung:** Volltextsuche über Namen, Formationen und Tags sowie Filter nach Unit, Formation, Play-Type und Tag; optionale Gruppierung nach Formation oder Play-Type.
- **Präsentieren:** Der Button **Präsentieren** startet direkt den ablenkungsfreien Vollbild-Folienmodus für alle aktuell angezeigten Boards.

## 2. Editor-Layout (2-Tab-Sidebar)

Der Editor trennt Grafik- und Textbearbeitung strikt in zwei übersichtliche Tabs rechts neben dem Spielfeld:

### Tab `Grafik`
1. **Werkzeug-Pack-Umschalter:** 1-Klick-Wechsel zwischen **Football**, **Drillbook** und **Fußball** (Standard-Pack richtet sich automatisch nach Buch-Typ und Spielfeld).
2. **Allgemeine Werkzeuge:** Pfeil, Linie, T-Linie, Text, Nummer-Badge, Rechteck, Dreieck und Ellipse mit konfigurierbarer Linienart (`Normal`, `Gestrichelt`, `Gewellt`), Farbpalette (inkl. **Schwarz**), Linienstärke und optionaler Füllung. Ist ein Spieler oder ein Gelenk ausgewählt, starten `Pfeil`, `Linie` und `T-Linie` direkt verankert ab diesem Ausgangspunkt – ansonsten frei auf dem Spielfeld.
3. **Klick-Auswahl, Ecken- & Gelenk-Bearbeitung:**
   - Alle gezeichneten Pfeile, Linien, T-Linien, Routen, Pre-Snap-Motions und Man-Coverage-Linien lassen sich direkt per Klick auf die Linie aktivieren und bearbeiten.
   - Formen (`Rechteck`, `Dreieck`, `Ellipse`) lassen sich direkt an ihren Ecken-/Kanten-Handles skalieren.
   - Zwischenpunkte (Gelenke) von Routen, Pre-Snap-Motions und freien Linien lassen sich direkt verschieben.
   - **Doppelklick** auf ein Liniensegment fügt exakt an dieser Stelle ein neues Gelenk ein; `Enter` schließt einen aktiven Zeichenpfad ab.
   - **Abzweigung ab Gelenk:** Ein ausgewähltes Gelenk verhält sich wie ein ausgewählter Spieler – alle Zeichenwerkzeuge und Standard-Routen starten direkt ab diesem Gelenk als verankerte Abzweigung. Wird die Ursprungslinie gelöscht, werden verankerte Abzweigungen kaskadierend mitgelöscht.
4. **Sportart-Werkzeuge:**
   - **Football:** Spieler- & Gegner-Dummy-Positionierung, 1-Klick-Routen (inkl. Gelenkpunkten bei `Go`, `Drag`, `Jet Motion`), verkettbare Pre-Snap-Motion, O-Line-Blocks, Defense-Zonen (per Handle skalierbar), Man-to-Man Coverage, Ball-Hash (`Links`/`Mitte`/`Rechts`), LOS-Yardline (120-yd Tackle / 70-yd Flag) & Panning.
   - **Drillbook:** 6 Vektor-Equipment-Typen (`Hütchen`, `Ball`, `Dummy`, `Tor`, `Field Goal`, `Bags`) mit Größe, Rotation und Beschriftung sowie freie Spieler/Gegner.
   - **Fußball:** 1-Klick-Formationen (`4-3-3`, `4-4-2`, `3-5-2`, `4-2-3-1`, `7v7`), Spieler-Positionierung & `Pressing-Zone` (Laufwege, Pässe und Dribblings werden einheitlich über `Pfeil`/`Linie` gezeichnet).

### Tab `Text` (Modulare Bausteine)
Jedes Board unterstützt beliebig kombinierbare Textmodule, die sortiert, umbenannt und entfernt werden können:

- **Football-Details (`football_meta`):** Formation, Play-Type und Tags direkt im Text-Tab.
- **Assignments (`assignments`):** Live-Liste aller Spieler-Aufgaben (synchronisiert mit den Symbolen auf dem Feld).
- **Freitext (`richtext`):** Coaching-Punkte, Reads, Progression oder Variationen.
- **Tabelle (`table`):** Frei konfigurierbare Spalten und Zeilen (z. B. Read-Tabelle, Stationen, Zeiten).
- **Checkliste (`checklist`):** Material-, Aufbau- oder Coaching-Checkliste.
- **Steckbrief (`meta`):** Schlüssel-Wert-Kennzahlen (Dauer, Spielerzahl, Intensität).

## 3. Tastaturkürzel & Präsentationsmodus

- **Im Editor:** `Entf` (`Delete`) löscht das aktuell ausgewählte Objekt (Gelenk, freie Annotation, Dummy oder Route). Rückgängig/Wiederholen steht über die Editor-Leiste bereit (30 Schritte).
- **Im Vollbild-Präsentationsmodus:**
  - `←` / `→` oder `Leertaste`: Vorherige / nächste Folie
  - `T`: Coaching-Notizen & Textmodule ein-/ausblenden
  - `F`: Native Browser-Vollbildansicht umschalten (mit sicherem Overlay-Fallback in iFrames)
  - `Esc`: Präsentation schließen
