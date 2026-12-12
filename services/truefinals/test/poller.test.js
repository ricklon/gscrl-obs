const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

function harness(gamesFor = () => [], locationsFor = () => []) {
  let now = 1000000;
  let status = () => 200;
  const requests = [];
  const snapshots = [];
  let api;
  const https = { get(options, callback) {
    requests.push({ time: now, path: options.path });
    snapshots.push(api.getStory(['a', 'b', 'c', 'd']));
    queueMicrotask(() => {
      const res = new EventEmitter();
      res.statusCode = status(options.path);
      res.headers = { 'retry-after': '30' };
      callback(res);
      const payload = options.path.endsWith('/games') ? gamesFor(options.path)
        : options.path.endsWith('/locations') ? locationsFor(options.path) : { title: 'Test', players: [] };
      res.emit('data', JSON.stringify(payload));
      res.emit('end');
    });
    const req = new EventEmitter();
    req.setTimeout = () => {};
    return req;
  } };
  const context = {
    require: () => https, process: { env: {} }, module: { exports: {} }, URL,
    Date: { now: () => now, parse: Date.parse }, console: { log() {}, error() {} },
    setTimeout: (fn, delay) => { now += delay; queueMicrotask(fn); },
  };
  vm.runInNewContext(fs.readFileSync('poller.js', 'utf8'), context);
  api = context.module.exports;
  return { api, requests, snapshots, advance: ms => { now += ms; },
    setStatus: fn => { status = fn; } };
}

test('four divisions share a queue, publish individually, and refresh on a ten-second cadence', async () => {
  const h = harness();
  const ids = ['a', 'b', 'c', 'd'];
  const [first, concurrent] = await Promise.all([h.api.poll(ids), h.api.poll(ids)]);
  assert.equal(first, concurrent);
  assert.equal(first.tournaments.length, 4);
  assert.equal(h.requests.length, 8);
  assert.ok(h.snapshots.some(s => s.tournaments.length > 0 && s.tournaments.length < 4));
  assert.equal(h.api.getStory(['unknown']).tournaments.length, 0);
  await h.api.poll(ids);
  assert.equal(h.requests.length, 12);
  await h.api.poll(ids);
  assert.equal(h.requests.length, 16);
  for (const id of ids) {
    const games = h.requests.filter(r => r.path.endsWith(`/${id}/games`));
    assert.equal(games[2].time - games[1].time, 10000);
  }
  h.advance(600001);
  await h.api.poll(ids);
  assert.equal(h.requests.length, 24); // periodic player refresh shares queue
  for (let i = 1; i < h.requests.length; i++) {
    assert.ok(h.requests[i].time - h.requests[i - 1].time >= 2500);
  }
});

test('a fast completed batch stays cached until ten seconds from its start', async () => {
  const h = harness();
  await h.api.poll(['a']); // startup takes 2.5 seconds
  h.advance(7499);
  await h.api.poll(['a']);
  assert.equal(h.requests.length, 2);
  h.advance(1);
  await h.api.poll(['a']);
  assert.equal(h.requests.length, 3);
});

test('a failed division retains its story while successful divisions publish fresh data', async () => {
  const h = harness();
  await h.api.poll(['a', 'b']);
  const old = h.api.getStory(['a', 'b']);
  h.advance(10000);
  h.setStatus(path => path.endsWith('/b/games') ? 503 : 200);
  await h.api.poll(['a', 'b']);
  const fresh = h.api.getStory(['a', 'b']);
  assert.ok(fresh.tournaments[0].updatedAt > old.tournaments[0].updatedAt);
  assert.equal(fresh.tournaments[1], old.tournaments[1]);
});

test('HTTP 429 Retry-After delays subsequent requests across all divisions', async () => {
  const h = harness();
  let rejected = false;
  h.setStatus(() => { if (!rejected) { rejected = true; return 429; } return 200; });
  await h.api.poll(['a', 'b']);
  assert.ok(h.requests[1].time - h.requests[0].time >= 30000);
  assert.equal(h.api.getStory(['b']).tournaments.length, 1);
});

test('location listing reports cached arena locations without extra requests', async () => {
  const game = (locationID, state) => ({ id: locationID + state, state, locationID, slots: [] });
  const h = harness(path => path.includes('/a/')
    ? [game('locA', 'active'), game('locA', 'done'), game(null, 'done')]
    : [game('locB', 'called'), game('locA', 'done')]);
  await h.api.poll(['a', 'b']);
  const before = h.requests.length;
  const locations = h.api.listLocations(['a', 'b']);
  assert.equal(h.requests.length, before);
  const row = (t, l) => locations.find(x => x.tournamentId === t && x.locationID === l);
  assert.equal(locations.length, 3); // locations are per bracket
  assert.equal(row('a', 'locA').games, 2);
  assert.equal(row('a', 'locA').active, 1);
  assert.equal(row('b', 'locA').games, 1);
  assert.equal(row('b', 'locB').active, 1);
  assert.equal(h.api.listLocations(['unknown']).length, 0);
});

test('arena events fetch each bracket location list once and attach them to games', async () => {
  let locations = [{ id: 'a1', name: 'Arena 1' }];
  const game = (locationID, state) => ({ id: locationID + state, state, locationID, slots: [] });
  let games = [game('a1', 'active')];
  const h = harness(() => games, () => locations);
  await h.api.poll(['a'], { withLocations: true });
  assert.equal(h.requests.filter(r => r.path.endsWith('/locations')).length, 1);
  assert.equal(h.api.getStory(['a']).tournaments[0].nowFighting[0].locationName, 'Arena 1');
  h.advance(10000);
  await h.api.poll(['a'], { withLocations: true });
  assert.equal(h.requests.filter(r => r.path.endsWith('/locations')).length, 1);
  // A location created mid-event is picked up within a minute, not ten.
  locations = [...locations, { id: 'a2', name: 'Arena 2' }];
  games = [game('a2', 'called')];
  h.advance(60000);
  await h.api.poll(['a'], { withLocations: true });
  assert.equal(h.requests.filter(r => r.path.endsWith('/locations')).length, 2);
  assert.equal(h.api.getStory(['a']).tournaments[0].upNext[0].locationName, 'Arena 2');
  const listed = h.api.listLocations(['a']).map(l => l.name).sort();
  assert.deepEqual([...listed], ['Arena 1', 'Arena 2']);
});

test('a failed location fetch still publishes games, and events without arenas skip it', async () => {
  const h = harness(() => [{ id: 'g', state: 'active', locationID: 'a1', slots: [] }]);
  h.setStatus(path => path.endsWith('/locations') ? 503 : 200);
  await h.api.poll(['a'], { withLocations: true });
  const story = h.api.getStory(['a']).tournaments[0];
  assert.equal(story.nowFighting[0].locationName, null);
  const plain = harness();
  await plain.api.poll(['a']);
  assert.equal(plain.requests.filter(r => r.path.endsWith('/locations')).length, 0);
});

test('the match log records where each fight was fought, for per-arena chapters', async () => {
  const games = [
    { id: 'g1', name: 'W:1-1', state: 'done', activeSince: 5, endTime: 9, locationID: 'a1', slots: [] },
    { id: 'g2', name: 'W:1-2', state: 'active', activeSince: 7, locationID: 'a2', slots: [] },
    { id: 'g3', name: 'W:1-3', state: 'done', activeSince: 3, endTime: 4, slots: [] },
    { id: 'g4', name: 'W:1-4', state: 'called', slots: [] },
  ];
  const h = harness(() => games, () => [{ id: 'a1', name: 'Arena 1' }, { id: 'a2', name: 'Arena 2' }]);
  await h.api.poll(['a'], { withLocations: true });
  const log = h.api.buildMatchLog(['a']);
  assert.deepEqual(JSON.parse(JSON.stringify(log.map(e => [e.gameId, e.locationID, e.locationName]))),
    [['g3', null, null], ['g1', 'a1', 'Arena 1'], ['g2', 'a2', 'Arena 2']]);
});

test('browser inline scripts parse', () => {
  for (const file of ['overlay', 'matchbar', 'matchlog']) {
    const html = fs.readFileSync(`public/${file}.html`, 'utf8');
    for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      new vm.Script(script, { filename: file });
    }
  }
});
