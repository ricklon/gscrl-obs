const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadEvent } = require('../config');

function select(tournaments, selector = '') {
  const context = { window: {}, location: { search: selector ? `?tournament=${selector}` : '' }, URLSearchParams };
  vm.runInNewContext(fs.readFileSync('public/event.js', 'utf8'), context);
  return context.window.selectTournament(tournaments);
}

function stories(eventId) {
  return loadEvent(eventId).divisions.map(division => ({
    division, tournamentId: division.tournamentId, nowFighting: [], upNext: [], result: [],
  }));
}

test('opener tracks all four supplied brackets', () => {
  assert.deepEqual(loadEvent('mechanical-mayhem-season-5-opener').divisions.map(d => d.tournamentId), [
    '12d25847dc964a64', '79b98376f28f4dc5', '2c1a522669b34fec', 'f1bacdd759cd41e1',
  ]);
});

test('stable selectors and legacy aliases follow the selected event', () => {
  for (const id of ['mechanical-mayhem-season-5-opener', 'nj-champs']) {
    const tournaments = stories(id);
    for (const t of tournaments) {
      for (const selector of [t.division.key, ...t.division.aliases, t.tournamentId]) {
        assert.equal(select(tournaments, selector), t);
      }
    }
  }
});

test('pinned missing division never displays a different active division', () => {
  const tournaments = stories('nj-champs');
  tournaments[0].nowFighting = [{}];
  assert.equal(select(tournaments, 'fairies'), undefined);
  assert.equal(select(tournaments, 'typo'), undefined);
  assert.equal(select(tournaments), tournaments[0]);
});

test('automatic selection prefers active, called, then latest result', () => {
  const tournaments = stories('mechanical-mayhem-season-5-opener');
  tournaments[1].result = [{ endTime: 10 }];
  tournaments[2].result = [{ endTime: 20 }];
  assert.equal(select(tournaments), tournaments[2]);
  tournaments[3].upNext = [{}];
  assert.equal(select(tournaments), tournaments[3]);
  tournaments[0].nowFighting = [{}];
  assert.equal(select(tournaments), tournaments[0]);
});

test('invalid event and conflicting configuration fail early', () => {
  assert.throws(() => loadEvent('missing'), /unknown event/);
  const event = loadEvent('nj-champs');
  const duplicate = { ...event, divisions: [event.divisions[0], event.divisions[0]] };
  assert.throws(() => loadEvent('bad', { events: { bad: duplicate } }), /duplicate/);
});

function selectArena(tournaments, event, arena) {
  const context = { window: {}, location: { search: arena ? `?arena=${arena}` : '' }, URLSearchParams };
  vm.runInNewContext(fs.readFileSync('public/event.js', 'utf8'), context);
  return context.window.selectArenaGames(tournaments, event);
}

test('arena selection spans divisions and never shows another arena', () => {
  const event = { arenas: [
    { key: 'arena-1', name: 'Arena 1', locationIds: ['locA'] },
    { key: 'arena-2', name: 'Arena 2', locationIds: ['locB'] },
    { key: 'arena-3', name: 'Unmapped', locationIds: [] },
  ] };
  const tournaments = [
    { nowFighting: [{ id: 'ant', locationID: 'locA' }], upNext: [{ id: 'ant-next', locationID: 'locB' }], result: [{ id: 'old', locationID: 'locA', endTime: 1 }] },
    { nowFighting: [{ id: 'beetle', locationID: 'locB' }], upNext: [], result: [{ id: 'new', locationID: 'locA', endTime: 5 }] },
  ];
  assert.equal(selectArena(tournaments, event, ''), null);
  const one = selectArena(tournaments, event, 'arena-1');
  assert.deepEqual(one.nowFighting.map(g => g.id), ['ant']);
  assert.deepEqual(one.upNext, []);
  assert.deepEqual(one.result.map(g => g.id), ['new', 'old']);
  const two = selectArena(tournaments, event, 'arena-2');
  assert.deepEqual(two.nowFighting.map(g => g.id), ['beetle']);
  assert.deepEqual(two.upNext.map(g => g.id), ['ant-next']);
  const byName = { arenas: [{ key: 'arena-1', name: 'Arena 1', locationNames: ['Cage A'] }, { key: 'arena-2', name: 'Arena 2' }] };
  const named = [
    { nowFighting: [{ id: 'ant', locationID: 'x1', locationName: 'Arena 1' }], upNext: [{ id: 'ant-next', locationID: 'x2', locationName: 'arena  2' }], result: [] },
    { nowFighting: [{ id: 'beetle', locationID: 'y1', locationName: 'cage a' }], upNext: [{ id: 'nowhere', locationID: null, locationName: null }], result: [] },
  ];
  assert.deepEqual(selectArena(named, byName, 'arena-1').nowFighting.map(g => g.id), ['ant', 'beetle']);
  assert.deepEqual(selectArena(named, byName, 'arena-2').upNext.map(g => g.id), ['ant-next']);
  assert.deepEqual(selectArena(named, byName, 'arena-2').nowFighting, []);
  for (const missing of ['arena-3', 'typo']) {
    const none = selectArena(tournaments, event, missing);
    assert.deepEqual([none.nowFighting, none.upNext, none.result], [[], [], []]);
  }
});

test('arena and tournament selection label every fight with its weight class', () => {
  const context = { window: {}, location: { search: '?arena=arena-1' }, URLSearchParams };
  vm.runInNewContext(fs.readFileSync('public/event.js', 'utf8'), context);
  const event = { arenas: [{ key: 'arena-1', name: 'Arena 1' }, { key: 'arena-2', name: 'Arena 2' }] };
  const at = (id, arena, extra = {}) => ({ id, locationID: id, locationName: arena, ...extra });
  const tournaments = [
    { division: { key: 'ants', name: 'Ants' }, nowFighting: [at('ant', 'Arena 1')], upNext: [at('ant-2', 'Arena 2')], result: [at('ant-old', 'Arena 1', { endTime: 1 })] },
    { division: { key: 'beetles', name: 'Beetles' }, nowFighting: [], upNext: [at('beetle', 'Arena 1')], result: [] },
    { nowFighting: [], upNext: [at('unlabelled', 'Arena 1')], result: [] },
  ];
  const one = context.window.selectArenaGames(tournaments, event);
  assert.deepEqual(one.nowFighting.map(g => [g.id, g.division]), [['ant', 'Ants']]);
  assert.deepEqual(one.upNext.map(g => [g.id, g.division]), [['beetle', 'Beetles'], ['unlabelled', null]]);
  assert.deepEqual(one.result.map(g => g.division), ['Ants']);
  assert.equal(tournaments[0].nowFighting[0].division, undefined, 'source data is not mutated');
  const pinned = context.window.withDivisions(tournaments[1]);
  assert.deepEqual(pinned.upNext.map(g => g.division), ['Beetles']);
  assert.equal(context.window.withDivisions(undefined), undefined);
});

test('swap=true mirrors fighters, scores and check-ins; without it games are untouched', () => {
  const load = search => {
    const context = { window: {}, location: { search }, URLSearchParams };
    vm.runInNewContext(fs.readFileSync('public/event.js', 'utf8'), context);
    return context.window;
  };
  const game = { name: 'W:1-2', player1: 'Kilico', player2: 'Derpier', score1: 2, score2: 0, checkedIn1: true, checkedIn2: false };
  const selection = { nowFighting: [game], upNext: [game], result: [game] };

  const plain = load('?arena=arena-2');
  assert.equal(plain.orientGames(selection), selection);

  const mirrored = load('?arena=arena-2&swap=true').orientGames(selection);
  for (const list of ['nowFighting', 'upNext', 'result']) {
    assert.deepEqual({ ...mirrored[list][0] }, {
      name: 'W:1-2', player1: 'Derpier', player2: 'Kilico', score1: 0, score2: 2, checkedIn1: false, checkedIn2: true,
    });
  }
  assert.equal(game.player1, 'Kilico', 'the shared story object is not mutated');
  assert.equal(load('?swap=true').orientGames(null), null);
});
