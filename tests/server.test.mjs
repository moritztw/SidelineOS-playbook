import assert from 'node:assert/strict';
import test from 'node:test';
import { createInMemoryPlaybookDb } from '../src/preview/inMemoryDb.ts';
import backendPlugin from '../src/server.ts';

function makeCtx(db, overrides = {}) {
  return {
    pluginId: 'playbook',
    manifest: backendPlugin.manifest,
    db,
    user: {
      uuid: 'user-1',
      benutzername: 'coach',
      vollerName: 'Coach Test',
      email: 'coach@test.local',
      istSysadmin: false,
      erstelltAm: '2026-01-01T00:00:00.000Z',
      customProfilWerte: {},
    },
    locale: 'de',
    team: {
      id: overrides.teamId ?? 'team-a',
      name: 'Team A',
      kurzname: 'TMA',
      aktiveSaison: '2026',
      saisons: ['2026'],
      aktivierteModule: ['playbook'],
      customProfilFelder: [],
    },
    teamRolle: overrides.teamRolle ?? 'COACH',
    userUnits: overrides.userUnits ?? [],
    hasPermission: (p) => backendPlugin.manifest.permissions.includes(p),
  };
}

function req(method, path, body = undefined, query = {}) {
  return { method, path, params: {}, query, body };
}

test('Coach kann Playbook und Play erstellen, aktualisieren, spiegeln und exportieren', async () => {
  const db = createInMemoryPlaybookDb();
  const coachCtx = makeCtx(db, { teamRolle: 'COACH' });

  const pbRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', {
      name: 'Offense 2026',
      format: '11-man tackle',
      unit: 'OFFENSE',
      season: '2026',
    }),
    coachCtx
  );
  assert.equal(pbRes.status, 201);
  const pbId = pbRes.body.playbook.id;

  const playRes = await backendPlugin.handleRequest(
    req('POST', `/playbooks/${pbId}/plays`, {
      name: 'Mesh Right',
      side: 'offense',
      formationName: 'Shotgun Trips Right',
      opposingFormation: '4-3 Over',
      ballHash: 'right',
      tags: 'pass, 3rd down',
    }),
    coachCtx
  );
  assert.equal(playRes.status, 201);
  const play = playRes.body.play;
  assert.equal(play.diagram.players.length, 22); // 11 Offense + 11 Defense Overlay
  assert.deepEqual(play.tags, ['pass', '3rd-down']);

  const mirrorRes = await backendPlugin.handleRequest(
    req('POST', `/plays/${play.id}/mirror`, {}),
    coachCtx
  );
  assert.equal(mirrorRes.status, 201);
  assert.equal(mirrorRes.body.play.name, 'Mesh Left');
  assert.equal(mirrorRes.body.play.ballHash, 'left');

  const exportRes = await backendPlugin.handleRequest(
    req('GET', `/playbooks/${pbId}/export`),
    coachCtx
  );
  assert.equal(exportRes.status, 200);
  assert.equal(exportRes.body.bundle.plays.length, 2);

  // Import in ein zweites Team testen (Multi-Tenant-Isolation)
  const teamBCtx = makeCtx(db, { teamId: 'team-b', teamRolle: 'TEAM_ADMIN' });
  const importRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks/import', {
      rawJson: JSON.stringify(exportRes.body.bundle),
      season: '2026',
    }),
    teamBCtx
  );
  assert.equal(importRes.status, 201);
  assert.equal(importRes.body.importedPlays, 2);

  // Team B darf Team A Playbook nicht löschen
  const crossDelete = await backendPlugin.handleRequest(
    req('DELETE', `/playbooks/${pbId}`),
    teamBCtx
  );
  assert.equal(crossDelete.status, 404);
});

test('PLAYER-Rolle ist strikt schreibgeschützt und respektiert userUnits-Filterung', async () => {
  const db = createInMemoryPlaybookDb();
  const coachCtx = makeCtx(db, { teamRolle: 'COACH' });

  await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Offense Book', format: '9-man tackle', unit: 'OFFENSE' }),
    coachCtx
  );
  await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Defense Book', format: '9-man tackle', unit: 'DEFENSE' }),
    coachCtx
  );

  const playerOffCtx = makeCtx(db, { teamRolle: 'PLAYER', userUnits: ['OFFENSE'] });

  // Lesen: sieht nur OFFENSE
  const listRes = await backendPlugin.handleRequest(req('GET', '/playbooks'), playerOffCtx);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.playbooks.length, 1);
  assert.equal(listRes.body.playbooks[0].unit, 'OFFENSE');

  // Schreiben: 403 Forbidden
  const createRes = await backendPlugin.handleRequest(
    req('POST', '/playbooks', { name: 'Illegal', format: '5v5 flag', unit: 'OFFENSE' }),
    playerOffCtx
  );
  assert.equal(createRes.status, 403);
});

test('SDK Scope-Hooks (listExportableItems, exportScope, importScope) funktionieren durchgängig', async () => {
  const db = createInMemoryPlaybookDb({ seedTeamId: 'team-a' });
  const ctxA = makeCtx(db, { teamId: 'team-a', teamRolle: 'TEAM_ADMIN' });

  const items = await backendPlugin.listExportableItems(ctxA, { season: '2026' });
  assert.equal(items.length, 3);

  const exported = await backendPlugin.exportScope(ctxA, { season: '2026' });
  assert.equal(exported.pluginId, 'playbook');

  const ctxB = makeCtx(db, { teamId: 'team-b', teamRolle: 'TEAM_ADMIN' });
  const imported = await backendPlugin.importScope(ctxB, exported, { mode: 'merge' });
  assert.ok(imported.imported >= 7); // 3 Playbooks + 4 Plays
  assert.equal(imported.skipped, 0);
});
