require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const path = require('path');
const { poll, getStory, buildMatchLog, listLocations } = require('./poller');
const { loadEvent, arenaForLocation } = require('./config');

const PORT = process.env.PORT || 3000;
const event = loadEvent();
const TOURNAMENT_IDS = event.divisions.map(d => d.tournamentId);

if (!process.env.TRUEFINALS_USER_ID || !process.env.TRUEFINALS_API_KEY) {
  console.error('Missing TRUEFINALS_USER_ID or TRUEFINALS_API_KEY in .env');
  process.exit(1);
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/api/event', (req, res) => res.json(event));

app.get('/api/story', async (req, res) => {
  const story = getStory(TOURNAMENT_IDS);
  res.json({ ...story, event, tournaments: story.tournaments.map(t => ({
    ...t, division: event.divisions.find(d => d.tournamentId === t.tournamentId),
  })) });
});

// Each entry names its arena (by location, as the overlays match it) and its division, so the
// match log can make per-arena YouTube chapters. The response stays an array.
app.get('/api/matchlog', async (req, res) => {
  res.json(buildMatchLog(TOURNAMENT_IDS).map(entry => ({
    ...entry,
    arena: arenaForLocation(event, entry.locationID, entry.locationName)?.key ?? null,
    division: event.divisions.find(d => d.tournamentId === entry.tournamentId)?.name ?? null,
  })));
});

app.get('/api/locations', (req, res) => {
  res.json(listLocations(TOURNAMENT_IDS).map(location => ({
    ...location,
    arena: arenaForLocation(event, location.locationID, location.name)?.key ?? null,
  })));
});

// Check for a due 10-second polling cycle without blocking browser responses.
// Location names are fetched only for events with arenas, to spare the request budget.
const POLL_OPTIONS = { withLocations: Boolean(event.arenas?.length) };
setInterval(() => poll(TOURNAMENT_IDS, POLL_OPTIONS), 1000);
poll(TOURNAMENT_IDS, POLL_OPTIONS); // initial fetch

app.listen(PORT, () => {
  console.log(`gscrl-truefinals running on http://localhost:${PORT}`);
  console.log(`Tracking tournaments: ${TOURNAMENT_IDS.join(', ')}`);
  console.log(`Event: ${event.name} (${event.id})`);
  console.log(`Overlay: http://localhost:${PORT}/overlay.html`);
  console.log(`Story API: http://localhost:${PORT}/api/story`);
});
