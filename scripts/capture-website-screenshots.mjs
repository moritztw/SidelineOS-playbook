#!/usr/bin/env node
/**
 * Erstellt produktionsreife Website-Screenshots (1440×900, 2x gerendert -> Lanczos skaliert,
 * WebP Qualität 84) für das SidelineOS-Playbook-Plugin im Theme "Ashe Warm Paper (Hell)" (`ashe-warm`).
 *
 * Aufruf:
 *   node --import tsx scripts/capture-website-screenshots.mjs
 *   node --import tsx scripts/capture-website-screenshots.mjs --slug=playbook --url=http://127.0.0.1:3000 --png
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildInitialDiagram, FORMATS } from '../src/domain/formations.ts';
import { buildPlayStoragePath, buildPlaybookStoragePath } from '../src/domain/playFile.ts';
import { createDiagramRoute } from '../src/domain/routes.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'screenshots-website');

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const cleaned = arg.replace(/^--/, '');
    const [k, v] = cleaned.split('=');
    return [k, v ?? 'true'];
  })
);

const SLUG = String(args.slug || 'playbook');
const BASE_URL = String(args.url || 'http://127.0.0.1:3000');
const KEEP_PNG = args.png === 'true';
const VIEWPORT = { width: 1440, height: 900 };
const WEBP_QUALITY = 84;

/**
 * SidelineOS-Theme "Ashe Warm Paper (Hell)" (`ashe-warm`) + Ausblenden reiner Sandbox-/Harness-Elemente.
 */
const ASHE_WARM_CAPTURE_CSS = `
:root,
:root.sl-theme-light,
:root[data-theme="ashe-warm"] {
  --sl-color-scheme: light !important;
  --sl-bg-canvas: #f5f1e8 !important;
  --sl-bg-topbar: #fbf9f4 !important;
  --sl-bg-surface: #fdfbf7 !important;
  --sl-bg-elevated: #ece6da !important;
  --sl-border: #e0d8c8 !important;
  --sl-border-strong: #c9bea8 !important;
  --sl-text-heading: #1c1917 !important;
  --sl-text-primary: #292524 !important;
  --sl-text-muted: #57534e !important;
  --sl-text-subtle: #78716c !important;
  --sl-accent: #c26a0a !important;
  --sl-accent-hover: #a65708 !important;
  --sl-accent-contrast: #ffffff !important;
  --sl-danger: #dc2626 !important;
  --sl-danger-text: #b91c1c !important;
  --sl-success: #15803d !important;
  --sl-success-text: #166534 !important;
  --sl-warning-text: #b45309 !important;
  color-scheme: light !important;
}

/* Scrollbars und Entwickler-Harness-Elemente im Screenshot sauber ausblenden */
* {
  scrollbar-width: none !important;
}
*::-webkit-scrollbar {
  display: none !important;
}

/* Lokale Sandbox-Kontextleiste (Kontext / Rolle / Status / Plugin-Version) ausblenden */
header.playbook-screen-root + div.playbook-screen-root {
  display: none !important;
}

/* Entwickler-Badge ("SDK 3.0") und Sandbox-Theme-Umschalter in der Topbar ausblenden */
header.playbook-screen-root span.font-mono,
header.playbook-screen-root > div > button {
  display: none !important;
}

/* Saubere, flüchtige Toasts/Debug-Banner ausblenden */
[role="status"],
[data-sonner-toaster] {
  display: none !important;
}

/* Hauptcontainer optimal auf 1440×900 ausrichten */
body {
  overflow: hidden !important;
  background-color: var(--sl-bg-canvas) !important;
}
main {
  padding-top: 12px !important;
  padding-bottom: 12px !important;
}
`;

async function loadPlaywright() {
  const candidates = [
    'playwright',
    'playwright-core',
    '/usr/local/share/bun-global/node_modules/playwright-core/index.mjs',
  ];
  for (const candidate of candidates) {
    try {
      const target = candidate.startsWith('/') ? pathToFileURL(candidate).href : candidate;
      const mod = await import(target);
      return mod.default ?? mod;
    } catch {
      // Nächsten Kandidaten probieren
    }
  }
  throw new Error('Playwright/playwright-core nicht gefunden.');
}

async function resolveChromiumExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      await fs.access(bin);
      return bin;
    } catch {
      // weiter
    }
  }
  return undefined;
}

/**
 * Erstellt realistische, deutschsprachige American-Football-Beispieldaten für
 * den Team-Space `team_nord_falcons` (Nord Falcons Seniors, Saison 2026).
 */
function buildShowcaseDbState() {
  const teamId = 'team_nord_falcons';
  const now = '2026-04-12T18:30:00.000Z';
  const pbOffId = 'pb_showcase_offense_2026';
  const pbDefId = 'pb_showcase_defense_2026';
  const pbStId = 'pb_showcase_st_2026';
  const pbFlagId = 'pb_showcase_flag_2026';

  const makePlaybook = (id, name, format, unit, description, updatedAt) => ({
    id,
    team_id: teamId,
    scope_type: 'space',
    scope_id: teamId,
    season: '2026',
    name,
    book_type: 'playbook',
    sport: 'football',
    default_surface: format === '5v5 flag' ? 'football-flag' : 'football-11',
    format,
    unit,
    description,
    visibility: 'private',
    shared_with_json: '[]',
    cloned_from_id: null,
    owner_username: '',
    storage_key: buildPlaybookStoragePath({ id, season: '2026', name }),
    content_sha256: null,
    created_by: 'user_coach_moritz',
    created_at: now,
    updated_at: updatedAt,
  });

  const pbOff = makePlaybook(
    pbOffId,
    'Seniors Offense Base',
    '11-man tackle',
    'OFFENSE',
    'Kern-Install für Pass-Konzepte, RPOs und Downhill Run Game.',
    '2026-04-12T18:30:00.000Z'
  );
  const pbDef = makePlaybook(
    pbDefId,
    'Seniors Defense 4-3',
    '11-man tackle',
    'DEFENSE',
    '4-3 Over Fronts, Cover 3 Buzz & Nickel Fire-Zone Druckpakete.',
    '2026-04-11T19:15:00.000Z'
  );
  const pbSt = makePlaybook(
    pbStId,
    'Special Teams 2026',
    '11-man tackle',
    'SPECIAL_TEAMS',
    'Kickoff Return, Punt Protection und Fieldgoal-Unit.',
    '2026-04-10T17:45:00.000Z'
  );
  const pbFlag = makePlaybook(
    pbFlagId,
    'Flag 5v5 Jugend',
    '5v5 flag',
    'OFFENSE',
    '3-Level-Floods & Quick-Game Konzepte für 5v5 Flag.',
    '2026-04-09T16:20:00.000Z'
  );

  // --- Play 1 (Hero): Mesh Rail Right (Spread 2x2 vs 4-3 Over) ---
  const meshInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'middle',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const meshPlayers = meshInit.diagram.players.map((p) => {
    if (p.side !== 'offense') return p;
    if (p.label === 'X') return { ...p, route: createDiagramRoute('Post', p.x, 'offense') };
    if (p.label === 'H') return { ...p, route: createDiagramRoute('Drag', p.x, 'offense') };
    if (p.label === 'Y') return { ...p, route: createDiagramRoute('Corner', p.x, 'offense') };
    if (p.label === 'Z') return { ...p, route: createDiagramRoute('Go', p.x, 'offense') };
    if (p.label === 'RB') return { ...p, route: createDiagramRoute('Wheel', p.x, 'offense') };
    if (['LT', 'LG', 'C', 'RG', 'RT'].includes(p.label)) {
      return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
    }
    return p;
  });
  const meshDiagram = {
    ...meshInit.diagram,
    players: meshPlayers,
    annotations: [
      { id: 'ann_read_1', kind: 'badge', x: -16.5, y: -12.5, number: 1, color: '#f59e0b' },
      { id: 'ann_read_2', kind: 'badge', x: 15.5, y: -11.5, number: 2, color: '#38bdf8' },
      { id: 'ann_read_3', kind: 'badge', x: -5.5, y: -5.2, number: 3, color: '#22c55e' },
      {
        id: 'ann_alert',
        kind: 'text',
        x: 0,
        y: -16,
        text: 'Read: Safety-Rotation',
        fontSize: 12,
        color: '#f59e0b',
      },
    ],
  };
  const meshAssignments = meshInit.assignments.map((a) => {
    const map = {
      QB: '1) RB Wheel links → 2) H Corner rechts → 3) Y Shallow Drag',
      X: '10 yd Post – Free Safety tief binden',
      Y: 'Shallow Drag auf 4 yd – bei Zone im Fenster absetzen',
      H: '10 yd Corner über den Strong-Side Linebacker',
      Z: 'Outside Release Go-Route, Cornerback tief mitziehen',
      RB: 'Wheel-Route entlang linker Seitenlinie gegen Man-Coverage',
      LT: 'Half-Slide Protection links (B-/C-Gap)',
      LG: 'Half-Slide Protection links (A-/B-Gap)',
      C: 'Mike-ID callen, Slide links absichern',
      RG: 'Man Protection gegen 3-Tech DT',
      RT: 'Edge-Rusher tief um die Pocket lenken',
    };
    return { ...a, text: map[a.position] ?? '' };
  });
  const meshBlocks = [
    { id: 'blk_meta', kind: 'football_meta', title: 'Football-Details' },
    { id: 'blk_assign', kind: 'assignments', title: 'Aufgaben (Assignments)' },
    {
      id: 'blk_reads',
      kind: 'table',
      title: 'Coverage-Progression',
      columns: ['Coverage', '1. Option', 'Checkdown'],
      rows: [
        ['Cover 3 / Zone', 'H Corner (10 yd)', 'Y Shallow Drag'],
        ['Cover 1 / Man', 'RB Wheel links', 'Y Drag über Mitte'],
      ],
    },
    {
      id: 'blk_notes',
      kind: 'richtext',
      title: 'Coaching-Punkte',
      content:
        'Training Dienstag 19:00 Uhr: Timing zwischen RB-Wheel und Y-Drag im 7-on-7 schärfen. Bei Single-High-Look konsequent den Corner-Raum rechts attackieren.',
    },
  ];

  // --- Play 2: Power Right ---
  const powerInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'left',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const powerDiagram = {
    ...powerInit.diagram,
    players: powerInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'LG') {
        return { ...p, route: createDiagramRoute('Pull', p.x, 'offense', { direction: 'right' }) };
      }
      if (p.label === 'RB') {
        return {
          ...p,
          route: {
            kind: 'pass',
            name: 'C-Gap',
            points: [
              [0, 0],
              [3, -2.5],
              [4.2, -9],
            ],
            curved: true,
          },
        };
      }
      if (['LT', 'C', 'RG', 'RT', 'Y', 'X', 'Z', 'H'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      return p;
    }),
  };

  // --- Play 3: Four Verticals Switch ---
  const vertsInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'middle',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const vertsDiagram = {
    ...vertsInit.diagram,
    players: vertsInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'X' || p.label === 'Z') {
        return { ...p, route: createDiagramRoute('Go', p.x, 'offense') };
      }
      if (p.label === 'H') return { ...p, route: createDiagramRoute('Go', p.x, 'offense') };
      if (p.label === 'Y') return { ...p, route: createDiagramRoute('Post', p.x, 'offense') };
      if (p.label === 'RB') return { ...p, route: createDiagramRoute('Flat', p.x, 'offense') };
      if (['LT', 'LG', 'C', 'RG', 'RT'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      return p;
    }),
  };

  // --- Play 4: PA Boot Flood ---
  const bootInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'right',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const bootDiagram = {
    ...bootInit.diagram,
    players: bootInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'X') return { ...p, route: createDiagramRoute('Corner', p.x, 'offense') };
      if (p.label === 'Y') return { ...p, route: createDiagramRoute('Out', p.x, 'offense') };
      if (p.label === 'H') return { ...p, route: createDiagramRoute('Flat', p.x, 'offense') };
      if (p.label === 'Z') return { ...p, route: createDiagramRoute('In', p.x, 'offense') };
      if (p.label === 'QB') {
        return {
          ...p,
          route: {
            kind: 'pass',
            name: 'Bootleg',
            points: [
              [0, 0],
              [-3.5, 1.5],
              [-8, 0.5],
            ],
            curved: true,
          },
        };
      }
      if (['LT', 'LG', 'C', 'RG', 'RT'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      return p;
    }),
  };

  // --- Play 5: Inside Zone RPO ---
  const rpoInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'middle',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const rpoDiagram = {
    ...rpoInit.diagram,
    players: rpoInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'X') return { ...p, route: createDiagramRoute('Slant', p.x, 'offense') };
      if (p.label === 'H') return { ...p, route: createDiagramRoute('Flat', p.x, 'offense') };
      if (p.label === 'Z') return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      if (p.label === 'Y') return { ...p, route: createDiagramRoute('Slant', p.x, 'offense') };
      if (p.label === 'RB') {
        return {
          ...p,
          route: {
            kind: 'pass',
            name: 'A-Gap',
            points: [
              [0, 0],
              [-1.5, -2.5],
              [-2, -7.5],
            ],
          },
        };
      }
      if (['LT', 'LG', 'C', 'RG', 'RT'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      return p;
    }),
  };

  // --- Play 6: Counter Trey Left ---
  const counterInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'right',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const counterDiagram = {
    ...counterInit.diagram,
    players: counterInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'RG') {
        return { ...p, route: createDiagramRoute('Pull', p.x, 'offense', { direction: 'left' }) };
      }
      if (p.label === 'RB') {
        return {
          ...p,
          route: {
            kind: 'pass',
            name: 'Counter',
            points: [
              [0, 0],
              [1.5, -0.5],
              [-3.5, -3],
              [-5, -9],
            ],
            curved: true,
          },
        };
      }
      if (['LT', 'LG', 'C', 'RT', 'X', 'Y', 'Z', 'H'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      return p;
    }),
  };

  // --- Defense Play 1: 4-3 Cover 3 Buzz ---
  const defInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'defense',
    primaryPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    ballHash: 'middle',
    opposingFormation: 'Spread 2x2',
    opposingPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
  });
  const defDiagram = {
    ...defInit.diagram,
    players: defInit.diagram.players.map((p) => {
      if (p.side !== 'defense') return p;
      if (p.label === 'C') return { ...p, route: createDiagramRoute('Deep Third', p.x, 'defense') };
      if (p.label === 'FS') return { ...p, route: createDiagramRoute('Deep Third', p.x, 'defense') };
      if (p.label === 'SS') return { ...p, route: createDiagramRoute('Hook/Curl', p.x, 'defense') };
      if (p.label === 'W' || p.label === 'S') {
        return { ...p, route: createDiagramRoute('Flat Zone', p.x, 'defense') };
      }
      if (p.label === 'M') return { ...p, route: createDiagramRoute('Hook/Curl', p.x, 'defense') };
      if (p.label === 'E' || p.label === 'T') {
        return { ...p, route: createDiagramRoute('Blitz', p.x, 'defense') };
      }
      return p;
    }),
  };
  const defAssignments = defInit.assignments.map((a) => {
    const map = {
      FS: 'Deep Middle Third – keinen tiefen Post durch die Mitte zulassen',
      SS: 'Späte Buzz-Rotation nach dem Snap ins starke Hook/Curl-Fenster',
      M: 'Mid-Hook, Shallow Crossers und Seam-Dropper abdecken',
      W: 'Seam-Curl-Flat links, Wheel-Routen kommunizieren',
      S: 'Force-Spieler rechts, Flat-Zone kontrollieren',
      'C left': 'Deep Outside Third links – tiefster Receiver hat Vorrang',
      'C right': 'Deep Outside Third rechts – Outside Leverage halten',
    };
    return { ...a, text: map[a.position] ?? '' };
  });

  // --- Defense Play 2: Nickel Fire Zone ---
  const blitzInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'defense',
    primaryPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    ballHash: 'middle',
    opposingFormation: 'Spread 2x2',
    opposingPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
  });
  const blitzDiagram = {
    ...blitzInit.diagram,
    players: blitzInit.diagram.players.map((p) => {
      if (p.side !== 'defense') return p;
      if (p.label === 'C' || p.label === 'FS') {
        return { ...p, route: createDiagramRoute('Deep Third', p.x, 'defense') };
      }
      if (p.label === 'S' || p.label === 'E' || p.label === 'T') {
        return { ...p, route: createDiagramRoute('Blitz', p.x, 'defense') };
      }
      if (p.label === 'M' || p.label === 'W' || p.label === 'SS') {
        return { ...p, route: createDiagramRoute('Hook/Curl', p.x, 'defense') };
      }
      return p;
    }),
  };

  // --- Special Teams Play ---
  const stInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'special_teams',
    primaryPlayers: FORMATS['11-man tackle'].special_teams.Kickoff,
    ballHash: 'middle',
    fieldSpanYards: 65,
    losYardLine: 35,
  });

  // --- Flag Play ---
  const flagInit = buildInitialDiagram({
    format: '5v5 flag',
    primarySide: 'offense',
    primaryPlayers: FORMATS['5v5 flag'].offense['Spread 2x1'],
    ballHash: 'middle',
    opposingFormation: 'Zone 1-2-2',
    opposingPlayers: FORMATS['5v5 flag'].defense['Zone 1-2-2'],
  });
  const flagDiagram = {
    ...flagInit.diagram,
    players: flagInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'X') return { ...p, route: createDiagramRoute('Corner', p.x, 'offense') };
      if (p.label === 'Y') return { ...p, route: createDiagramRoute('Out', p.x, 'offense') };
      if (p.label === 'Z') return { ...p, route: createDiagramRoute('Flat', p.x, 'offense') };
      if (p.label === 'C') return { ...p, route: createDiagramRoute('Drag', p.x, 'offense') };
      return p;
    }),
  };

  const makePlay = ({
    id,
    pb,
    name,
    side,
    formationName,
    playType,
    ballHash,
    tags,
    diagram,
    notes,
    assignments,
    blocks = [],
    surfaceId = 'football-11',
    updatedAt,
  }) => ({
    id,
    playbook_id: pb.id,
    team_id: teamId,
    scope_type: 'space',
    scope_id: teamId,
    season: '2026',
    name,
    side,
    formation_name: formationName,
    play_type: playType,
    ball_hash: ballHash,
    tags_json: JSON.stringify(tags),
    diagram_json: JSON.stringify(diagram),
    notes,
    assignments_json: JSON.stringify(assignments),
    surface_id: surfaceId,
    blocks_json: JSON.stringify(blocks),
    document_md: null,
    storage_key: buildPlayStoragePath(pb, { id, name }),
    content_sha256: null,
    storage_synced_at: updatedAt,
    created_by: 'user_coach_moritz',
    created_at: now,
    updated_at: updatedAt,
  });

  return {
    playbooks: [pbOff, pbDef, pbSt, pbFlag],
    formations: [],
    plays: [
      makePlay({
        id: 'pl_mesh_rail_right',
        pb: pbOff,
        name: 'Mesh Rail Right',
        side: 'offense',
        formationName: 'Spread 2x2',
        playType: 'pass',
        ballHash: 'middle',
        tags: ['pass', '3rd-down', 'redzone'],
        diagram: meshDiagram,
        notes: 'High-Low Read gegen Cover 3 / Man. Bei Man-Coverage sofort RB Wheel links anspielen.',
        assignments: meshAssignments,
        blocks: meshBlocks,
        updatedAt: '2026-04-12T18:30:00.000Z',
      }),
      makePlay({
        id: 'pl_power_right',
        pb: pbOff,
        name: 'Power Right',
        side: 'offense',
        formationName: 'I-Form Pro',
        playType: 'run',
        ballHash: 'left',
        tags: ['run', 'short-yardage'],
        diagram: powerDiagram,
        notes: 'Physischer Downhill-Run ins C-Gap mit Pull-Guard ab linker Hash.',
        assignments: powerInit.assignments,
        updatedAt: '2026-04-12T17:45:00.000Z',
      }),
      makePlay({
        id: 'pl_four_verts_switch',
        pb: pbOff,
        name: 'Four Verticals Switch',
        side: 'offense',
        formationName: 'Spread 2x2',
        playType: 'pass',
        ballHash: 'middle',
        tags: ['pass', 'zone-beater'],
        diagram: vertsDiagram,
        notes: 'Vertikaler Stretch gegen Cover 2/3 – Seam-Fenster neben dem Mike lesen.',
        assignments: vertsInit.assignments,
        updatedAt: '2026-04-12T16:50:00.000Z',
      }),
      makePlay({
        id: 'pl_pa_boot_flood',
        pb: pbOff,
        name: 'PA Boot Flood',
        side: 'offense',
        formationName: 'Singleback Twins',
        playType: 'play-action',
        ballHash: 'right',
        tags: ['play-action', '1st-down'],
        diagram: bootDiagram,
        notes: 'Play-Action Bootleg links mit 3-Ebenen-Flood (Corner / Out / Flat).',
        assignments: bootInit.assignments,
        updatedAt: '2026-04-12T15:30:00.000Z',
      }),
      makePlay({
        id: 'pl_inside_zone_rpo',
        pb: pbOff,
        name: 'Inside Zone RPO',
        side: 'offense',
        formationName: 'Shotgun 2x2',
        playType: 'rpo',
        ballHash: 'middle',
        tags: ['rpo', 'base'],
        diagram: rpoDiagram,
        notes: 'Conflict-Defender (Apex OLB) lesen: Bei Box-Fill sofort Slant/Flat werfen.',
        assignments: rpoInit.assignments,
        updatedAt: '2026-04-12T14:20:00.000Z',
      }),
      makePlay({
        id: 'pl_counter_trey_left',
        pb: pbOff,
        name: 'Counter Trey Left',
        side: 'offense',
        formationName: 'Pistol Strong',
        playType: 'run',
        ballHash: 'right',
        tags: ['run', 'redzone'],
        diagram: counterDiagram,
        notes: 'Gegenläufiger Run mit Backside-Pull über die linke B-/C-Gap-Seite.',
        assignments: counterInit.assignments,
        updatedAt: '2026-04-12T13:10:00.000Z',
      }),
      makePlay({
        id: 'pl_cover3_buzz',
        pb: pbDef,
        name: '4-3 Cover 3 Buzz',
        side: 'defense',
        formationName: '4-3 Over',
        playType: 'zone-coverage',
        ballHash: 'middle',
        tags: ['zone', 'base'],
        diagram: defDiagram,
        notes: 'Späte Safety-Rotation nach dem Snap zur Tarnung des 2-High-Looks.',
        assignments: defAssignments,
        updatedAt: '2026-04-11T19:15:00.000Z',
      }),
      makePlay({
        id: 'pl_nickel_fire_zone',
        pb: pbDef,
        name: 'Nickel Fire Zone',
        side: 'defense',
        formationName: 'Nickel 4-2-5',
        playType: 'blitz',
        ballHash: 'middle',
        tags: ['blitz', '3rd-down'],
        diagram: blitzDiagram,
        notes: '5-Man Zone-Blitz über die starke Seite mit 3-Deep/3-Under Absicherung.',
        assignments: blitzInit.assignments,
        updatedAt: '2026-04-11T18:05:00.000Z',
      }),
      makePlay({
        id: 'pl_kickoff_return_mid',
        pb: pbSt,
        name: 'Kickoff Return Middle',
        side: 'special_teams',
        formationName: 'Kickoff',
        playType: 'kick-return',
        ballHash: 'middle',
        tags: ['special-teams'],
        diagram: stInit.diagram,
        notes: 'Zentraler Return-Keil ab eigener 25-Yard-Linie.',
        assignments: stInit.assignments,
        updatedAt: '2026-04-10T17:45:00.000Z',
      }),
      makePlay({
        id: 'pl_flag_flood_right',
        pb: pbFlag,
        name: 'Flood Right',
        side: 'offense',
        formationName: 'Spread 2x1',
        playType: 'pass',
        ballHash: 'middle',
        tags: ['flag', 'zone-beater'],
        diagram: flagDiagram,
        notes: '3-Ebenen-Stretch gegen 1-2-2 Zone.',
        assignments: flagInit.assignments,
        surfaceId: 'football-flag',
        updatedAt: '2026-04-09T16:20:00.000Z',
      }),
    ],
    githubSync: [],
    githubFileStates: [],
    playViews: [],
  };
}

async function waitForStableUi(page, ms = 450) {
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
  });
  await page.waitForTimeout(ms);
}

async function captureAndConvert(page, baseName) {
  const rawPng = path.join(OUT_DIR, `.__tmp_${baseName}.png`);
  const outWebp = path.join(OUT_DIR, `${baseName}.webp`);
  const outPng = path.join(OUT_DIR, `${baseName}.png`);

  await page.screenshot({ path: rawPng, fullPage: false, type: 'png' });

  // Sauber von 2880×1800 (2x Retina) auf exakt 1440×900 per Lanczos skalieren
  execFileSync('convert', [
    rawPng,
    '-filter',
    'Lanczos',
    '-resize',
    `${VIEWPORT.width}x${VIEWPORT.height}!`,
    '-strip',
    '-quality',
    String(WEBP_QUALITY),
    outWebp,
  ]);

  if (KEEP_PNG) {
    execFileSync('convert', [
      rawPng,
      '-filter',
      'Lanczos',
      '-resize',
      `${VIEWPORT.width}x${VIEWPORT.height}!`,
      '-strip',
      outPng,
    ]);
  }

  await fs.unlink(rawPng);

  const stat = await fs.stat(outWebp);
  const dims = execFileSync('identify', ['-format', '%wx%h', outWebp], { encoding: 'utf8' }).trim();
  return {
    file: path.relative(ROOT_DIR, outWebp),
    pngFile: KEEP_PNG ? path.relative(ROOT_DIR, outPng) : null,
    dimensions: dims,
    sizeKb: Math.round((stat.size / 1024) * 10) / 10,
  };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const pw = await loadPlaywright();
  const executablePath = await resolveChromiumExecutable();
  const seedState = buildShowcaseDbState();

  const browser = await pw.chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      locale: 'de-DE',
      colorScheme: 'light',
    });

    const page = await context.newPage();

    // Realistische Beispieldaten + Theme vor App-Start injizieren
    await page.addInitScript((stateJson) => {
      localStorage.setItem('sidelineos_playbook_preview_v4', stateJson);
    }, JSON.stringify(seedState));

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    // Ashe Warm Paper (Hell) aktivieren
    await page.evaluate(() => {
      document.documentElement.classList.add('sl-theme-light');
      document.documentElement.setAttribute('data-theme', 'ashe-warm');
    });
    await page.addStyleTag({ content: ASHE_WARM_CAPTURE_CSS });
    await waitForStableUi(page, 600);

    const results = [];

    // ------------------------------------------------------------------
    // Screenshot 2 vorbereiten & aufnehmen: Playbooks-Übersicht (6 Plays)
    // ------------------------------------------------------------------
    await page.waitForSelector('text=Mesh Rail Right', { timeout: 10000 });
    await waitForStableUi(page, 400);
    const shotOverview = await captureAndConvert(page, `${SLUG}-2`);
    results.push({ role: 'Bibliotheks- & Übersichtsansicht', ...shotOverview });

    // ------------------------------------------------------------------
    // Screenshot 1 (Hauptansicht): Taktik-Editor — Offense "Mesh Rail Right"
    // ------------------------------------------------------------------
    await page.getByText('Mesh Rail Right', { exact: true }).first().click();
    await page.locator('main svg[viewBox]').first().waitFor({ state: 'visible', timeout: 10000 });
    await waitForStableUi(page, 500);

    // Spieler "Y" im Spielfeld-SVG anklicken, damit Gelenk-Handles & 1-Klick-Routen sichtbar sind
    const playerY = page.locator('main svg[viewBox] g').filter({ hasText: /^Y$/ }).first();
    if (await playerY.count()) {
      await playerY.click({ force: true });
      await waitForStableUi(page, 300);
    }

    const shotHero = await captureAndConvert(page, SLUG);
    results.push({ role: 'Hauptansicht (Taktik-Editor)', ...shotHero });

    // ------------------------------------------------------------------
    // Screenshot 3 (Export- & Defense-Ansicht): Defense "4-3 Cover 3 Buzz" + Export-Dialog
    // ------------------------------------------------------------------
    await page.locator('header nav button', { hasText: 'Playbooks' }).click();
    await page.waitForSelector('text=Seniors Defense 4-3', { timeout: 10000 });
    await page.getByText('Seniors Defense 4-3', { exact: false }).first().click();
    await page.waitForSelector('text=4-3 Cover 3 Buzz', { timeout: 10000 });
    await page.getByText('4-3 Cover 3 Buzz', { exact: true }).first().click();
    await waitForStableUi(page, 450);

    // Export-Dialog über das einheitliche Transfer-Menü öffnen
    const transferBtn = page.locator('button', { hasText: /Teilen|Export|Import/i }).first();
    await transferBtn.click();
    await waitForStableUi(page, 250);

    const exportPlayItem = page
      .locator('[role="menuitem"], button')
      .filter({ hasText: /Play drucken \/ exportieren|Drucken \/ Exportieren/i })
      .first();
    await exportPlayItem.click();
    await page.waitForSelector('text=SVG', { timeout: 8000 });
    await waitForStableUi(page, 450);

    const shotExport = await captureAndConvert(page, `${SLUG}-3`);
    results.push({ role: 'Export- & Defense-Ansicht', ...shotExport });

    console.log(JSON.stringify({ slug: SLUG, theme: 'ashe-warm', results }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Screenshot-Aufnahme fehlgeschlagen:', err);
  process.exit(1);
});
