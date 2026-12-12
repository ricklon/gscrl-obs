const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../config/events.json');
const { loadEvent, arenaForLocation } = require('../config/event-catalog.cjs');
const { parseTournament, updateCatalog } = require('../scripts/configure-truefinals.cjs');
const { renderEvent } = require('../scripts/sync-events.cjs');
const { build } = require('../scripts/build-static.cjs');

const MAYHEM = 'mechanical-mayhem-season-5-opener';
const CLASH = 'clash-at-the-commons-2026';

test('bracket setup updates only the selected event and generates matching static divisions', () => {
  const assignments = {fairies:'1111111111111111',plants:'2222222222222222',ants:'3333333333333333',beetles:'4444444444444444'};
  const next = updateCatalog(catalog, MAYHEM, assignments);
  assert.deepEqual(next.events['nj-champs'], catalog.events['nj-champs']);
  assert.deepEqual(next.events[CLASH], catalog.events[CLASH]);
  assert.notEqual(next.events[MAYHEM].divisions[0].tournamentId, catalog.events[MAYHEM].divisions[0].tournamentId);
  const context = vm.createContext({});
  vm.runInContext(renderEvent(loadEvent(MAYHEM, next)), context);
  assert.equal(vm.runInContext('MechanicalMayhem.days[1].tournaments.plasticAntweight', context), assignments.plants);
  assert.equal(vm.runInContext('MechanicalMayhem.days[2].tournaments.beetleweight', context), assignments.beetles);
  assert.throws(() => updateCatalog(catalog, MAYHEM, {...assignments, plants: assignments.ants}), /duplicate/);
  assert.throws(() => updateCatalog(catalog, MAYHEM, {}), /Missing bracket/);
});

test('unassigned brackets allow static screens but prevent live polling startup', () => {
  const next = structuredClone(catalog);
  next.events[next.activeEvent].divisions.forEach(d => d.tournamentId = null);
  const event = loadEvent(next.activeEvent, next, {requireBrackets:false});
  assert.ok(renderEvent(event).includes('"fairyweight": null'));
  assert.throws(() => loadEvent(next.activeEvent, next), /Invalid/);
});

test('bracket input rejects foreign URLs and ambiguous IDs', () => {
  assert.equal(parseTournament('https://truefinals.com/tournament/0123456789ABCDEF'), '0123456789abcdef');
  assert.throws(() => parseTournament('https://truefinals.com.evil.example/0123456789abcdef'));
  assert.throws(() => parseTournament('https://truefinals.com/0123456789abcdef/fedcba9876543210'));
  assert.throws(() => parseTournament('https://www.robotcombatevents.com/events/9596'));
});

test('static export preserves scene paths and excludes backend and hidden credentials', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gscrl-static-'));
  try {
    const out = build(path.join(temp, 'site'));
    for (const name of ['services', 'config', '.env', 'node_modules', '.git']) assert.equal(fs.existsSync(path.join(out, name)), false);
    const eventDir = 'events/mechanical-mayhem-season-5';
    for (const suffix of ['', '_Local']) {
      const collection = JSON.parse(fs.readFileSync(path.join(out, eventDir, 'GSCRL_Mechanical_Mayhem_Season_5' + suffix + '.json')));
      for (const source of collection.sources.filter(s => s.id === 'browser_source')) {
        const url = new URL(source.settings.url);
        assert.ok(fs.existsSync(path.join(out, url.pathname.replace(/^\/gscrl-obs\//, '').replace(/^\//, ''))));
      }
    }
  } finally { fs.rmSync(temp, {recursive:true, force:true}); }
});

test('Clash at the Commons is the active one-day, two-arena event with all four classes', () => {
  assert.equal(catalog.activeEvent, CLASH);
  const event = loadEvent(CLASH, catalog, {requireBrackets:false});
  assert.deepEqual(event.arenas.map(a => a.key), ['arena-1', 'arena-2']);
  const context = vm.createContext({URLSearchParams, window:{location:{search:''}}});
  vm.runInContext(renderEvent(event), context);
  assert.equal(vm.runInContext('Object.keys(EventConfig.days).join()', context), '1');
  assert.equal(vm.runInContext('EventConfig.days[1].classes.length', context), 4);
  assert.equal(vm.runInContext('EventConfig.days[1].date', context), '2026-12-12');
  assert.equal(vm.runInContext('EventConfig.arenas.length', context), 2);
  assert.ok(vm.runInContext('MechanicalMayhem === EventConfig', context));
  assert.ok(!vm.runInContext('EventConfig.sponsors.join()', context).includes('Warren County Board of Tourism'));
  // All four brackets are assigned, each to its own tournament, so the live service can start.
  const live = loadEvent(CLASH, catalog);
  const ids = live.divisions.map(d => d.tournamentId);
  assert.deepEqual(live.divisions.map(d => d.key), ['fairies', 'plants', 'ants', 'beetles']);
  assert.ok(ids.every(id => /^[a-f0-9]{16}$/.test(id)));
  assert.equal(new Set(ids).size, 4);
});

test('arena configuration rejects duplicate locations and selector collisions', () => {
  const base = structuredClone(catalog.events[CLASH]);
  const withArenas = arenas => ({ events: { x: { ...base, arenas } } });
  assert.doesNotThrow(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1', locationIds:['l1']}, {key:'arena-2', name:'A2', locationIds:['l2']}]), {requireBrackets:false}));
  assert.throws(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1', locationIds:['l1']}, {key:'arena-2', name:'A2', locationIds:['l1']}]), {requireBrackets:false}), /arena location/);
  assert.throws(() => loadEvent('x', withArenas([{key:'beetles', name:'Clash', locationIds:[]}]), {requireBrackets:false}), /arena/);
  assert.throws(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1'}, {key:'arena-2', name:'A2', locationNames:[' a1 ']}]), {requireBrackets:false}), /location name/);
  assert.throws(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1', locationIds:'l1'}]), {requireBrackets:false}), /arena/);
  assert.doesNotThrow(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1'}]), {requireBrackets:false}));
});

test('arenas match TrueFinals locations by name in every bracket, or by explicit ID', () => {
  const event = loadEvent(CLASH, catalog, {requireBrackets:false});
  assert.equal(arenaForLocation(event, 'ants-loc-1', 'Arena 1').key, 'arena-1');
  assert.equal(arenaForLocation(event, 'beetles-loc-9', '  arena   2 ').key, 'arena-2');
  // Arena 1 is the Black Arena and Arena 2 the Blue Arena; TrueFinals locations may use either name.
  assert.deepEqual(event.arenas.map(a => a.name), ['Black Arena', 'Blue Arena']);
  assert.equal(arenaForLocation(event, 'fairies-loc-1', 'Black Arena').key, 'arena-1');
  assert.equal(arenaForLocation(event, 'plants-loc-2', 'blue arena').key, 'arena-2');
  assert.equal(arenaForLocation(event, 'x', 'Arena 3'), null);
  assert.equal(arenaForLocation(event, 'x', null), null);
  const pinned = { arenas: [{ key: 'arena-1', name: 'Arena 1', locationIds: ['cage-a'] }] };
  assert.equal(arenaForLocation(pinned, 'cage-a', 'Main Cage').key, 'arena-1');
});

test('each arena stream has its own OBS collection that never shows the other arena', () => {
  const dir = path.join(__dirname, '..', 'events/clash-at-the-commons');
  for (const n of [1, 2]) {
    for (const [suffix, origin] of [['', 'https://ricklon.github.io'], ['_Local', 'http://localhost:8010']]) {
      const c = JSON.parse(fs.readFileSync(path.join(dir, `GSCRL_Clash_at_the_Commons_2026_Arena${n}${suffix}.json`), 'utf8'));
      assert.deepEqual(c.scene_order.map(s => s.name), ['Welcome', 'Waiting', 'Fight', 'Between Matches',
        'Match Info (manual)', 'Schedule', 'Event Overview', 'Awards', 'Break Timer', 'Sponsors', `Camera - Arena ${n}`]);
      assert.ok(c.sources.some(s => s.id === 'browser_source' && s.settings.url.includes('view=awards')));
      assert.equal(new Set(c.sources.map(s => s.uuid)).size, c.sources.length);
      assert.equal(new Set(c.sources.map(s => s.name)).size, c.sources.length);
      const browsers = c.sources.filter(s => s.id === 'browser_source');
      const scenes = c.sources.filter(s => s.id === 'scene');
      assert.equal(scenes.length, c.scene_order.length);
      for (const scene of scenes) {
        for (const item of scene.settings.items) assert.ok(c.sources.some(s => s.uuid === item.source_uuid && s.name === item.name));
      }
      // Mechanical Mayhem fight layout: shared camera scene (empty: devices differ per PC) under the live overlays.
      const byName = name => c.sources.find(s => s.name === name);
      const camera = byName(`Camera - Arena ${n}`);
      assert.deepEqual(camera.settings.items, []);
      const fight = byName('Fight').settings.items;
      assert.equal(fight[0].source_uuid, camera.uuid);
      assert.equal(byName('Between Matches').settings.items[0].source_uuid, camera.uuid);
      const top = fight.at(-1), bar = c.sources.find(s => s.uuid === top.source_uuid);
      assert.match(bar.settings.url, /\/matchbar\.html\?/);
      assert.ok(top.visible && top.pos.y === 0 && Math.round(1500 * top.scale.x) === 1920);
      const card = fight.find(i => i.name === `Arena ${n} Next Up`);
      assert.ok(card && !card.visible && card.pos.y >= 64);
      const bracketIds = loadEvent(CLASH, catalog).divisions.map(d => d.tournamentId);
      for (const b of browsers) {
        const url = new URL(b.settings.url);
        if (url.origin === 'http://localhost:3000') {
          // Live TrueFinals overlays: pinned to this arena, at the Mechanical Mayhem sizes.
          assert.ok(fs.existsSync(path.join(__dirname, '..', 'services/truefinals/public', url.pathname)));
          assert.equal(url.searchParams.get('arena'), `arena-${n}`);
          assert.deepEqual([b.settings.width, b.settings.height], url.pathname === '/matchbar.html' ? [1500, 100] : [500, 320]);
          continue;
        }
        if (url.origin === 'https://truefinals.com') {
          assert.ok(bracketIds.includes(url.pathname.split('/').at(-1)));
          assert.ok(!fight.find(i => i.source_uuid === b.uuid).visible);
          continue;
        }
        assert.equal(url.origin, origin);
        assert.ok(url.pathname.includes('/events/clash-at-the-commons/'));
        assert.ok(fs.existsSync(path.join(__dirname, '..', url.pathname.replace(/^\/gscrl-obs\//, '').replace(/^\//, ''))));
        if (!url.pathname.endsWith('break-timer.html')) assert.equal(url.searchParams.get('arena'), String(n));
      }
    }
  }
});

test('OBS collections keep relative transforms in step with absolute ones (OBS 31+ loads the relative values)', () => {
  const { inconsistentItems, fixCollection, trackedCollections, expectedRelative } = require('../scripts/fix-obs-transforms.cjs');
  const files = trackedCollections();
  assert.ok(files.length >= 7, 'expected every event collection to be found');
  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(inconsistentItems(data), [], path.relative(path.join(__dirname, '..'), file));
  }
  // A full-canvas item at the top-left: origin is the canvas centre, unit is half the height.
  const fullCanvas = { pos: { x: 0, y: 0 }, bounds: { x: 1920, y: 1080 }, scale: { x: 1, y: 1 } };
  const want = expectedRelative(fullCanvas, { w: 1920, h: 1080 });
  assert.deepEqual(want.pos_rel, { x: -1920 / 1080, y: -1 });
  assert.deepEqual(want.bounds_rel, { x: 1920 / 540, y: 2 });
  // The stale form that shrank Welcome into a 540x540 box at the canvas centre is caught and fixed.
  const stale = { resolution: '1920x1080', sources: [{ id: 'scene', name: 'Welcome', settings: { items: [
    { ...fullCanvas, name: 'Welcome', pos_rel: { x: 0, y: 0 }, bounds_rel: { x: 1, y: 1 }, scale_rel: { x: 1, y: 1 }, scale_ref: { x: 1920, y: 1080 } },
  ] } }] };
  assert.deepEqual(inconsistentItems(stale), ['Welcome / Welcome']);
  assert.deepEqual(inconsistentItems(fixCollection(stale)), []);
});
