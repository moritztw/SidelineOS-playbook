# Third-Party Notices

Dieses Plugin enthält portierte und angepasste Fachlogik-Module aus dem folgenden Open-Source-Projekt:

## obsidian-football-playbook

- **Autor:** Adrián Meléndez
- **Repository:** https://github.com/AdrianMelendez/obsidian-football-playbook
- **Lizenz:** MIT License
- **Betroffene Module:**
  - `src/domain/formations.ts` (Formations-Bibliothek für 11-Man Tackle, 9-Man Tackle, 5v5 Flag sowie `onHash()` und `playerNames()`)
  - `src/domain/routes.ts` (Standard-Passrouten-Geometrie & `routePoints()`)
  - `src/domain/mirror.ts` (`swapSides()`, `mirroredName()` und Spiegelungs-Konzept)
  - `src/domain/tags.ts` (`parseTags()`, `tagLabel()`)

### Original-MIT-Lizenztext

MIT License

Copyright (c) Adrián Meléndez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
