import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryPlaybookDb } from '../src/preview/inMemoryDb.ts';
import backendPlugin from '../src/server.ts';

function makeSpace(id, overrides = {}) {
  return {
    id,
    parentSpaceId: overrides.parentSpaceId ?? null,
    rootSpaceId: overrides.rootSpaceId ?? id,
    depth: overrides.depth ?? 0,
    slug: overrides.slug ?? id,
    name: overrides.name ?? `Space ${id}`,
    kind: overrides.kind ?? 'team',
    description: '',
    accentColor: '#f59e0b',
    visibility: 'private',
    joinPolicy: 'invite_only',
    memberListVisibility: 'members',
    status: overrides.status ?? 'ACTIVE',
    lockOwnerNode: overrides.lockOwnerNode ?? null,
    lockExpiresAt: overrides.lockExpiresAt ?? null,
    inheritParentAdmins: true,
    storageMode: 'own',
    storageNodeId: 'default',
    storageQuotaBytes: null,
    storageUsedBytes: 0,
    storageSoftLimitPercent: 90,
    metadata: {},
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeCtx(db, overrides = {}) {
  const scopeType = overrides.scopeType ?? 'space';
  const spaceId = overrides.spaceId ?? 'space-a';
  const status = overrides.spaceStatus ?? (overrides.isReadOnly ? 'ARCHIVED' : 'ACTIVE');
  const isUser = scopeType === 'user';
  const space = isUser
    ? null
    : makeSpace(spaceId, {
        status,
        lockOwnerNode: overrides.lockOwnerNode ?? null,
        lockExpiresAt: overrides.lockExpiresAt ?? null,
      });

  const extraPermissions = overrides.extraPermissions ?? [];
  return {
    pluginId: 'playbook',
    manifest: backendPlugin.manifest,
    activeScope: isUser ? { type: 'user' } : { type: 'space', spaceId },
    db,
    ...(overrides.storage ? { storage: overrides.storage } : {}),
    ...(overrides.grants ? { grants: overrides.grants } : {}),
    ...(overrides.metrics ? { metrics: overrides.metrics } : {}),
    user: overrides.user ?? {
      uuid: overrides.userUuid ?? 'user-1',
      benutzername: overrides.username ?? 'coach',
      vollerName: overrides.username ?? 'Coach Test',
      email: `${overrides.username ?? 'coach'}@test.local`,
      istSysadmin: false,
      preferredLocale: 'de',
      metadata: {},
      erstelltAm: '2026-01-01T00:00:00.000Z',
    },
    locale: 'de',
    space,
    spaceBreadcrumbs: space
      ? [{ id: space.id, name: space.name, slug: space.slug, kind: space.kind, depth: space.depth }]
      : [],
    effectiveRole: isUser ? null : (overrides.effectiveRole ?? 'STAFF'),
    userTags: overrides.userTags ?? [],
    memberSpaces: overrides.memberSpaces ?? [],
    isReadOnly:
      overrides.isReadOnly ??
      (!isUser && (status !== 'ACTIVE' || overrides.effectiveRole === 'GUEST')),
    lockInfo:
      !isUser && status === 'LOCKED'
        ? {
            ownerNode: overrides.lockOwnerNode ?? 'camp-node-1',
            expiresAt: overrides.lockExpiresAt ?? '2026-12-31T23:59:59.000Z',
          }
        : null,
    hasPermission: (p) =>
      backendPlugin.manifest.permissions.includes(p) || extraPermissions.includes(p),
    hasApprovedCapability: () => false,
  };
}

function req(method, path, body = undefined, query = {}, scope = 'space') {
  return {
    method,
    path,
    scope,
    params: scope === 'space' ? { spaceId: 'space-a' } : {},
    query,
    body,
  };
}

test('STAFF kann Playbook & Play erstellen, spiegeln, als .play.md exportieren, importieren und löschen (SDK v3.0 Space)', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effectiveRole: 'STAFF' });

  const pbRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', {
      name: 'Offense 2026',
      format: '11-man tackle',
      unit: 'OFFENSE',
      season: '2026',
    }),
    staffCtx
  );
  assert.equal(pbRes.status, 201);
  const pbId = pbRes.body.playbook.id;
  assert.equal(pbRes.body.playbook.scopeType, 'space');
  assert.equal(pbRes.body.playbook.scopeId, 'space-a');
  assert.ok(pbRes.body.playbook.storageKey?.endsWith('/playbook.json'));

  const seasonsRes = await backendPlugin.handleRequest(req('GET', '/seasons'), staffCtx);
  assert.equal(seasonsRes.status, 200);
  assert.ok(seasonsRes.body.seasons.includes('2026'));

  const playRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/plays`, {
      name: 'Mesh Right',
      side: 'offense',
      formationName: 'Spread 2x2',
      opposingFormation: '4-3 Over',
      ballHash: 'right',
      tags: 'pass, 3rd down',
    }),
    staffCtx
  );
  assert.equal(playRes.status, 201);
  const play = playRes.body.play;
  assert.equal(play.diagram.players.length, 22);
  assert.deepEqual(play.tags, ['pass', '3rd-down']);
  assert.ok(play.storageKey?.endsWith('.play.md'));
  assert.match(play.contentSha256, /^[a-f0-9]{64}$/);

  // Kanonische .play.md-Datei wird direkt aus der DB geliefert (DB-First ohne Storage-Provider)
  const fileRes = await backendPlugin.handleRequest(req('GET', `/plays/${play.id}/file`), staffCtx);
  assert.equal(fileRes.status, 200);
  assert.match(fileRes.body.markdown, /schema: sidelineos-play\/v1/);
  assert.match(fileRes.body.markdown, /# Mesh Right/);

  // Einzelne .play.md wieder importieren
  const importMdRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/plays/import-file`, {
      rawMarkdown: fileRes.body.markdown,
    }),
    staffCtx
  );
  assert.equal(importMdRes.status, 201);
  assert.equal(importMdRes.body.play.name, 'Mesh Right');

  // Spiegeln
  const mirrorRes = await backendPlugin.handleRequest(
    req('POST', `/plays/${play.id}/mirror`, {}),
    staffCtx
  );
  assert.equal(mirrorRes.status, 201);
  assert.equal(mirrorRes.body.play.name, 'Mesh Left');
  assert.equal(mirrorRes.body.play.ballHash, 'left');

  // Löschen
  const delRes = await backendPlugin.handleRequest(req('DELETE', `/plays/${play.id}`), staffCtx);
  assert.equal(delRes.status, 200);

  // Export & Mandanten-Isolation (Space B)
  const exportRes = await backendPlugin.handleRequest(
    req('GET', `/playbooks/${pbId}/export`),
    staffCtx
  );
  assert.equal(exportRes.status, 200);
  assert.equal(exportRes.body.bundle.plays.length, 2);

  const spaceBCtx = makeCtx(db, { spaceId: 'space-b', effectiveRole: 'SPACE_ADMIN' });
  const importRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks/import', {
      rawJson: JSON.stringify(exportRes.body.bundle),
      season: '2026',
    }),
    spaceBCtx
  );
  assert.equal(importRes.status, 201);
  assert.equal(importRes.body.importedPlays, 2);

  const crossDelete = await backendPlugin.handleRequest(
    req('DELETE', `/playbooks/${pbId}`),
    spaceBCtx
  );
  assert.equal(crossDelete.status, 404);
});

test('DB-First 1-Request & sidelineos-play/v2: Textmodule speichern, spiegeln, exportieren/importieren und klonen', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, {
    effectiveRole: 'STAFF',
    memberSpaces: [
      {
        spaceId: 'space-b',
        parentSpaceId: null,
        rootSpaceId: 'space-b',
        depth: 0,
        slug: 'space-b',
        name: 'Space B',
        kind: 'team',
        accentColor: '#f59e0b',
        status: 'ACTIVE',
        effectiveRole: 'STAFF',
        tags: [],
      },
    ],
  });

  const pbRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'DB First PB', format: '5v5 flag', unit: 'OFFENSE' }),
    staffCtx
  );
  assert.equal(pbRes.status, 201);
  const pbId = pbRes.body.playbook.id;

  const playRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/plays`, {
      name: 'Quick Slants Right',
      side: 'offense',
      formationName: 'Spread 2x1',
    }),
    staffCtx
  );
  assert.equal(playRes.status, 201);
  const playId = playRes.body.play.id;

  // 1-Request-Update mit allen Textmodul-Arten (inkl. football_meta), allgemeinen Grafik-Annotationen + surfaceId
  const blocks = [
    { id: 'b0', kind: 'football_meta', title: 'Football-Details' },
    { id: 'b1', kind: 'assignments', title: 'Spieler-Assignments' },
    { id: 'b2', kind: 'richtext', title: 'Reads Rechts', content: 'Erst rechts lesen, dann links.' },
    {
      id: 'b3',
      kind: 'table',
      title: 'Optionen',
      columns: ['Look', 'Antwort Rechts'],
      rows: [['Man', 'Slant rechts werfen']],
    },
    {
      id: 'b4',
      kind: 'checklist',
      title: 'Material',
      items: [{ id: 'i1', text: '2 Hütchen rechts', done: true }],
    },
    {
      id: 'b5',
      kind: 'meta',
      title: 'Steckbrief',
      entries: [{ key: 'Dauer', value: '10 Min.' }],
    },
  ];
  const updatedDiagram = {
    ...playRes.body.play.diagram,
    annotations: [
      {
        id: 'ann_1',
        kind: 'arrow',
        strokeStyle: 'wavy',
        color: '#38bdf8',
        points: [
          [-6, 1],
          [-2, -7],
        ],
      },
      {
        id: 'ann_2',
        kind: 'text',
        x: 4,
        y: -5,
        text: 'Fenster rechts',
      },
      {
        id: 'ann_3',
        kind: 'badge',
        x: -3,
        y: -4,
        number: 1,
      },
      {
        id: 'ann_4',
        kind: 'rect',
        x: 5,
        y: -8,
        width: 8,
        height: 4,
        strokeStyle: 'dashed',
        filled: true,
      },
    ],
  };
  const putRes = await backendPlugin.handleRequest(
    req('PUT', `/plays/${playId}`, {
      diagram: updatedDiagram,
      blocks,
      surfaceId: 'football:5v5-flag',
    }),
    staffCtx
  );
  assert.equal(putRes.status, 200);
  assert.equal(putRes.body.play.blocks?.length, 6);
  assert.equal(putRes.body.play.blocks?.[0].kind, 'football_meta');
  assert.equal(putRes.body.play.diagram.annotations?.length, 4);
  assert.equal(putRes.body.play.surfaceId, 'football:5v5-flag');

  // Kanonische .play.md liegt atomar in der DB im v2-Format vor
  const fileRes = await backendPlugin.handleRequest(req('GET', `/plays/${playId}/file`), staffCtx);
  assert.equal(fileRes.status, 200);
  assert.match(fileRes.body.markdown, /schema: sidelineos-play\/v2/);
  assert.match(fileRes.body.markdown, /surface: "football:5v5-flag"/);
  assert.match(fileRes.body.markdown, /```play-blocks/);
  assert.match(fileRes.body.markdown, /"annotations":\s*\[/);

  // Re-Import der v2 .play.md stellt alle Textmodule & Grafik-Annotationen verlustfrei wieder her
  const reimportRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/plays/import-file`, { rawMarkdown: fileRes.body.markdown }),
    staffCtx
  );
  assert.equal(reimportRes.status, 201);
  assert.equal(reimportRes.body.play.blocks?.length, 6);
  assert.equal(reimportRes.body.play.diagram.annotations?.length, 4);
  assert.equal(reimportRes.body.play.diagram.annotations?.[0].strokeStyle, 'wavy');
  assert.equal(reimportRes.body.play.surfaceId, 'football:5v5-flag');

  // Spiegeln spiegelt sowohl die Inhalte der Textmodule als auch alle Grafik-Annotationen
  const mirroredRes = await backendPlugin.handleRequest(
    req('POST', `/plays/${playId}/mirror`, {}),
    staffCtx
  );
  assert.equal(mirroredRes.status, 201);
  assert.equal(mirroredRes.body.play.blocks?.[2].title, 'Reads Links');
  assert.equal(mirroredRes.body.play.blocks?.[2].content, 'Erst links lesen, dann rechts.');
  assert.equal(mirroredRes.body.play.diagram.annotations?.[0].points[0][0], 6);
  assert.equal(mirroredRes.body.play.diagram.annotations?.[1].text, 'Fenster links');
  assert.equal(mirroredRes.body.play.diagram.annotations?.[3].x, -5);

  // Klonen in einen anderen Space überträgt blocks, annotations & surfaceId mit
  const cloneRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/clone`, {
      targetScopeType: 'space',
      targetScopeId: 'space-b',
      name: 'Geklontes Buch',
    }),
    staffCtx
  );
  assert.equal(cloneRes.status, 201);
  const spaceBCtx = makeCtx(db, { spaceId: 'space-b', effectiveRole: 'STAFF' });
  const clonedPlays = await backendPlugin.handleRequest(
    req('GET', `/playbooks/${cloneRes.body.playbook.id}/plays`),
    spaceBCtx
  );
  assert.equal(clonedPlays.status, 200);
  assert.ok(
    clonedPlays.body.plays.some(
      (p) =>
        p.blocks?.length === 6 &&
        p.diagram.annotations?.length === 4 &&
        p.surfaceId === 'football:5v5-flag'
    )
  );
});

test('SDK v3.0 RBAC & Schreibschutz: MEMBER/GUEST (403), userTags-Filter, ARCHIVED (409) und LOCKED (423)', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effectiveRole: 'STAFF' });

  await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Offense Book', format: '9-man tackle', unit: 'OFFENSE' }),
    staffCtx
  );
  await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Defense Book', format: '9-man tackle', unit: 'DEFENSE' }),
    staffCtx
  );

  // MEMBER mit Tag "Offense" sieht nur Offense
  const memberOffCtx = makeCtx(db, {
    effectiveRole: 'MEMBER',
    userTags: ['Offense'],
  });
  const listRes = await backendPlugin.handleRequest(req('GET', '/playbooks'), memberOffCtx);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.playbooks.length, 1);
  assert.equal(listRes.body.playbooks[0].unit, 'OFFENSE');

  // MEMBER darf nicht schreiben (403)
  const createRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Illegal', format: '5v5 flag', unit: 'OFFENSE' }),
    memberOffCtx
  );
  assert.equal(createRes.status, 403);

  // GUEST darf lesen, aber niemals schreiben (403)
  const guestCtx = makeCtx(db, { effectiveRole: 'GUEST' });
  const guestRead = await backendPlugin.handleRequest(req('GET', '/playbooks'), guestCtx);
  assert.equal(guestRead.status, 200);
  const guestWrite = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Guest Write', format: '5v5 flag', unit: 'OFFENSE' }),
    guestCtx
  );
  assert.equal(guestWrite.status, 403);

  // Archivierter Space blockiert auch SPACE_ADMIN mit 409 SPACE_ARCHIVED
  const archivedAdminCtx = makeCtx(db, {
    effectiveRole: 'SPACE_ADMIN',
    spaceStatus: 'ARCHIVED',
  });
  const archivedCreate = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Blocked', format: '5v5 flag', unit: 'OFFENSE' }),
    archivedAdminCtx
  );
  assert.equal(archivedCreate.status, 409);
  assert.equal(archivedCreate.body.code, 'SPACE_ARCHIVED');

  // Gesperrter Space (Checkout) blockiert auch SPACE_ADMIN mit 423 SPACE_LOCKED inkl. Lock-Metadaten
  const lockedAdminCtx = makeCtx(db, {
    effectiveRole: 'SPACE_ADMIN',
    spaceStatus: 'LOCKED',
    lockOwnerNode: 'camp-mirror-01',
    lockExpiresAt: '2026-12-31T20:00:00.000Z',
  });
  const lockedCreate = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Locked Write', format: '5v5 flag', unit: 'OFFENSE' }),
    lockedAdminCtx
  );
  assert.equal(lockedCreate.status, 423);
  assert.equal(lockedCreate.body.code, 'SPACE_LOCKED');
  assert.equal(lockedCreate.body.lockOwnerNode, 'camp-mirror-01');
  assert.equal(lockedCreate.body.lockExpiresAt, '2026-12-31T20:00:00.000Z');
});

test('Special Teams Playbook: Standard-Formationen, automatische Perspektive und 120-yd Feldansicht', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effectiveRole: 'STAFF' });

  const formsRes = await backendPlugin.handleRequest(req('GET', '/formations'), staffCtx);
  assert.equal(formsRes.status, 200);
  const stForms11 = formsRes.body.formations.filter(
    (f) => f.format === '11-man tackle' && f.side === 'special_teams'
  );
  assert.ok(stForms11.some((f) => f.name === 'Kickoff'));

  const pbRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', {
      name: 'Special Teams 2026',
      format: '11-man tackle',
      unit: 'SPECIAL_TEAMS',
      season: '2026',
    }),
    staffCtx
  );
  assert.equal(pbRes.status, 201);

  const playRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbRes.body.playbook.id}/plays`, {
      name: 'Kickoff Deep Middle',
      formationName: 'Kickoff',
      opposingFormation: 'Kickoff',
      playType: 'kickoff',
      ballHash: 'middle',
    }),
    staffCtx
  );
  assert.equal(playRes.status, 201);
  assert.equal(playRes.body.play.side, 'special_teams');
  assert.equal(playRes.body.play.diagram.primarySide, 'special_teams');
  assert.equal(playRes.body.play.diagram.fieldSpanYards, 120);
  assert.equal(playRes.body.play.diagram.losYardLine, 35);
  assert.equal(playRes.body.play.diagram.players.length, 22);
});

test('Formationen anlegen, visuell aktualisieren (PUT), Konfliktprüfung (409) und löschen', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effectiveRole: 'STAFF' });
  const memberCtx = makeCtx(db, { effectiveRole: 'MEMBER' });

  const createRes = await backendPlugin.handleRequest(
    req('POST', '/formations', {
      name: 'Bunch Wing Right',
      format: '5v5 flag',
      side: 'offense',
      players: [
        ['C', 0, 1],
        ['QB', 0, 4.5],
        ['X', -9, 1.5],
        ['Y', 7, 1.5],
        ['Z', 9.5, 2.5],
      ],
    }),
    staffCtx
  );
  assert.equal(createRes.status, 201);
  const formId = createRes.body.formation.id;
  assert.equal(createRes.body.formation.isBuiltIn, false);

  const createRes2 = await backendPlugin.handleRequest(
    req('POST', '/formations', {
      name: 'Trips Left Custom',
      format: '5v5 flag',
      side: 'offense',
      players: [
        ['C', 0, 1],
        ['QB', 0, 4.5],
        ['X', -10, 1.5],
        ['Y', -6, 2],
        ['Z', -3, 1.5],
      ],
    }),
    staffCtx
  );
  assert.equal(createRes2.status, 201);

  const updateRes = await backendPlugin.handleRequest(
    req('PUT', `/formations/${formId}`, {
      name: 'Bunch Wing Heavy',
      format: '5v5 flag',
      side: 'offense',
      players: [
        ['C', 0, 1],
        ['QB', 0, 5],
        ['X', -10, 1.5],
        ['Y', 6.5, 1.5],
        ['Z', 9, 3],
      ],
    }),
    staffCtx
  );
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.body.formation.id, formId);
  assert.equal(updateRes.body.formation.name, 'Bunch Wing Heavy');
  assert.equal(updateRes.body.formation.players[1][2], 5);

  const conflictRes = await backendPlugin.handleRequest(
    req('PUT', `/formations/${formId}`, {
      name: 'Trips Left Custom',
    }),
    staffCtx
  );
  assert.equal(conflictRes.status, 409);

  const builtinEdit = await backendPlugin.handleRequest(
    req('PUT', '/formations/builtin:5v5%20flag:offense:Spread%202x1', {
      name: 'Hacked',
    }),
    staffCtx
  );
  assert.equal(builtinEdit.status, 404);

  const memberEdit = await backendPlugin.handleRequest(
    req('PUT', `/formations/${formId}`, { name: 'Verboten' }),
    memberCtx
  );
  assert.equal(memberEdit.status, 403);

  const delRes = await backendPlugin.handleRequest(req('DELETE', `/formations/${formId}`), staffCtx);
  assert.equal(delRes.status, 200);
  const listRes = await backendPlugin.handleRequest(req('GET', '/formations'), staffCtx);
  assert.ok(!listRes.body.formations.some((f) => f.id === formId));
});

test('Multi-Scope (SDK v3.0): Persönlicher user-Workspace ohne Space, Isolation und Klonen nach Space (inkl. 403/423)', async () => {
  const db = createInMemoryPlaybookDb();

  const userCoachCtx = makeCtx(db, {
    scopeType: 'user',
    user: {
      uuid: 'user-coach',
      benutzername: 'coach.anna',
      vollerName: 'Anna Coach',
      email: 'anna@test.local',
      istSysadmin: false,
      preferredLocale: 'de',
      metadata: {},
      erstelltAm: '2026-01-01T00:00:00.000Z',
    },
    memberSpaces: [
      {
        spaceId: 'space-seniors',
        parentSpaceId: null,
        rootSpaceId: 'space-seniors',
        depth: 0,
        slug: 'seniors',
        name: 'Seniors',
        kind: 'team',
        accentColor: '#f59e0b',
        status: 'ACTIVE',
        effectiveRole: 'STAFF',
        tags: [],
      },
      {
        spaceId: 'space-readonly',
        parentSpaceId: null,
        rootSpaceId: 'space-readonly',
        depth: 0,
        slug: 'readonly',
        name: 'ReadOnly Space',
        kind: 'team',
        accentColor: '#f59e0b',
        status: 'ACTIVE',
        effectiveRole: 'MEMBER',
        tags: [],
      },
      {
        spaceId: 'space-locked',
        parentSpaceId: null,
        rootSpaceId: 'space-locked',
        depth: 0,
        slug: 'locked',
        name: 'Locked Space',
        kind: 'unit',
        accentColor: '#f59e0b',
        status: 'LOCKED',
        effectiveRole: 'SPACE_ADMIN',
        tags: [],
      },
    ],
  });

  const userReq = (method, path, body = undefined, query = {}) =>
    req(method, path, body, query, 'user');

  // 1. User darf ohne Space-Kontext Playbook, Custom-Formation & Play anlegen
  const wsRes = await backendPlugin.handleRequest(userReq('GET', '/workspaces'), userCoachCtx);
  assert.equal(wsRes.status, 200);
  assert.equal(wsRes.body.currentScope.scopeType, 'user');
  assert.ok(wsRes.body.workspaces.some((w) => w.scopeType === 'user' && w.canWrite));
  assert.ok(wsRes.body.workspaces.some((w) => w.scopeId === 'space-seniors' && w.canWrite));
  assert.ok(wsRes.body.workspaces.some((w) => w.scopeId === 'space-readonly' && !w.canWrite));
  assert.ok(wsRes.body.workspaces.some((w) => w.scopeId === 'space-locked' && !w.canWrite));

  const customFormRes = await backendPlugin.handleRequest(
    userReq('POST', '/formations', {
      name: 'Anna Stack Right',
      format: '5v5 flag',
      side: 'offense',
      players: [
        ['C', 0, 1],
        ['QB', 0, 4.5],
        ['X', -9, 1.5],
        ['Y', 7, 1.5],
        ['Z', 7, 3.5],
      ],
    }),
    userCoachCtx
  );
  assert.equal(customFormRes.status, 201);

  const pbRes = await backendPlugin.handleRequest(
    userReq('POST', '/playbooks', {
      name: 'Annas Flag Lab',
      format: '5v5 flag',
      unit: 'OFFENSE',
      season: '2026',
    }),
    userCoachCtx
  );
  assert.equal(pbRes.status, 201);
  assert.equal(pbRes.body.playbook.scopeType, 'user');
  assert.equal(pbRes.body.playbook.scopeId, 'user-coach');

  const playRes = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/plays`, {
      name: 'Stack Mesh',
      side: 'offense',
      formationName: 'Anna Stack Right',
      ballHash: 'middle',
    }),
    userCoachCtx
  );
  assert.equal(playRes.status, 201);

  // 2. Strikt isoliert vom Space-Scope
  const spaceSeniorsCtx = makeCtx(db, {
    spaceId: 'space-seniors',
    effectiveRole: 'STAFF',
  });
  const emptySpacePbs = await backendPlugin.handleRequest(req('GET', '/playbooks'), spaceSeniorsCtx);
  assert.equal(emptySpacePbs.body.playbooks.length, 0);

  // 3. Klonen user -> space (inkl. Play & referenzierter Custom-Formation)
  const cloneToSpace = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/clone`, {
      targetScopeType: 'space',
      targetScopeId: 'space-seniors',
      name: 'Seniors Flag Install',
    }),
    userCoachCtx
  );
  assert.equal(cloneToSpace.status, 201);
  assert.equal(cloneToSpace.body.clonedPlays, 1);
  assert.equal(cloneToSpace.body.clonedFormations, 1);
  assert.equal(cloneToSpace.body.playbook.scopeType, 'space');
  assert.equal(cloneToSpace.body.playbook.clonedFromId, pbRes.body.playbook.id);

  // Im Ziel-Space sichtbar inkl. geklonter Custom-Formation
  const spacePbs = await backendPlugin.handleRequest(req('GET', '/playbooks'), spaceSeniorsCtx);
  assert.equal(spacePbs.body.playbooks.length, 1);
  assert.equal(spacePbs.body.playbooks[0].name, 'Seniors Flag Install');
  const spaceForms = await backendPlugin.handleRequest(req('GET', '/formations'), spaceSeniorsCtx);
  assert.ok(spaceForms.body.formations.some((f) => f.name === 'Anna Stack Right' && !f.isBuiltIn));

  // 4. Unberechtigtes Klonen in MEMBER-Space (403), gesperrten Space (423) oder fremden User-Scope (403)
  const forbiddenSpaceClone = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/clone`, {
      targetScopeType: 'space',
      targetScopeId: 'space-readonly',
    }),
    userCoachCtx
  );
  assert.equal(forbiddenSpaceClone.status, 403);

  const lockedSpaceClone = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/clone`, {
      targetScopeType: 'space',
      targetScopeId: 'space-locked',
    }),
    userCoachCtx
  );
  assert.equal(lockedSpaceClone.status, 423);
  assert.equal(lockedSpaceClone.body.code, 'SPACE_LOCKED');

  const forbiddenUserClone = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/clone`, {
      targetScopeType: 'user',
      targetScopeId: 'other-user-uuid',
    }),
    userCoachCtx
  );
  assert.equal(forbiddenUserClone.status, 403);
});

test('Profil-Tab (/u/<username>): private, public_profile und shared_users werden strikt durchgesetzt', async () => {
  const db = createInMemoryPlaybookDb();

  const ownerUser = {
    uuid: 'user-owner',
    benutzername: 'coach.max',
    vollerName: 'Max Headcoach',
    email: 'max@test.local',
    istSysadmin: false,
    preferredLocale: 'de',
    metadata: {},
    erstelltAm: '2026-01-01T00:00:00.000Z',
  };
  const invitedUser = {
    ...ownerUser,
    uuid: 'user-friend',
    benutzername: 'qb.lukas',
    vollerName: 'Lukas QB',
  };
  const strangerUser = {
    ...ownerUser,
    uuid: 'user-stranger',
    benutzername: 'guest.bob',
    vollerName: 'Bob Guest',
  };

  const ownerCtx = makeCtx(db, {
    scopeType: 'user',
    user: ownerUser,
  });
  const uReq = (method, path, body = undefined) => req(method, path, body, {}, 'user');

  const pbPriv = await backendPlugin.handleRequest(
    uReq('POST', '/playbooks', { name: 'Geheim', format: '5v5 flag', unit: 'OFFENSE' }),
    ownerCtx
  );
  const pbPub = await backendPlugin.handleRequest(
    uReq('POST', '/playbooks', {
      name: 'Öffentliches Flag Buch',
      format: '5v5 flag',
      unit: 'OFFENSE',
      visibility: 'public_profile',
    }),
    ownerCtx
  );
  const pbShared = await backendPlugin.handleRequest(
    uReq('POST', '/playbooks', { name: 'QB Install', format: '5v5 flag', unit: 'OFFENSE' }),
    ownerCtx
  );
  const patchShared = await backendPlugin.handleRequest(
    uReq('PATCH', `/playbooks/${pbShared.body.playbook.id}`, {
      visibility: 'shared_users',
      sharedWith: ['@qb.lukas'],
    }),
    ownerCtx
  );
  assert.equal(patchShared.status, 200);
  assert.deepEqual(patchShared.body.playbook.sharedWith, ['qb.lukas']);

  const pubCtx = (viewer) => ({
    pluginId: 'playbook',
    manifest: backendPlugin.manifest,
    viewer,
    findUserByUsername: async (name) => (name === 'coach.max' ? ownerUser : null),
  });

  const anonList = await backendPlugin.handlePublicRequest(
    { method: 'GET', path: '/profile/coach.max/playbooks', query: {}, body: undefined },
    db,
    pubCtx(null)
  );
  assert.equal(anonList.status, 200);
  assert.deepEqual(
    anonList.body.playbooks.map((p) => p.name),
    ['Öffentliches Flag Buch']
  );
  assert.equal(anonList.body.playbooks[0].sharedWith, undefined);

  const strangerList = await backendPlugin.handlePublicRequest(
    { method: 'GET', path: '/profile/coach.max/playbooks', query: {}, body: undefined },
    db,
    pubCtx(strangerUser)
  );
  assert.equal(strangerList.body.playbooks.length, 1);

  const invitedList = await backendPlugin.handlePublicRequest(
    { method: 'GET', path: '/profile/coach.max/playbooks', query: {}, body: undefined },
    db,
    pubCtx(invitedUser)
  );
  assert.equal(invitedList.body.playbooks.length, 2);
  assert.ok(invitedList.body.playbooks.some((p) => p.name === 'QB Install'));
  assert.ok(!invitedList.body.playbooks.some((p) => p.name === 'Geheim'));
  assert.equal(invitedList.body.playbooks.find((p) => p.name === 'QB Install')?.sharedWith, undefined);

  const privateDirect = await backendPlugin.handlePublicRequest(
    {
      method: 'GET',
      path: `/profile/coach.max/playbooks/${pbPriv.body.playbook.id}/plays`,
      query: {},
      body: undefined,
    },
    db,
    pubCtx(invitedUser)
  );
  assert.equal(privateDirect.status, 404);

  const publicDirect = await backendPlugin.handlePublicRequest(
    {
      method: 'GET',
      path: `/profile/coach.max/playbooks/${pbPub.body.playbook.id}/plays`,
      query: {},
      body: undefined,
    },
    db,
    pubCtx(null)
  );
  assert.equal(publicDirect.status, 200);
  assert.equal(publicDirect.body.playbook.id, pbPub.body.playbook.id);
});

test('GitHub-Sync & Public Base-Plays: RBAC, Token-Schutz, Public-Import, Push & Pull (SDK v3.0 Space)', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effectiveRole: 'STAFF' });
  const memberCtx = makeCtx(db, { effectiveRole: 'MEMBER' });
  const archivedCtx = makeCtx(db, { effectiveRole: 'SPACE_ADMIN', spaceStatus: 'ARCHIVED' });
  const lockedCtx = makeCtx(db, { effectiveRole: 'SPACE_ADMIN', spaceStatus: 'LOCKED' });

  const memberPut = await backendPlugin.handleRequest(
    req('PUT', '/github/config', { repoInput: 'moritztw/team-plays', token: 'github_pat_secret_123456' }),
    memberCtx
  );
  assert.equal(memberPut.status, 403);

  const archivedPut = await backendPlugin.handleRequest(
    req('PUT', '/github/config', { repoInput: 'moritztw/team-plays', token: 'github_pat_secret_123456' }),
    archivedCtx
  );
  assert.equal(archivedPut.status, 409);

  const lockedPut = await backendPlugin.handleRequest(
    req('PUT', '/github/config', { repoInput: 'moritztw/team-plays', token: 'github_pat_secret_123456' }),
    lockedCtx
  );
  assert.equal(lockedPut.status, 423);

  const saveCfg = await backendPlugin.handleRequest(
    req('PUT', '/github/config', {
      repoInput: 'https://github.com/moritztw/team-plays',
      branch: 'main',
      token: 'github_pat_secret_123456',
      autoSync: true,
    }),
    staffCtx
  );
  assert.equal(saveCfg.status, 200);
  assert.equal(saveCfg.body.config.configured, true);
  assert.equal(saveCfg.body.config.owner, 'moritztw');
  assert.equal(saveCfg.body.config.repo, 'team-plays');
  assert.equal(saveCfg.body.config.hasToken, true);
  assert.equal(saveCfg.body.config.tokenHint, 'gith…3456');
  assert.equal(JSON.stringify(saveCfg.body).includes('github_pat_secret_123456'), false);

  const originalFetch = globalThis.fetch;
  const sampleFormJson = JSON.stringify({
    schema: 'sidelineos-formation/v1',
    name: 'Trips Right Imported',
    format: '5v5 flag',
    side: 'offense',
    players: [
      ['C', 0, 1],
      ['QB', 0, 4.5],
      ['X', -9, 1.5],
      ['Y', 5, 1.5],
      ['Z', 9.5, 2],
    ],
  });
  const samplePlayMd = [
    '---',
    'schema: sidelineos-play/v1',
    'id: pl_base_flag_1',
    'name: "Flag Quick Slant"',
    'season: "2026"',
    'format: 5v5 flag',
    'side: offense',
    'formation: "Trips Right Imported"',
    'play_type: pass',
    'ball_hash: middle',
    'tags: [base, quick-game]',
    '---',
    '',
    '# Flag Quick Slant',
    '',
    '## Coaching Notes',
    'Schneller 3-Step-Read auf X.',
    '',
    '```play-diagram',
    JSON.stringify({
      format: '5v5 flag',
      primarySide: 'offense',
      ballHash: 'middle',
      players: [
        { id: 'o1', side: 'offense', label: 'C', assignmentKey: 'C', x: 0, y: 1 },
        { id: 'o2', side: 'offense', label: 'QB', assignmentKey: 'QB', x: 0, y: 4.5 },
        { id: 'o3', side: 'offense', label: 'X', assignmentKey: 'X', x: -9, y: 1.5 },
        { id: 'o4', side: 'offense', label: 'Y', assignmentKey: 'Y', x: 5, y: 1.5 },
        { id: 'o5', side: 'offense', label: 'Z', assignmentKey: 'Z', x: 9.5, y: 2 },
      ],
    }),
    '```',
  ].join('\n');

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith('/catalog.json')) {
      return new Response(
        JSON.stringify({
          schemaVersion: 1,
          formations: [
            {
              id: 'f-trips',
              name: 'Trips Right Imported',
              format: '5v5 flag',
              side: 'offense',
              path: 'formations/5v5-flag/offense/trips-right.formation.json',
            },
          ],
          plays: [
            {
              id: 'p-slant',
              name: 'Flag Quick Slant',
              format: '5v5 flag',
              side: 'offense',
              path: 'plays/5v5-flag/offense/flag-quick-slant.play.md',
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (u.endsWith('/trips-right.formation.json')) {
      return new Response(sampleFormJson, { status: 200 });
    }
    if (u.endsWith('/flag-quick-slant.play.md')) {
      return new Response(samplePlayMd, { status: 200 });
    }
    if (u.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'head-sha-1' } }), { status: 200 });
    }
    if (u.endsWith('/git/commits/head-sha-1')) {
      return new Response(JSON.stringify({ tree: { sha: 'tree-sha-1' } }), { status: 200 });
    }
    if (u.includes('/git/trees/tree-sha-1')) {
      return new Response(JSON.stringify({ tree: [] }), { status: 200 });
    }
    if (u.endsWith('/git/trees') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          sha: 'tree-sha-2',
          tree: body.tree.map((t, idx) => ({ path: t.path, sha: `blob-${idx + 1}` })),
        }),
        { status: 201 }
      );
    }
    if (u.endsWith('/git/commits') && init?.method === 'POST') {
      return new Response(JSON.stringify({ sha: 'commit-sha-2' }), { status: 201 });
    }
    if (u.endsWith('/git/refs/heads/main') && init?.method === 'PATCH') {
      return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200 });
    }
    return new Response('Not Found', { status: 404 });
  };

  try {
    const browseRes = await backendPlugin.handleRequest(
      req('GET', '/github/public/browse', undefined, { refresh: '1' }),
      staffCtx
    );
    assert.equal(browseRes.status, 200);
    assert.equal(browseRes.body.source, 'catalog');
    assert.equal(browseRes.body.entries.length, 2);

    const importRes = await backendPlugin.handleRequest(
      req('POST', '/github/public/import', {
        items: [
          { kind: 'formation', path: 'formations/5v5-flag/offense/trips-right.formation.json' },
          { kind: 'play', path: 'plays/5v5-flag/offense/flag-quick-slant.play.md' },
        ],
      }),
      staffCtx
    );
    assert.equal(importRes.status, 200);
    assert.equal(importRes.body.importedFormations, 1);
    assert.equal(importRes.body.importedPlays, 1);

    const statusRes = await backendPlugin.handleRequest(req('GET', '/github/status'), staffCtx);
    assert.equal(statusRes.status, 200);
    assert.ok(statusRes.body.plan.toPush.length >= 2);

    const pushRes = await backendPlugin.handleRequest(
      req('POST', '/github/push', { message: 'feat: initial playbook push' }),
      staffCtx
    );
    assert.equal(pushRes.status, 200);
    assert.equal(pushRes.body.commitSha, 'commit-sha-2');
    assert.ok(pushRes.body.pushed >= 2);

    const delCfg = await backendPlugin.handleRequest(req('DELETE', '/github/config'), staffCtx);
    assert.equal(delCfg.status, 200);
    const afterDel = await backendPlugin.handleRequest(req('GET', '/github/config'), staffCtx);
    assert.equal(afterDel.body.config.configured, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Paket 4: Multi-Sport-Bücher (Drillbook & Fußball-Taktikbuch), Equipment-Boards, Surface-Wechsel & Klonen', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effectiveRole: 'STAFF' });

  // 1. Drillbook erstellen (bookType: drillbook, sport: universal, defaultSurface: drill-grid)
  const drillBookRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', {
      name: 'Agility Drillbook',
      bookType: 'drillbook',
      sport: 'universal',
      defaultSurface: 'drill-grid',
      season: '2026',
    }),
    staffCtx
  );
  assert.equal(drillBookRes.status, 201);
  assert.equal(drillBookRes.body.playbook.bookType, 'drillbook');
  assert.equal(drillBookRes.body.playbook.sport, 'universal');
  assert.equal(drillBookRes.body.playbook.defaultSurface, 'drill-grid');

  // 2. Drill-Board anlegen -> initialisiert automatisch Drill-Raster, Starter-Hütchen & Drill-Blöcke
  const drillPlayRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${drillBookRes.body.playbook.id}/plays`, {
      name: '3-Cone Shuttle',
      formationName: 'Footwork',
      ballHash: 'middle',
    }),
    staffCtx
  );
  assert.equal(drillPlayRes.status, 201);
  assert.equal(drillPlayRes.body.play.surfaceId, 'drill-grid');
  assert.equal(drillPlayRes.body.play.diagram.surfaceId, 'drill-grid');
  assert.ok((drillPlayRes.body.play.diagram.annotations?.length ?? 0) >= 3);
  assert.ok(drillPlayRes.body.play.blocks?.some((b) => b.kind === 'checklist'));

  // 3. Fußball-Taktikbuch erstellen & 4-3-3-Board anlegen
  const soccerBookRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', {
      name: 'Herren Taktik 2026',
      bookType: 'tactics',
      sport: 'soccer',
      defaultSurface: 'soccer-full',
      season: '2026',
    }),
    staffCtx
  );
  assert.equal(soccerBookRes.status, 201);
  assert.equal(soccerBookRes.body.playbook.bookType, 'tactics');
  assert.equal(soccerBookRes.body.playbook.sport, 'soccer');
  assert.equal(soccerBookRes.body.playbook.defaultSurface, 'soccer-full');

  const soccerPlayRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${soccerBookRes.body.playbook.id}/plays`, {
      name: 'Gegenpressing 4-3-3',
      formationName: '4-3-3 (11v11)',
      surfaceId: 'soccer-full',
    }),
    staffCtx
  );
  assert.equal(soccerPlayRes.status, 201);
  assert.equal(soccerPlayRes.body.play.surfaceId, 'soccer-full');
  assert.equal(soccerPlayRes.body.play.diagram.players.length, 11);

  // 4. Surface im Editor auf soccer-half wechseln + Equipment (ball + goal) speichern
  const updatedSoccer = await backendPlugin.handleRequest(
    req('PUT', `/plays/${soccerPlayRes.body.play.id}`, {
      name: 'Gegenpressing Halbfeld',
      formationName: '4-3-3 (11v11)',
      ballHash: 'middle',
      surfaceId: 'soccer-half',
      diagram: {
        ...soccerPlayRes.body.play.diagram,
        surfaceId: 'soccer-half',
        annotations: [
          { id: 'eq_ball', kind: 'equipment', equipment: 'ball', x: 0, y: 2 },
          { id: 'eq_goal', kind: 'equipment', equipment: 'goal', x: 0, y: -15 },
        ],
      },
      assignments: soccerPlayRes.body.play.assignments,
      blocks: soccerPlayRes.body.play.blocks,
    }),
    staffCtx
  );
  assert.equal(updatedSoccer.status, 200);
  assert.equal(updatedSoccer.body.play.surfaceId, 'soccer-half');
  assert.equal(updatedSoccer.body.play.diagram.surfaceId, 'soccer-half');
  assert.equal(updatedSoccer.body.play.diagram.annotations?.length, 2);

  // 5. Klonen übernimmt bookType, sport & defaultSurface
  const cloneRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${soccerBookRes.body.playbook.id}/clone`, {
      targetScopeType: 'space',
      targetScopeId: staffCtx.space.id,
      name: 'Kopie Taktik',
    }),
    staffCtx
  );
  assert.equal(cloneRes.status, 201);
  assert.equal(cloneRes.body.playbook.bookType, 'tactics');
  assert.equal(cloneRes.body.playbook.sport, 'soccer');
  assert.equal(cloneRes.body.playbook.defaultSurface, 'soccer-full');
  assert.equal(cloneRes.body.clonedPlays, 1);
});

test('SDK v3.0 Entity-, Preset- & Embed-System: listPickableEntities, resolveEntities, Presets, exportEntityData, searchEntities, ctx.grants & ctx.metrics', async () => {
  const db = createInMemoryPlaybookDb();

  // Mock für ctx.grants und non-blocking ctx.metrics (inkl. Fehlerfall)
  const grantStore = [];
  const metricCalls = [];
  const grantsMock = {
    async grant(input) {
      grantStore.push({
        id: `gr_${grantStore.length + 1}`,
        pluginId: 'playbook',
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        ownerPrincipal: 'user:user-1',
        granteePrincipal: input.grantee,
        permission: input.permission ?? 'read',
        grantedBy: 'user-1',
        expiresAt: input.expiresAt ?? null,
        createdAt: new Date().toISOString(),
      });
      return grantStore[grantStore.length - 1];
    },
    async revoke(input) {
      const idx = grantStore.findIndex(
        (g) =>
          g.resourceType === input.resourceType &&
          g.resourceId === input.resourceId &&
          g.granteePrincipal === input.grantee
      );
      if (idx >= 0) {
        grantStore.splice(idx, 1);
        return true;
      }
      return false;
    },
    async listForResource(resourceType, resourceId) {
      return grantStore.filter(
        (g) => g.resourceType === resourceType && g.resourceId === resourceId
      );
    },
    async listAccessibleForCurrentUser() {
      return [];
    },
    async canCurrentUserAccess() {
      return false;
    },
  };
  const metricsMock = {
    async increment(key, amount = 1) {
      metricCalls.push({ key, amount });
      // Absichtlicher Reject auf einem Key darf Request niemals abbrechen
      if (key === 'play.saved') {
        throw new Error('Metrics backend offline');
      }
    },
  };

  const staffCtx = makeCtx(db, {
    effectiveRole: 'STAFF',
    grants: grantsMock,
    metrics: metricsMock,
  });

  // 1. Buch & zwei Boards anlegen
  const pbRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', {
      name: 'Gameplan Week 3',
      bookType: 'playbook',
      sport: 'football',
      format: '11-man tackle',
      unit: 'OFFENSE',
      season: '2026',
    }),
    staffCtx
  );
  assert.equal(pbRes.status, 201);
  const pbId = pbRes.body.playbook.id;

  const p1Res = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/plays`, {
      name: 'Mesh Rail Right',
      side: 'offense',
      formationName: 'Spread 2x2',
      ballHash: 'middle',
      tags: ['3rd-down', 'redzone'],
    }),
    staffCtx
  );
  const p2Res = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/plays`, {
      name: 'Power Counter Weak',
      side: 'offense',
      formationName: 'I-Form',
      ballHash: 'middle',
      tags: ['run'],
    }),
    staffCtx
  );
  assert.equal(p1Res.status, 201);
  assert.equal(p2Res.status, 201);
  const play1Id = p1Res.body.play.id;
  const play2Id = p2Res.body.play.id;

  // 2. listPickableEntities: leere Query liefert aktuellste Items, Filter nach entityType & Unit-Tags
  const pickAll = await backendPlugin.listPickableEntities({ query: '', limit: 20 }, staffCtx);
  assert.ok(pickAll.some((i) => i.entityType === 'playbook' && i.id === pbId));
  assert.ok(pickAll.some((i) => i.entityType === 'play' && i.id === play1Id));
  assert.ok(pickAll.some((i) => i.entityType === 'play' && i.id === play2Id));
  const pickPlayOnly = await backendPlugin.listPickableEntities(
    { query: 'Mesh', entityType: 'play', limit: 10 },
    staffCtx
  );
  assert.equal(pickPlayOnly.length, 1);
  assert.equal(pickPlayOnly[0].uri, `sideline://playbook/play/${play1Id}`);

  // Unit-Filter: DEFENSE-MEMBER sieht OFFENSE-Entities nicht im Picker
  const defMemberCtx = makeCtx(db, {
    userUuid: 'u-defense-1',
    username: 'lb.marco',
    effectiveRole: 'MEMBER',
    userTags: ['DEFENSE'],
  });
  const pickDefMember = await backendPlugin.listPickableEntities({ query: '', limit: 20 }, defMemberCtx);
  assert.equal(
    pickDefMember.some((i) => i.id === pbId || i.id === play1Id),
    false
  );

  // 3. resolveEntities: Batch-Auflösung, Mobile-SummaryFields, Zero-Leak FORBIDDEN & NOT_FOUND
  const resolvedStaff = await backendPlugin.resolveEntities(
    {
      requests: [
        { uri: `sideline://playbook/play/${play1Id}`, entityType: 'play', id: play1Id },
        { uri: `sideline://playbook/playbook/${pbId}`, entityType: 'playbook', id: pbId },
        { uri: 'sideline://playbook/play/does-not-exist', entityType: 'play', id: 'does-not-exist' },
      ],
    },
    staffCtx
  );
  assert.equal(resolvedStaff.length, 3);
  assert.equal(resolvedStaff[0].accessible, true);
  assert.equal(resolvedStaff[0].title, 'Mesh Rail Right');
  assert.ok(Array.isArray(resolvedStaff[0].summaryFields) && resolvedStaff[0].summaryFields.length >= 3);
  assert.equal(resolvedStaff[1].accessible, true);
  assert.equal(resolvedStaff[1].title, 'Gameplan Week 3');
  assert.equal(resolvedStaff[2].accessible, false);
  assert.equal(resolvedStaff[2].unavailableReason, 'NOT_FOUND');

  // Zero-Leak-Prüfung: DEFENSE-MEMBER darf Titel/Metadaten des OFFENSE-Plays niemals sehen
  const resolvedForbidden = await backendPlugin.resolveEntities(
    {
      requests: [
        { uri: `sideline://playbook/play/${play1Id}`, entityType: 'play', id: play1Id },
        { uri: `sideline://playbook/playbook/${pbId}`, entityType: 'playbook', id: pbId },
      ],
    },
    defMemberCtx
  );
  for (const item of resolvedForbidden) {
    assert.equal(item.accessible, false);
    assert.equal(item.title, 'Geschützter Inhalt');
    assert.equal(item.unavailableReason, 'FORBIDDEN');
    assert.equal(item.subtitle, undefined);
    assert.equal(item.summaryFields, undefined);
  }

  // 4. Presets: `latest-play` & `last-viewed-play` inkl. Datenschutzregel (`viewer`-only)
  const latestSpaceRes = await backendPlugin.resolveEntities(
    {
      requests: [
        {
          uri: 'sideline://playbook/preset/latest-play',
          entityType: 'preset',
          id: 'latest-play',
          subjectMode: 'space',
        },
      ],
    },
    staffCtx
  );
  assert.equal(latestSpaceRes[0].accessible, true);
  assert.ok(latestSpaceRes[0].resolvedTargetUri?.startsWith('sideline://playbook/play/'));

  // Offense-MEMBER protokolliert Play-Ansicht (darf auch ohne Schreibrecht!)
  const offMemberCtx = makeCtx(db, {
    userUuid: 'u-offense-1',
    username: 'wr.tim',
    effectiveRole: 'MEMBER',
    userTags: ['OFFENSE'],
  });
  const viewRes = await backendPlugin.handleRequest(
    req('POST', `/plays/${play1Id}/view`),
    offMemberCtx
  );
  assert.equal(viewRes.status, 200);

  const ownLastViewed = await backendPlugin.resolveEntities(
    {
      requests: [
        {
          uri: 'sideline://playbook/preset/last-viewed-play',
          entityType: 'preset',
          id: 'last-viewed-play',
          subjectMode: 'viewer',
        },
      ],
    },
    offMemberCtx
  );
  assert.equal(ownLastViewed[0].accessible, true);
  assert.equal(ownLastViewed[0].title, 'Mesh Rail Right');
  assert.equal(ownLastViewed[0].subjectMode, 'viewer');

  // Datenschutz-Pflicht: Admin darf fremde View-Historie auch bei manipuliertem `member`-Kontext NICHT sehen!
  const snoopingAdmin = await backendPlugin.resolveEntities(
    {
      requests: [
        {
          uri: 'sideline://playbook/preset/last-viewed-play',
          entityType: 'preset',
          id: 'last-viewed-play',
          subjectMode: 'member',
          subjectUserUuid: 'u-offense-1',
        },
      ],
    },
    staffCtx
  );
  assert.equal(snoopingAdmin[0].subjectMode, 'viewer');
  assert.equal(snoopingAdmin[0].resolvedTargetUri, undefined);

  // 5. GET /entities/embed-data & GET /plays/:id
  const embedRes = await backendPlugin.handleRequest(
    req('GET', '/entities/embed-data', undefined, {
      uri: `sideline://playbook/playbook/${pbId}`,
    }),
    staffCtx
  );
  assert.equal(embedRes.status, 200);
  assert.equal(embedRes.body.kind, 'playbook');
  assert.equal(embedRes.body.accessible, true);
  assert.equal(embedRes.body.plays.length, 2);

  const embedForbidden = await backendPlugin.handleRequest(
    req('GET', '/entities/embed-data', undefined, {
      uri: `sideline://playbook/play/${play1Id}`,
    }),
    defMemberCtx
  );
  assert.equal(embedForbidden.status, 200);
  assert.equal(embedForbidden.body.accessible, false);
  assert.equal(embedForbidden.body.unavailableReason, 'FORBIDDEN');
  assert.equal(embedForbidden.body.play, undefined);

  const getPlayRes = await backendPlugin.handleRequest(req('GET', `/plays/${play1Id}`), offMemberCtx);
  assert.equal(getPlayRes.status, 200);
  assert.equal(getPlayRes.body.play.id, play1Id);

  // 6. exportEntityData (`sideline.play-diagram.v1` & `sideline.playbook-summary.v1`)
  const playExport = await backendPlugin.exportEntityData(
    {
      uri: `sideline://playbook/play/${play1Id}`,
      entityType: 'play',
      id: play1Id,
      schema: 'sideline.play-diagram.v1',
    },
    staffCtx
  );
  assert.equal(playExport.schema, 'sideline.play-diagram.v1');
  assert.equal(playExport.name, 'Mesh Rail Right');

  const pbExport = await backendPlugin.exportEntityData(
    {
      uri: `sideline://playbook/playbook/${pbId}`,
      entityType: 'playbook',
      id: pbId,
      schema: 'sideline.playbook-summary.v1',
    },
    staffCtx
  );
  assert.equal(pbExport.schema, 'sideline.playbook-summary.v1');
  assert.equal(pbExport.playCount, 2);

  const forbiddenExport = await backendPlugin.exportEntityData(
    {
      uri: `sideline://playbook/play/${play1Id}`,
      entityType: 'play',
      id: play1Id,
      schema: 'sideline.play-diagram.v1',
    },
    defMemberCtx
  );
  assert.equal(forbiddenExport, null);

  // 7. Failing Metric auf PUT blockiert Speicherung nicht
  const renamePlay = await backendPlugin.handleRequest(
    req('PUT', `/plays/${play1Id}`, {
      name: 'Mesh Rail Special',
      formationName: 'Spread 2x2',
      ballHash: 'middle',
      tags: ['3rd-down'],
      diagram: p1Res.body.play.diagram,
      notes: 'Read Y to RB',
      assignments: p1Res.body.play.assignments,
    }),
    staffCtx
  );
  assert.equal(renamePlay.status, 200);

  // 8. ctx.grants Sync bei persönlichem Playbook (create -> patch shared_users -> revoke -> delete)
  const userCtx = makeCtx(db, {
    scopeType: 'user',
    grants: grantsMock,
    metrics: metricsMock,
  });
  const personalPb = await backendPlugin.handleRequest(
    req('POST', '/playbooks', {
      name: 'Coach Private Vault',
      format: '11-man tackle',
      unit: 'OFFENSE',
      season: '2026',
      visibility: 'shared_users',
      sharedWith: ['coach.anna', 'qb.lukas'],
    }),
    userCtx
  );
  assert.equal(personalPb.status, 201);
  const personalPbId = personalPb.body.playbook.id;
  assert.deepEqual(
    grantStore
      .filter((g) => g.resourceId === personalPbId)
      .map((g) => g.granteePrincipal)
      .sort(),
    ['user:coach.anna', 'user:qb.lukas']
  );

  await backendPlugin.handleRequest(
    req('PATCH', `/playbooks/${personalPbId}`, {
      visibility: 'shared_users',
      sharedWith: ['coach.anna'],
    }),
    userCtx
  );
  assert.deepEqual(
    grantStore.filter((g) => g.resourceId === personalPbId).map((g) => g.granteePrincipal),
    ['user:coach.anna']
  );

  // 9. Global ⌘K searchEntities über persönlichen Bereich + Spaces (kanonisch `playbook:playbook`)
  const staffSearch = await backendPlugin.searchEntities('Vault', {
    ...staffCtx,
    memberSpaces: [
      {
        spaceId: staffCtx.space.id,
        parentSpaceId: null,
        rootSpaceId: staffCtx.space.id,
        depth: 0,
        name: staffCtx.space.name,
        slug: staffCtx.space.slug,
        kind: 'team',
        accentColor: '#f59e0b',
        effectiveRole: 'STAFF',
        tags: [],
        status: 'ACTIVE',
      },
    ],
  });
  assert.ok(
    staffSearch.some((r) => r.id === personalPbId && r.entityType === 'playbook:playbook')
  );

  const staffMeshSearch = await backendPlugin.searchEntities('Mesh', staffCtx);
  assert.ok(staffMeshSearch.some((r) => r.entityType === 'playbook:play'));

  const defMemberMeshSearch = await backendPlugin.searchEntities('Mesh', defMemberCtx);
  assert.equal(
    defMemberMeshSearch.some((r) => r.title.toLowerCase().includes('mesh')),
    false
  );

  // Playbook löschen räumt Grants auf
  await backendPlugin.handleRequest(req('DELETE', `/playbooks/${personalPbId}`), userCtx);
  assert.equal(grantStore.filter((g) => g.resourceId === personalPbId).length, 0);

  // Metriken wurden non-blocking emittiert
  assert.ok(metricCalls.some((m) => m.key === 'playbook.created'));
  assert.ok(metricCalls.some((m) => m.key === 'play.created'));
  assert.ok(metricCalls.some((m) => m.key === 'play.saved'));
});


