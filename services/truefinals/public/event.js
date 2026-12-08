// Shared selection keeps stable OBS URLs working across event transitions.
window.selectTournament = function (tournaments) {
  const requested = new URLSearchParams(location.search).get('tournament')?.toLowerCase();
  if (requested) {
    return tournaments.find(t => t.tournamentId === requested
      || t.division?.key === requested || t.division?.aliases?.includes(requested));
  }
  return tournaments.find(t => t.nowFighting.length)
    || tournaments.find(t => t.upNext.length)
    || tournaments.filter(t => t.result.length)
      .sort((a, b) => (b.result[0].endTime || 0) - (a.result[0].endTime || 0))[0]
    || tournaments[0];
};

// Arena pinning: ?arena=arena-1 shows only games at that arena, across every
// division. TrueFinals locations belong to one bracket, so a game matches by its
// location name (the arena name or a catalog locationNames alias, ignoring case
// and spacing) or by an explicit catalog locationIds entry. An unknown arena, or
// a game at another location, never shows. Returns null when no arena is requested.
// Keep the matching rule in step with arenaForLocation in config/event-catalog.cjs.
window.selectArenaGames = function (tournaments, event) {
  const requested = new URLSearchParams(location.search).get('arena')?.toLowerCase();
  if (!requested) return null;
  const normalize = name => String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const arena = event?.arenas?.find(a => a.key === requested);
  const ids = new Set(arena?.locationIds ?? []);
  const names = new Set(arena ? [arena.name, ...(arena.locationNames ?? [])].map(normalize) : []);
  const atArena = g => ids.has(g.locationID) || (!!g.locationName && names.has(normalize(g.locationName)));
  const pick = list => tournaments.flatMap(t => (t[list] ?? []).filter(atArena));
  return {
    nowFighting: pick('nowFighting'),
    upNext: pick('upNext'),
    result: pick('result').sort((a, b) => (b.endTime || 0) - (a.endTime || 0)),
  };
};
