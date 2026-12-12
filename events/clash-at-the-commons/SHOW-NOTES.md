# Clash at the Commons 2026: show notes

Saturday, December 12, 2026. Two arenas, each on its own PC, OBS and YouTube stream: Arena 1 on
the Windows PC, Arena 2 on the Linux laptop. Setup and operating details are in
[SETUP.md](SETUP.md); this file records how the day went and what to change next time.

## Results

| Class | 1st | 2nd | 3rd |
|---|---|---|---|
| Beetles | Derpier | Banana Peeler | Sting Operation |
| Ants | Spoonbill | Banana Blitz | Sarissa |
| Plants | Tiger Claw | Plantpile2 | Jersey Devil |
| Fairies | Banana for Scale | Unevenflow | 4th Dimension |

- Beetles, Ants and Plants were double elimination. Each grand final was one sudden-death fight
  with no reset, so Spoonbill and Tiger Claw won from the losers' bracket in a single fight.
- 3rd place is the loser of each losers' bracket final.
- Fairies was a round robin, stopped after 11 of 15 fights. Banana for Scale finished 4–0. Monkey
  Business, Unevenflow and 4th Dimension were tied at 2–2, so 2nd went to a rumble: Monkey Business
  was counted out first and 4th Dimension second, both for no motion. The rumble is not in
  TrueFinals.

Per-arena results lists, ready to paste into each YouTube description, are in
[results/](results/). Times there are written `11.05 AM` because YouTube turns `11:05` into a
link to that point in the video.

## Timeline

| Time | Event |
|---|---|
| 10:26 | Arena 1 streaming and recording |
| 10:45 | Official start |
| 11:05 | First fights, both arenas |
| 11:46 | Arena 1 OBS window froze after its WebSocket settings were saved; stream and recording kept running |
| 12:09 | Arena 1 OBS force-closed and restarted; about 1 minute off air |
| 12:10 | ATEM camera came back black; fixed by replugging its USB and Deactivate/Activate on the source |
| 12:41–1:24 | Lunch break |
| 2:42–2:57 | Both streams offline: a judge's chair pulled an Ethernet cable out of its adapter |
| 4:53 | Last Arena 2 fight; everything after ran in Arena 1 |
| 6:24–6:38 | Grand finals: Plants, Beetles, Ants; Fairies rumble for 2nd |
| 6:46 | Arena 1 stream and recording stopped |

99 fights in TrueFinals (53 tagged Arena 1, 46 Arena 2), plus the rumble.

## Pace

- Each arena started a new fight about every 6 minutes (Arena 1 averaged 6:12 start to start,
  Arena 2 5:56), about 10 fights an hour per arena.
- TrueFinals fight times run from Start to the result being entered, so they include setup and
  judging. KOs averaged about 4–6 minutes, judges' decisions about 7. Very short or very long
  times are data-entry timing, not fights.
- The 20-minute cool-down only mattered at the end, when a few robots fought in a row. With
  one arena left it rarely held anything up.

## What went wrong, and what to do next time

- **OBS WebSocket settings froze the window.** Saving Tools > WebSocket Server Settings during the
  stream hung the OBS window for good; only a force-close fixed it. Set the WebSocket password
  before going live and don't open that dialog during a stream.
- **ATEM USB video stalled.** It logged occasional decode errors all morning, and after the OBS
  restart it showed black. Fix: replug the ATEM's USB, then double-click the source, Deactivate,
  wait, Activate.
- **Network cable pulled out.** Covered in SETUP.md: tape cables down with slack, and after a drop
  restore the network and Stop/Start Streaming instead of waiting for OBS's retries. The local
  recording ran through the drop, so the missing 15 minutes are on disk.
- **Fights tagged with the wrong arena or none.** Kilico vs Derpier was fought in Arena 2 but
  tagged Arena 1 (corrected by hand in the results lists). Several called fights had no location,
  so they didn't show on the fight bar until one was set. Set the location when calling each fight.
- **Things outside TrueFinals don't show on the bar.** For the rumble, hide the Match Bar and Next
  Up and show the camera clean.
- **Stopped round robins and grand-final resets.** If a round robin ends early or a bracket skips
  the reset, close the remaining games in TrueFinals so the Next Up card doesn't keep offering them.
- **The live service needs a restart for server changes** (for example the per-arena match log).
  Do it between fights or on a scene without the bar; the bar recovers in 10–20 seconds.

## Ideas for the next event

- **Focus card.** A laminated, matte card for the arena floor with a Siemens star and text in
  shrinking sizes (`GSCRL ARENA 1` down to small print). Put one in the centre and one in a far
  corner, focus on it, then switch the camera to manual focus so it doesn't hunt on robots or wall
  reflections. Add an OBS "Focus check" scene that zooms the camera 2–3× on the card, and a
  card-in, check, card-out step to the pre-show checklist.
- **Camera mounts.** Clamp-on mounts (super clamp plus articulating arm) that hold their aim when
  bumped, ideally not on the arena frame, which shakes on hits. Lens close to the polycarbonate
  with black cloth around it to cut reflections. A high-corner view at about 45°, or a safe
  overhead rig. Tape-mark the positions so setup repeats, and tether anything overhead.
- **Chapters from the YouTube Data API.** The match log makes per-arena chapters
  (`matchlog.html?arena=arena-N`); posting them automatically needs the YouTube Data API with the
  channel's sign-in. The stream key can't do it.

## Recordings (Arena 1 PC)

In the Arena 1 PC's Documents folder (OneDrive):

- `2026-12-12 10-26-30.mkv`: 10:26 to 12:09, ending at the OBS force-close
- `2026-12-12 12-09-54.mkv`: 12:09 to 6:46, including the 2:42–2:57 network outage
