// Generated from config/events.json by npm run sync:events. Do not edit.
const EventConfig = {
  "title": "GSCRL Clash at the Commons",
  "shortTitle": "Clash at the Commons",
  "season": "2026–27",
  "venue": "Bridgewater Commons Mall",
  "location": "Bridgewater, NJ",
  "address": "400 Commons Way, Bridgewater, NJ 08807",
  "venueNote": "Lower level, near Macy's",
  "eventUrl": "https://www.robotcombatevents.com/events/10700",
  "timezone": "America/New_York",
  "sponsors": [
    "FUBAR Labs",
    "ItGresa Robotics",
    "Repeat Robotics",
    "Warren UAS",
    "Just 'Cuz Robotics",
    "Turnabot"
  ],
  "arenas": [
    "Arena 1",
    "Arena 2"
  ],
  "days": {
    "1": {
      "date": "2026-12-12",
      "label": "Saturday, December 12",
      "badge": "Fight Day • Saturday, December 12, 2026",
      "classes": [
        "150g Fairyweight",
        "1lb Plastic Antweight",
        "1lb Antweight",
        "3lb Beetleweight"
      ],
      "defaultWeightClass": "1lb",
      "tournaments": {
        "fairyweight": null,
        "plasticAntweight": null,
        "antweight": null,
        "beetleweight": null
      }
    }
  },
  "schedule": [
    {
      "time": "10:00 AM EST",
      "name": "Doors open"
    },
    {
      "time": "TBD",
      "name": "Safety checks & registration"
    },
    {
      "time": "TBD",
      "name": "Fights begin — two arenas"
    },
    {
      "time": "TBD",
      "name": "Awards"
    },
    {
      "time": "7:00 PM EST",
      "name": "Event ends"
    }
  ]
};
// Legacy name used by the Mechanical Mayhem pages.
const MechanicalMayhem = EventConfig;
// Day defaults to Saturday and stays pinned throughout a live scene.
function getEventDay() { return new URLSearchParams(window.location.search).get('day') === '2' ? 2 : 1; }
function applyEventColor() {
  const color = new URLSearchParams(window.location.search).get('color');
  if (color && /^#?[0-9a-f]{6}$/i.test(color)) {
    const hex = '#' + color.replace('#', '');
    document.documentElement.style.setProperty('--gscrl-primary', hex);
    document.documentElement.style.setProperty('--glow-color', hex);
  }
}
// ?arena=1 or ?arena=2 names the arena a stream covers; anything else means none.
function getEventArena() {
  const index = Number(new URLSearchParams(window.location.search).get('arena')) - 1;
  return (EventConfig.arenas || [])[index] || '';
}
function arenaBadge(badge) { const arena = getEventArena(); return arena ? arena + ' • ' + badge : badge; }
