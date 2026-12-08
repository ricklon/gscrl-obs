const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../config/events.json');
const { loadEvent } = require('../config/event-catalog.cjs');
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
  // Brackets are not assigned yet, so the live service must refuse to start.
  assert.throws(() => loadEvent(CLASH, catalog), /Invalid/);
});

test('arena configuration rejects duplicate locations and selector collisions', () => {
  const base = structuredClone(catalog.events[CLASH]);
  const withArenas = arenas => ({ events: { x: { ...base, arenas } } });
  assert.doesNotThrow(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1', locationIds:['l1']}, {key:'arena-2', name:'A2', locationIds:['l2']}]), {requireBrackets:false}));
  assert.throws(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1', locationIds:['l1']}, {key:'arena-2', name:'A2', locationIds:['l1']}]), {requireBrackets:false}), /arena location/);
  assert.throws(() => loadEvent('x', withArenas([{key:'beetles', name:'Clash', locationIds:[]}]), {requireBrackets:false}), /arena/);
  assert.throws(() => loadEvent('x', withArenas([{key:'arena-1', name:'A1'}]), {requireBrackets:false}), /arena/);
});

test('Clash OBS collections have one match bar per arena and only Clash URLs', () => {
  const dir = path.join(__dirname, '..', 'events/clash-at-the-commons');
  for (const [suffix, origin] of [['', 'https://ricklon.github.io'], ['_Local', 'http://localhost:8010']]) {
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'GSCRL_Clash_at_the_Commons_2026' + suffix + '.json'), 'utf8'));
    assert.equal(c.scene_order.length, 8);
    assert.equal(new Set(c.sources.map(s => s.uuid)).size, c.sources.length);
    const browsers = c.sources.filter(s => s.id === 'browser_source');
    for (const scene of c.sources.filter(s => s.id === 'scene')) {
      for (const item of scene.settings.items) assert.ok(browsers.some(b => b.uuid === item.source_uuid));
    }
    for (const b of browsers) {
      const url = new URL(b.settings.url);
      assert.equal(url.origin, origin);
      assert.ok(url.pathname.includes('/events/clash-at-the-commons/'));
      assert.ok(fs.existsSync(path.join(__dirname, '..', url.pathname.replace(/^\/gscrl-obs\//, '').replace(/^\//, ''))));
    }
    const arenas = browsers.filter(b => b.name.startsWith('Match Info')).map(b => new URL(b.settings.url).searchParams.get('arena'));
    assert.deepEqual(arenas, ['1', '2']);
  }
});
