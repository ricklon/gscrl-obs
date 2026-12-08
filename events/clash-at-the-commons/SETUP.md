# GSCRL Clash at the Commons 2026

Official source: https://www.robotcombatevents.com/events/10700 (checked December 7, 2026).

Saturday, December 12, 2026, 10:00 AM – 7:00 PM EST, one day only.
Venue: Bridgewater Commons Mall, 400 Commons Way, Bridgewater, NJ 08807. The arena is on
the lower level, one store closer to mall center, near the Macy's end.

Classes: 150g Fairyweight, 1lb Plastic Antweight, 1lb Antweight, 3lb Beetleweight.
**Two arenas**, with classes shared between them: any class can fight in either arena.

Sponsors: FUBAR Labs, ItGresa Robotics, Repeat Robotics, Warren UAS, Just 'Cuz Robotics,
Turnabot. Edit `display.sponsors` in `config/events.json`, then run `npm run sync:events`.

Theme: the holiday award design (black robot body, Santa-hat red, white fur trim,
GSCRL red/blue hex logo, white grille teeth). It lives in `theme.css` and
`santa-hat.svg` in this folder, so other events are unaffected.

## Local OBS setup

Run from the repository inside WSL:

    npm run dev

Open http://localhost:8010/events/clash-at-the-commons/index.html on Windows.
In OBS, use Scene Collection > Import and select `GSCRL_Clash_at_the_Commons_2026_Local.json`.
Keep the local server running while OBS uses these scenes.

The collection has 8 scenes: Welcome, Waiting, Match Info — Arena 1,
Match Info — Arena 2, Schedule, Event Overview, Break Timer, and Sponsors.
Canvas: 1920×1080. Match bars: 1920×300 at y=780. Timer: 400×450, centered.
Add camera and audio sources for each arena feed.

## Hosted setup

Once this is on `main`, the Pages workflow publishes it. Then import
`GSCRL_Clash_at_the_Commons_2026.json`. Hosted URLs start with
https://ricklon.github.io/gscrl-obs/events/clash-at-the-commons/.

## Static match bars (manual)

`match-info.html?arena=1` and `?arena=2` add an ARENA 1 (red) or ARENA 2 (blue) tag.
Arena values other than 1 or 2 show no tag.
Remove `hidecontrols=true` to edit players, bots, records, weight class, round, status and timer.
Or pass them in the URL, for example:
`match-info.html?arena=2&weightclass=3lb&redbot=Example&bluebot=Opponent&hidecontrols=true`.

## TrueFinals live data, per arena

1. Create the four brackets in TrueFinals, then assign them:
   `npm run setup:truefinals -- clash-at-the-commons-2026`.
   The catalog ships with `tournamentId: null`. The live service refuses to start until
   all four brackets are assigned. The static pages work without them.
2. In TrueFinals, set up two locations (one per arena) and assign games to them as you call them.
3. Start the service with `npm run start:live`. It uses the catalog's `activeEvent`, which is
   `clash-at-the-commons-2026`. Once a game has been called in each arena, open
   http://localhost:3000/api/locations. It lists each TrueFinals `locationID` with its game
   counts and brackets. It reads cached data only and makes no extra TrueFinals requests.
4. Copy those IDs into `arenas[].locationIds` for `clash-at-the-commons-2026` in
   `config/events.json`, then restart the live service.
5. Live browser sources:
   - `http://localhost:3000/matchbar.html?arena=arena-1`
   - `http://localhost:3000/matchbar.html?arena=arena-2`

   The same `?arena=` works on `overlay.html`. An arena bar shows fights from any weight class,
   but only fights at that arena's locations. An unmapped or misspelled arena shows nothing,
   never the other arena's fight. Without `?arena=`, the overlays behave as before
   (`?tournament=fairies|plants|ants|beetles`, or automatic selection).
