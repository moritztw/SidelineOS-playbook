import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInMemoryPlaybookDb,
  createInMemoryStorageScope,
} from '../src/preview/inMemoryDb.ts';
import backendPlugin from '../src/server.ts';

function makeCtx(db, overrides = {}) {
  const teamId = overrides.teamId ?? 'team-a';
  return {
    pluginId: 'playbook',
    manifest: backendPlugin.manifest,
    db,
    ...(overrides.storage ? { storage: overrides.storage } : {}),
    user: {
      uuid: 'user-1',
      benutzername: 'coach',
      vollerName: 'Coach Test',
      email: 'coach@test.local',
      istSysadmin: false,
      erstelltAm: '2026-01-01T00:00:00.000Z',
    },
    locale: 'de',
    club: {
      id: 'club-1',
      slug: 'club-1',
      name: 'Test Club',
    },
    team: {
      id: teamId,
      clubId: 'club-1',
      name: 'Team A',
      kurzname: 'TMA',
      status: overrides.isReadOnly ? 'ARCHIVED' : 'ACTIVE',
      aktivierteModule: ['playbook'],
    },
    isReadOnly: Boolean(overrides.isReadOnly),
    clubRolle: overrides.clubRolle ?? 'CLUB_MEMBER',
    effektiveTeamRolle: overrides.effektiveTeamRolle ?? 'STAFF',
    userGroups: overrides.userGroups ?? [],
    hasPermission: (p) => backendPlugin.manifest.permissions.includes(p),
    hasApprovedCapability: () => false,
  };
}

function req(method, path, body = undefined, query = {}) {
  return { method, path, scope: 'team', params: { teamId: 'team-a' }, query, body };
}

test('STAFF kann Playbook & Play erstellen, spiegeln, als .play.md in Storage syncen, importieren und löschen', async () => {
  const db = createInMemoryPlaybookDb();
  const storageHandle = createInMemoryStorageScope('teams/team-a/playbook');
  const staffCtx = makeCtx(db, { effektiveTeamRolle: 'STAFF', storage: storageHandle.scope });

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

  // Hybrid Storage Upload-Flow (Presign -> PUT -> Confirm)
  const presignRes = await backendPlugin.handleRequest(
    req('POST', `/plays/${play.id}/storage/presign-upload`, {}),
    staffCtx
  );
  assert.equal(presignRes.status, 200);
  assert.equal(presignRes.body.available, true);
  assert.ok(presignRes.body.uploadUrl);
  assert.match(presignRes.body.markdown, /schema: sidelineos-play\/v1/);

  const putRes = storageHandle.handleSignedFetch(presignRes.body.uploadUrl, {
    method: 'PUT',
    body: presignRes.body.markdown,
  });
  assert.equal(putRes?.status, 200);
  assert.equal(storageHandle.objects.size, 1);

  const confirmRes = await backendPlugin.handleRequest(
    req('POST', `/plays/${play.id}/storage/confirm`, {
      storageKey: presignRes.body.storageKey,
      contentSha256: presignRes.body.contentSha256,
    }),
    staffCtx
  );
  assert.equal(confirmRes.status, 200);
  assert.ok(confirmRes.body.play.storageSyncedAt);

  // Datei abrufen (inkl. Signed Download-URL)
  const fileRes = await backendPlugin.handleRequest(req('GET', `/plays/${play.id}/file`), staffCtx);
  assert.equal(fileRes.status, 200);
  assert.ok(fileRes.body.downloadUrl);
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

  // Löschen räumt auch Storage-Objekt auf
  const delRes = await backendPlugin.handleRequest(req('DELETE', `/plays/${play.id}`), staffCtx);
  assert.equal(delRes.status, 200);
  assert.equal(storageHandle.objects.size, 0);

  // Export & Multi-Tenant-Isolation (Team B)
  const exportRes = await backendPlugin.handleRequest(
    req('GET', `/playbooks/${pbId}/export`),
    staffCtx
  );
  assert.equal(exportRes.status, 200);
  assert.equal(exportRes.body.bundle.plays.length, 2);

  const teamBCtx = makeCtx(db, { teamId: 'team-b', effektiveTeamRolle: 'TEAM_ADMIN' });
  const importRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks/import', {
      rawJson: JSON.stringify(exportRes.body.bundle),
      season: '2026',
    }),
    teamBCtx
  );
  assert.equal(importRes.status, 201);
  assert.equal(importRes.body.importedPlays, 2);

  const crossDelete = await backendPlugin.handleRequest(
    req('DELETE', `/playbooks/${pbId}`),
    teamBCtx
  );
  assert.equal(crossDelete.status, 404);
});

test('Graceful Degradation: Playbook funktioniert ohne konfigurierten Storage-Provider', async () => {
  const db = createInMemoryPlaybookDb();
  const noStorageCtx = makeCtx(db, { effektiveTeamRolle: 'STAFF' });

  const pbRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'No Storage PB', format: '5v5 flag', unit: 'OFFENSE' }),
    noStorageCtx
  );
  assert.equal(pbRes.status, 201);
  const playRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbRes.body.playbook.id}/plays`, {
      name: 'Quick Slants',
      side: 'offense',
      formationName: 'Spread 2x1',
    }),
    noStorageCtx
  );
  assert.equal(playRes.status, 201);

  const presignRes = await backendPlugin.handleRequest(
    req('POST', `/plays/${playRes.body.play.id}/storage/presign-upload`, {}),
    noStorageCtx
  );
  assert.equal(presignRes.status, 200);
  assert.equal(presignRes.body.available, false);
  assert.match(presignRes.body.markdown, /# Quick Slants/);
});

test('SDK v2.0 RBAC: MEMBER ist schreibgeschützt (403), userGroups filtert Units und archivierte Teams liefern 409', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effektiveTeamRolle: 'STAFF' });

  await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Offense Book', format: '9-man tackle', unit: 'OFFENSE' }),
    staffCtx
  );
  await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Defense Book', format: '9-man tackle', unit: 'DEFENSE' }),
    staffCtx
  );

  // MEMBER mit Gruppe "Offense" sieht nur Offense
  const memberOffCtx = makeCtx(db, {
    effektiveTeamRolle: 'MEMBER',
    userGroups: ['Offense'],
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

  // Archiviertes Team blockiert auch TEAM_ADMIN mit 409 TEAM_ARCHIVED_READ_ONLY
  const archivedAdminCtx = makeCtx(db, {
    effektiveTeamRolle: 'TEAM_ADMIN',
    isReadOnly: true,
  });
  const archivedCreate = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Blocked', format: '5v5 flag', unit: 'OFFENSE' }),
    archivedAdminCtx
  );
  assert.equal(archivedCreate.status, 409);
  assert.equal(archivedCreate.body.code, 'TEAM_ARCHIVED_READ_ONLY');
});

test('Special Teams Playbook: Standard-Formationen, automatische Perspektive und 65-yd Feldansicht (Issues #20 & #21)', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effektiveTeamRolle: 'STAFF' });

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

test('Formationen anlegen, visuell aktualisieren (PUT), Konfliktprüfung (409) und löschen (Issue #22)', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effektiveTeamRolle: 'STAFF' });
  const memberCtx = makeCtx(db, { effektiveTeamRolle: 'MEMBER' });

  // 1. Neue eigene Formation anlegen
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

  // 2. Zweite Formation anlegen (für Konflikt-Test)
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

  // 3. Bestehende Formation per PUT bearbeiten (Name & Spielerkoordinaten)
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

  // 4. Umbenennung auf bereits existierenden Namen -> 409 Conflict
  const conflictRes = await backendPlugin.handleRequest(
    req('PUT', `/formations/${formId}`, {
      name: 'Trips Left Custom',
    }),
    staffCtx
  );
  assert.equal(conflictRes.status, 409);

  // 5. Built-in-Formation kann nicht direkt überschrieben werden -> 404
  const builtinEdit = await backendPlugin.handleRequest(
    req('PUT', '/formations/builtin:5v5%20flag:offense:Spread%202x1', {
      name: 'Hacked',
    }),
    staffCtx
  );
  assert.equal(builtinEdit.status, 404);

  // 6. MEMBER darf nicht editieren (403)
  const memberEdit = await backendPlugin.handleRequest(
    req('PUT', `/formations/${formId}`, { name: 'Verboten' }),
    memberCtx
  );
  assert.equal(memberEdit.status, 403);

  // 7. Löschen entfernt eigene Formation aus GET /formations
  const delRes = await backendPlugin.handleRequest(req('DELETE', `/formations/${formId}`), staffCtx);
  assert.equal(delRes.status, 200);
  const listRes = await backendPlugin.handleRequest(req('GET', '/formations'), staffCtx);
  assert.ok(!listRes.body.formations.some((f) => f.id === formId));
});

test('Multi-Scope: Persönlicher user-Workspace ohne Team, Isolation und Klonen zwischen Workspaces (Issue #17)', async () => {
  const db = createInMemoryPlaybookDb();

  const userCoachCtx = {
    ...makeCtx(db),
    activeScope: { type: 'user', id: 'user-coach' },
    accessibleTeams: [
      { id: 'team-seniors', name: 'Seniors', rolle: 'STAFF', status: 'ACTIVE' },
      { id: 'team-readonly', name: 'ReadOnly Team', rolle: 'MEMBER', status: 'ACTIVE' },
    ],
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
    club: null,
    team: null,
    clubRolle: null,
    effektiveTeamRolle: null,
  };

  const userReq = (method, path, body = undefined, query = {}) => ({
    method,
    path,
    scope: 'user',
    params: { userId: 'user-coach' },
    query,
    body,
  });

  // 1. User darf ohne Team-Kontext Playbook, Custom-Formation & Play anlegen
  const wsRes = await backendPlugin.handleRequest(userReq('GET', '/workspaces'), userCoachCtx);
  assert.equal(wsRes.status, 200);
  assert.equal(wsRes.body.currentScope.scopeType, 'user');
  assert.ok(wsRes.body.workspaces.some((w) => w.scopeType === 'user' && w.canWrite));
  assert.ok(wsRes.body.workspaces.some((w) => w.scopeId === 'team-seniors' && w.canWrite));
  assert.ok(wsRes.body.workspaces.some((w) => w.scopeId === 'team-readonly' && !w.canWrite));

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

  // 2. Strikt isoliert von anderem Benutzer und vom Team-Scope
  const teamSeniorsCtx = makeCtx(db, {
    teamId: 'team-seniors',
    effektiveTeamRolle: 'STAFF',
  });
  const emptyTeamPbs = await backendPlugin.handleRequest(req('GET', '/playbooks'), teamSeniorsCtx);
  assert.equal(emptyTeamPbs.body.playbooks.length, 0);

  // 3. Klonen user -> team (inkl. Play & referenzierter Custom-Formation)
  const cloneToTeam = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/clone`, {
      targetScopeType: 'team',
      targetScopeId: 'team-seniors',
      name: 'Seniors Flag Install',
    }),
    userCoachCtx
  );
  assert.equal(cloneToTeam.status, 201);
  assert.equal(cloneToTeam.body.clonedPlays, 1);
  assert.equal(cloneToTeam.body.clonedFormations, 1);
  assert.equal(cloneToTeam.body.playbook.scopeType, 'team');
  assert.equal(cloneToTeam.body.playbook.clonedFromId, pbRes.body.playbook.id);

  // Im Ziel-Team sichtbar inkl. geklonter Custom-Formation
  const teamPbs = await backendPlugin.handleRequest(req('GET', '/playbooks'), teamSeniorsCtx);
  assert.equal(teamPbs.body.playbooks.length, 1);
  assert.equal(teamPbs.body.playbooks[0].name, 'Seniors Flag Install');
  const teamForms = await backendPlugin.handleRequest(req('GET', '/formations'), teamSeniorsCtx);
  assert.ok(teamForms.body.formations.some((f) => f.name === 'Anna Stack Right' && !f.isBuiltIn));

  // 4. Unberechtigtes Klonen in MEMBER-Team oder fremden User-Scope -> 403
  const forbiddenTeamClone = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/clone`, {
      targetScopeType: 'team',
      targetScopeId: 'team-readonly',
    }),
    userCoachCtx
  );
  assert.equal(forbiddenTeamClone.status, 403);

  const forbiddenUserClone = await backendPlugin.handleRequest(
    userReq('POST', `/playbooks/${pbRes.body.playbook.id}/clone`, {
      targetScopeType: 'user',
      targetScopeId: 'other-user-uuid',
    }),
    userCoachCtx
  );
  assert.equal(forbiddenUserClone.status, 403);
});

test('Profil-Tab (/u/<username>): private, public_profile und shared_users werden strikt durchgesetzt (Issue #17)', async () => {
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

  const ownerCtx = {
    ...makeCtx(db),
    activeScope: { type: 'user', id: ownerUser.uuid },
    user: ownerUser,
    club: null,
    team: null,
    clubRolle: null,
    effektiveTeamRolle: null,
  };
  const uReq = (method, path, body = undefined) => ({
    method,
    path,
    scope: 'user',
    params: { userId: ownerUser.uuid },
    query: {},
    body,
  });

  // 3 Playbooks anlegen: private, public_profile, shared_users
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

  // Anonymer Besucher sieht nur public_profile (und niemals sharedWith-Liste)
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

  // Fremder eingeloggter Nutzer sieht ebenfalls nur public_profile
  const strangerList = await backendPlugin.handlePublicRequest(
    { method: 'GET', path: '/profile/coach.max/playbooks', query: {}, body: undefined },
    db,
    pubCtx(strangerUser)
  );
  assert.equal(strangerList.body.playbooks.length, 1);

  // Eingeladener Nutzer (qb.lukas) sieht public_profile + shared_users, aber nicht private
  const invitedList = await backendPlugin.handlePublicRequest(
    { method: 'GET', path: '/profile/coach.max/playbooks', query: {}, body: undefined },
    db,
    pubCtx(invitedUser)
  );
  assert.equal(invitedList.body.playbooks.length, 2);
  assert.ok(invitedList.body.playbooks.some((p) => p.name === 'QB Install'));
  assert.ok(!invitedList.body.playbooks.some((p) => p.name === 'Geheim'));
  // Empfängerliste wird Nicht-Eigentümern nicht offengelegt
  assert.equal(invitedList.body.playbooks.find((p) => p.name === 'QB Install')?.sharedWith, undefined);

  // Direkter Zugriff auf privates Playbook liefert 404 (kein Existenz-Leak)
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

  // Direkter Zugriff auf öffentliches Playbook klappt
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

test('GitHub-Sync & Public Base-Plays: RBAC, Token-Schutz, Public-Import, Push & Pull (Issue #16)', async () => {
  const db = createInMemoryPlaybookDb();
  const staffCtx = makeCtx(db, { effektiveTeamRolle: 'STAFF' });
  const memberCtx = makeCtx(db, { effektiveTeamRolle: 'MEMBER' });
  const archivedCtx = makeCtx(db, { effektiveTeamRolle: 'TEAM_ADMIN', isReadOnly: true });

  // 1. RBAC: MEMBER darf Config nicht speichern (403), archiviertes Team gibt 409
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

  // 2. STAFF speichert Config -> Antwort enthält niemals das Klartext-PAT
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

  // 3. Public Browse + Import (mit gemocktem globalThis.fetch)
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
    // GitHub Sync API Mocks für status / push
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

    // 4. Sync-Status zeigt die neu importierten Dateien als toPush
    const statusRes = await backendPlugin.handleRequest(req('GET', '/github/status'), staffCtx);
    assert.equal(statusRes.status, 200);
    assert.ok(statusRes.body.plan.toPush.length >= 2);

    // 5. Atomarer 1-Commit-Push
    const pushRes = await backendPlugin.handleRequest(
      req('POST', '/github/push', { message: 'feat: initial playbook push' }),
      staffCtx
    );
    assert.equal(pushRes.status, 200);
    assert.equal(pushRes.body.commitSha, 'commit-sha-2');
    assert.ok(pushRes.body.pushed >= 2);

    // 6. Konfiguration trennen
    const delCfg = await backendPlugin.handleRequest(req('DELETE', '/github/config'), staffCtx);
    assert.equal(delCfg.status, 200);
    const afterDel = await backendPlugin.handleRequest(req('GET', '/github/config'), staffCtx);
    assert.equal(afterDel.body.config.configured, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


