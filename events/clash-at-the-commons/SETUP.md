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

Each has 9 scenes, all pinned to that arena (Welcome, Waiting, Schedule, Overview, Awards and
Sponsors show "Arena N" in the date badge):

- **Welcome, Waiting**
- **Live Fight Bar:** `http://localhost:3000/matchbar.html?arena=arena-N`, 1920×48 at y=1032.
  It shows the bots fighting in that arena now, or the next called fight there, with the
  arena's latest result. Add this source to your camera scene.
- **Match Info (manual):** the static 1920×300 bar at y=780. Use it if TrueFinals is down.
- **Awards:** trophy photos, the 1st/2nd/3rd podium and today's classes (`event-info.html?view=awards`).
  Use it for breaks and the awards ceremony.
- **Schedule, Event Overview, Break Timer, Sponsors**

Canvas: 1920×1080. In OBS, use Scene Collection > Import, or with OBS closed run
`just import 1` or `just import 2` (`just import 2 local` for the local collection).
Add each arena's camera and audio. On show day, `just stream 2` starts the live service
and opens OBS on the Arena 2 collection; `just doctor` lists anything still missing.

- **One PC, two OBS instances:** both use `localhost`.
- **Two PCs:** run the TrueFinals service on one PC only, and never run two pollers with the
  same credentials. On the other PC, change the Live Fight Bar URL from `localhost` to that
  PC's LAN address, for example `http://192.168.1.20:3000/matchbar.html?arena=arena-2`.
  Allow port 3000 through its firewall.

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
2. Run `just setup` (or `npm run install:live`) once. Put credentials in `services/truefinals/.env`,
   then run `just live` (or `npm run start:live`). It uses the catalog's `activeEvent` (`clash-at-the-commons-2026`).
3. Open http://localhost:3000/api/locations. Every bracket should list both locations, each
   with an `arena` of `arena-1` or `arena-2`. A `null` arena means that location's name
   doesn't match. Rename it in TrueFinals, or add the name to `locationNames`.
4. Before going live, start a test fight in each arena and confirm each stream's bar shows only its own fight.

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
