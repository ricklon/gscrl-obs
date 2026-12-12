// Credentials are loaded by server.js before this module.
const https = require('https');

const BASE_URL = 'https://truefinals.com/api';
const HEADERS = {
  'x-api-user-id': process.env.TRUEFINALS_USER_ID,
  'x-api-key': process.env.TRUEFINALS_API_KEY,
};

// Target four division game requests per 10 seconds. The upstream quota is
// unconfirmed; all calls share this queue and honor HTTP 429 backoff.
const REQUEST_INTERVAL_MS = 2500;
const POLL_INTERVAL_MS = 10000;
let requestQueue = Promise.resolve();
let nextRequestAt = 0;
const PLAYERS_TTL_MS = 10 * 60 * 1000;
// Location names are refetched early (at most once a minute) when a game
// references a location the cache has not seen, e.g. one created mid-event.
const LOCATIONS_RETRY_MS = 60 * 1000;

function apiFetch(path) {
  const result = requestQueue.then(async () => {
    await new Promise(resolve => setTimeout(resolve, Math.max(0, nextRequestAt - Date.now())));
    nextRequestAt = Date.now() + REQUEST_INTERVAL_MS;
    return request(path);
  });
  requestQueue = result.catch(() => {});
  return result;
}

function request(path) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + path);
    const req = https.get({ hostname: url.hostname, path: url.pathname + url.search, headers: HEADERS }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try { resolve(JSON.parse(data)); } catch (e) { reject(new Error('JSON parse error')); }
        } else {
          if (res.statusCode === 429) {
            const retryAfter = res.headers?.['retry-after'];
            const seconds = Number(retryAfter);
            const delay = retryAfter && Number.isFinite(seconds)
              ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
            nextRequestAt = Math.max(nextRequestAt, Date.now() +
              (Number.isFinite(delay) && delay > 0 ? delay : 60000));
          }
          reject(new Error(`TrueFinals HTTP ${res.statusCode}`));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, () => { req.destroy(new Error('Request timeout')); });
  });
}

// Per-tournament static data (title + players) — primed on first fetch, refreshed periodically
const staticCache = {}; // { [id]: { title, players: {id->name}, fetchedAt } }

async function getStatic(tournamentId) {
  const entry = staticCache[tournamentId];
  if (entry && Date.now() - entry.fetchedAt < PLAYERS_TTL_MS) return entry;

  // Full fetch — only happens at startup and every 10 min
  const t = await apiFetch(`/v1/tournaments/${tournamentId}`);
  const players = Object.fromEntries(t.players.map(p => [p.id, p.name]));
  const fresh = { title: t.title, players, fetchedAt: Date.now() };
  staticCache[tournamentId] = fresh;
  console.log(`[poller] primed static cache for "${t.title}" (${t.players.length} players)`);
  return fresh;
}

// TrueFinals locations (arenas) belong to one tournament, so the same arena has
// a different location ID in each bracket. Names let overlays match them.
const locationCache = {}; // { [id]: { names: {locationID->name}, fetchedAt, failed } }

async function getLocations(tournamentId, games) {
  const entry = locationCache[tournamentId];
  const age = entry ? Date.now() - entry.fetchedAt : Infinity;
  const unknown = games.some(g => g.locationID && !entry?.names[g.locationID]);
  const fresh = entry && age < (entry.failed ? LOCATIONS_RETRY_MS : PLAYERS_TTL_MS)
    && !(unknown && age >= LOCATIONS_RETRY_MS);
  if (fresh) return entry.names;
  try {
    const list = await apiFetch(`/v1/tournaments/${tournamentId}/locations`);
    locationCache[tournamentId] = { names: Object.fromEntries(list.map(l => [l.id, l.name])), fetchedAt: Date.now() };
  } catch (err) {
    // Keep known names; a location failure must not hold up the division's games.
    console.error('[poller] locations fetch error:', err.message);
    locationCache[tournamentId] = { names: entry?.names ?? {}, fetchedAt: Date.now(), failed: true };
  }
  return locationCache[tournamentId].names;
}

function buildStory(games, players, locations = {}) {
  function slotName(slot) {
    return slot?.playerID ? (players[slot.playerID] ?? 'Unknown') : 'TBD';
  }

  function gameMatchup(game) {
    return {
      id: game.id,
      name: game.name,
      player1: slotName(game.slots[0]),
      player2: slotName(game.slots[1]),
      score1: game.slots[0]?.score ?? 0,
      score2: game.slots[1]?.score ?? 0,
      checkedIn1: !!game.slots[0]?.checkInTime,
      checkedIn2: !!game.slots[1]?.checkInTime,
      locationID: game.locationID,
      locationName: locations[game.locationID] ?? null,
      resultAnnotation: game.resultAnnotation ?? null,
      winnerPlacement: game.winnerPlacement ?? null,
      loserPlacement: game.loserPlacement ?? null,
      endTime: game.endTime ?? null,
    };
  }

  const nowFighting = games.filter(g => g.state === 'active').map(gameMatchup);
  const upNext = games.filter(g => g.state === 'called').map(gameMatchup);

  const done = games
    .filter(g => g.state === 'done' && g.endTime && g.resultAnnotation !== 'BY')
    .sort((a, b) => b.endTime - a.endTime);

  const result = done.slice(0, 3).map(game => {
    const winnerSlot = game.slots.find(s => s.slotState === 'winner');
    const winner = winnerSlot ? (players[winnerSlot.playerID] ?? null) : null;
    return { ...gameMatchup(game), winner };
  });

  return { nowFighting, upNext, result, updatedAt: Date.now() };
}

let cache = null;
let rawCache = {}; // { [tournamentId]: { games, players } } — for matchlog
let lastFetch = 0;
let inFlight = null;

function getStory(tournamentIds) {
  const current = cache ?? { ok: false, tournaments: [] };
  return { ...current, tournaments: tournamentIds.flatMap(id =>
    current.tournaments.filter(t => t.tournamentId === id)) };
}

async function poll(tournamentIds, { withLocations = false } = {}) {
  const now = Date.now();
  if (inFlight) return inFlight;
  if (now - lastFetch < POLL_INTERVAL_MS) return cache;

  lastFetch = now;
  inFlight = (async () => {
    await Promise.all(tournamentIds.map(async (id) => {
      try {
        const { title, players } = await getStatic(id);
        const games = await apiFetch(`/v1/tournaments/${id}/games`);
        rawCache[id] = { games, players };
        const locations = withLocations ? await getLocations(id, games) : {};
        const story = { tournamentId: id, tournamentTitle: title, ...buildStory(games, players, locations) };
        // Publish immediately; an unrelated slow or failed division cannot hold this up.
        const stories = (cache?.tournaments ?? []).filter(t => t.tournamentId !== id);
        cache = { ok: true, tournaments: [...stories, story], fetchedAt: Date.now() };
      } catch (err) {
        console.error('[poller] fetch error:', err.message);
        cache = cache ?? { ok: false, error: err.message, tournaments: [] };
      }
    }));
    return cache;
  })().finally(() => { inFlight = null; });

  return inFlight;
}

function buildMatchLog(tournamentIds) {
  const entries = [];

  for (const id of tournamentIds) {
    const raw = rawCache[id];
    if (!raw) continue;
    const { games, players } = raw;
    const { title } = staticCache[id] ?? {};

    for (const g of games) {
      if (!g.activeSince) continue; // never fought (bye, unavailable)
      const isBye = g.resultAnnotation === 'BY';
      if (isBye) continue;

      const winnerSlot = g.slots.find(s => s.slotState === 'winner');
      const winner = winnerSlot ? (players[winnerSlot.playerID] ?? null) : null;
      const m = g.name && g.name.match(/^([WL]):(\d+)-/);
      const bracket = m ? (m[1] === 'W' ? 'Winners' : 'Losers') : '';
      const round = m ? `Round ${m[2]}` : g.name;

      entries.push({
        tournamentId: id,
        tournamentTitle: title ?? id,
        gameId: g.id,
        name: g.name,
        bracket,
        round,
        player1: players[g.slots[0]?.playerID] ?? 'TBD',
        player2: players[g.slots[1]?.playerID] ?? 'TBD',
        winner,
        method: g.resultAnnotation ?? null,
        state: g.state,
        activeSince: g.activeSince,  // ms epoch — match started
        endTime: g.endTime ?? null,  // ms epoch — match ended (null if still active)
        // Where it was fought, so the log can be split per arena (cached names; no extra request).
        locationID: g.locationID ?? null,
        locationName: (g.locationID && locationCache[id]?.names?.[g.locationID]) ?? null,
      });
    }
  }

  entries.sort((a, b) => a.activeSince - b.activeSince);
  return entries;
}

// Locations per tournament, from cached location lists and fetched games, for
// checking arena setup. Uses cached data only; it never makes an upstream request.
function listLocations(tournamentIds) {
  const entries = [];
  for (const id of tournamentIds) {
    const names = locationCache[id]?.names ?? {};
    const games = rawCache[id]?.games ?? [];
    const byId = new Map(Object.entries(names).map(([locationID, name]) => [locationID, { name, games: 0, active: 0 }]));
    for (const g of games) {
      if (!g.locationID) continue;
      const entry = byId.get(g.locationID) ?? { name: null, games: 0, active: 0 };
      entry.games++;
      if (g.state === 'active' || g.state === 'called') entry.active++;
      byId.set(g.locationID, entry);
    }
    const tournamentTitle = staticCache[id]?.title ?? id;
    for (const [locationID, entry] of byId) entries.push({ tournamentId: id, tournamentTitle, locationID, ...entry });
  }
  return entries;
}

module.exports = { poll, getStory, buildMatchLog, listLocations };
