# GSCRL Clash at the Commons 2026

Official source: https://www.robotcombatevents.com/events/10700 (checked December 7, 2026).

Saturday, December 12, 2026, 10:00 AM – 7:00 PM EST, one day only.
Venue: Bridgewater Commons Mall, 400 Commons Way, Bridgewater, NJ 08807. The arena is on
the lower level, one store closer to mall center, near the Macy's end.

Classes: 150g Fairyweight, 1lb Plastic Antweight, 1lb Antweight, 3lb Beetleweight.
**Two arenas, each on its own YouTube stream.** Classes are shared: any class can fight in either arena.

Sponsors: FUBAR Labs, ItGresa Robotics, Repeat Robotics, Warren UAS, Just 'Cuz Robotics,
Turnabot. Edit `display.sponsors` in `config/events.json`, then run `npm run sync:events`.

Theme: the holiday award design (black robot body, Santa-hat red, white fur trim,
GSCRL red/blue hex logo, white grille teeth). It lives in `theme.css` and
`santa-hat.svg` in this folder, so other events are unaffected.

## How TrueFinals handles arenas

Arenas are TrueFinals **locations**. This comes from the TrueFinals v1 API spec.
- **Per bracket:** each bracket has its own locations (`GET /v1/tournaments/{id}/locations`).
  "Arena 1" in Ants and "Arena 1" in Beetles are separate locations with different IDs.
- **Fields:** a location has `id`, `name`, `activeGameID` (the fight in the arena now),
  `lastCompletedGameID` and `queue`.
- **Games:** each game records its location in `locationID`. TrueFinals sets it when you
  assign the game to a location or start it there.

The overlays match arenas by **location name**, so no IDs need copying:

> In **every** bracket (Fairies, Plants, Ants, Beetles), create exactly two locations
> named **Arena 1** and **Arena 2**. Then assign or start each fight at the location
> where it is actually fighting.

Matching ignores case and extra spaces. To use other names (for example "Cage A"),
add them to that arena's `locationNames` in `config/events.json`. If names can't be
used, pin exact IDs with `locationIds`. A fight with no location assigned appears on
neither arena's bar.

## Two streams: one OBS scene collection per arena

| Stream | Hosted collection | Local collection |
|---|---|---|
| Arena 1 | `GSCRL_Clash_at_the_Commons_2026_Arena1.json` | `GSCRL_Clash_at_the_Commons_2026_Arena1_Local.json` |
| Arena 2 | `GSCRL_Clash_at_the_Commons_2026_Arena2.json` | `GSCRL_Clash_at_the_Commons_2026_Arena2_Local.json` |

Each has 11 scenes, all pinned to that arena (Welcome, Waiting, Schedule, Overview, Awards and
Sponsors show "Arena N" in the date badge). The fight scenes use the Mechanical Mayhem layout:

- **Welcome, Waiting**
- **Fight:** the camera, with the live TrueFinals overlays on top:
  - **Arena N Match Bar** (`http://localhost:3000/matchbar.html?arena=arena-N`): a 1500×100
    source scaled 1.28× at the top, so it spans the full width. It shows the bots fighting in
    that arena now, or the next called fight there, with the arena's latest result.
  - **Arena N Next Up** (`overlay.html?arena=arena-N`), hidden: a large Now Fighting / Up Next /
    Last Result card (500×320 scaled 2.732×, just below the bar). Show it to introduce a fight.
  - **Clash … Bracket**, hidden: one TrueFinals bracket view per class.
- **Between Matches:** the camera with the Sponsors page over it.
- **Match Info (manual):** the static 1920×300 bar at y=780. Use it if TrueFinals is down.
- **Awards:** trophy photos, the 1st/2nd/3rd podium and today's classes (`event-info.html?view=awards`).
  Use it for breaks and the awards ceremony.
- **Schedule, Event Overview, Break Timer, Sponsors**
- **Camera - Arena N:** a component scene used by Fight and Between Matches. It ships empty
  because capture devices differ per PC.

Canvas: 1920×1080. In OBS, use Scene Collection > Import. Then, once per PC, open
**Camera - Arena N** and add the arena camera (**Video Capture Device**: the ATEM on Windows,
**V4L2** on Linux). Add the arena audio there too, choosing the ATEM's microphone explicitly
rather than the default input, so a laptop mic never goes out on the stream.
Tape each PC's network cable to the floor and table, with slack at the plug (see the show-day
notes).

Each arena runs on its own PC with its own OBS and its own live service at `localhost:3000`.
Two services with the same TrueFinals credentials share one rate limit, so give each PC its
own API key in `services/truefinals/.env` if you can. Both pollers back off on HTTP 429.

Hosted collections need this change merged to `main` so Pages publishes it. Local
collections need `npm run dev` (port 8010) running from the repository in WSL.

## TrueFinals live service

1. The four brackets are assigned in the catalog (December 11, 2026):

   | Division | TrueFinals bracket |
   |---|---|
   | Fairies | https://truefinals.com/tournament/c481d2a2f8d3442d |
   | Plants | https://truefinals.com/tournament/3a5a64b971974be2 |
   | Ants | https://truefinals.com/tournament/9919c273fccb4e08 |
   | Beetles | https://truefinals.com/tournament/6b15c921ba0b40e4 |

   Each bracket needs its **Arena 1** and **Arena 2** locations in TrueFinals. To change a
   bracket, run `npm run setup:truefinals -- clash-at-the-commons-2026`, then restart the service.
2. Run `npm run install:live` once. Put credentials in `services/truefinals/.env`,
   then run `npm run start:live`. It uses the catalog's `activeEvent` (`clash-at-the-commons-2026`).
3. Open http://localhost:3000/api/locations. Every bracket should list both locations, each
   with an `arena` of `arena-1` or `arena-2`. A `null` arena means that location's name
   doesn't match. Rename it in TrueFinals, or add the name to `locationNames`.
4. Before going live, start a test fight in each arena and confirm each stream's bar shows only its own fight.

### Show-day notes (December 12, 2026)

Results, the day's timeline and lessons for next time are in [SHOW-NOTES.md](SHOW-NOTES.md).

Learned while preparing Arena 1 and Arena 2. The arenas, the YouTube streams, TrueFinals and the
graphics all use the names **Arena 1** and **Arena 2**.

- **Location names must match exactly.** In a rehearsal, locations renamed "Black" and "Blue" matched
  neither bar: their fights showed nowhere. Keep "Arena 1" and "Arena 2", or add any other name to
  that arena's `locationNames` before using it.
- **Renamed locations take up to 10 minutes to appear.** The service caches location names
  (see the request budget below). To pick up a rename at once, restart the live service on
  **each** station; each station has its own cache.
- **A fight appears on the bar only once it is called or started** at that arena. One that is only
  queued there stays off the bar until then.
- **Keep one active fight per arena.** If two fights are active at the same arena, the bar shows
  only one. Finish or un-start a fight before starting the next one there.
- **Arena 2's red corner is on the right of its camera.** TrueFinals' first slot (red) shows on
  the left of the bar by default, so the Arena 2 Match Bar and Next Up URLs carry `&swap=true`.
  A station that imported Arena 2 before this change must add `&swap=true` to both URLs itself.
- **Rehearse with a throwaway bracket, not the event's.** Give it locations named Arena 1 and
  Arena 2, then run a temporary second copy of the service on another port that tracks only that
  bracket. It adds about one request every 10 seconds. With fights started in both arenas at once,
  each bar showed only its own.
- **Tape down network cables; after a drop, stop and start the stream.** At 14:42 a judge backed a
  chair into an Ethernet cable and pulled it out of its adapter, and both arena streams lost the
  internet. OBS logged `RTMP_Connect, failed to connect socket: No such host is known` and kept
  retrying, waiting longer between each try, so the streams stayed down about 15 minutes in all.
  Tape every network cable along the floor, with slack at the plug, away from chairs and walkways. If a stream drops, restore the network, then click
  **Stop Streaming** and **Start Streaming** rather than waiting for OBS's next retry. The local
  recording keeps running through a drop.
- **OBS 31+ positions sources from relative transforms.** If an imported scene draws as a small box
  at the canvas centre, re-import a collection fixed by `scripts/fix-obs-transforms.cjs`. A
  collection that OBS has already re-saved has wrong pixel positions too: restore them from the
  repository copy. Don't just recompute the relative values.

**Request budget:** for events with arenas, the service also fetches each bracket's
location list. It does this at startup and every 10 minutes, or within a minute when a game
references a new location. These calls share the existing rate-limited queue. If the
location fetch fails, the bars still update; that game just won't match an arena by name
until the retry.

## Static match bars (manual fallback)

`match-info.html?arena=1` and `?arena=2` add an ARENA 1 (red) or ARENA 2 (blue) tag.
Remove `hidecontrols=true` to edit players, bots, records, weight class, round, status and timer.
Or pass them in the URL, for example:
`match-info.html?arena=2&weightclass=3lb&redbot=Example&bluebot=Opponent&hidecontrols=true`.
