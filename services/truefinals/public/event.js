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

// Arena pinning: ?arena=arena-1 shows only games at that arena's TrueFinals
// locations, across every division. An unknown or unmapped arena shows nothing
// rather than another arena's fight. Returns null when no arena is requested.
window.selectArenaGames = function (tournaments, event) {
  const requested = new URLSearchParams(location.search).get('arena')?.toLowerCase();
  if (!requested) return null;
  const arena = event?.arenas?.find(a => a.key === requested);
  const ids = new Set(arena?.locationIds ?? []);
  const pick = list => tournaments.flatMap(t => (t[list] ?? []).filter(g => ids.has(g.locationID)));
  return {
    nowFighting: pick('nowFighting'),
    upNext: pick('upNext'),
    result: pick('result').sort((a, b) => (b.endTime || 0) - (a.endTime || 0)),
  };
};
