# Aurora Flight Strips

Digital flight strips for IVAO air traffic controllers, on an iPad or any browser. The tool reads traffic, flight
plans and labels from the **IVAO Aurora** client and lets you work the strips by touch: assume a flight, set level,
speed, heading and waypoint, hand it over to the next controller.

It is an unofficial third-party tool, not affiliated with IVAO, and for flight simulation only.

- User manual: [English](docs/MANUAL.en.md) · [Deutsch](docs/MANUAL.de.md)
- Works at any airport: airports are profiles (runways, seats, SIDs, stands, gates ...), set up in a wizard and shared
  through a library. Frankfurt (EDDF) ships with a complete profile: [airports/EDDF.json](airports/EDDF.json).
- Unofficial and unsupported by IVAO. Aurora's "3rd Party Software Access" is what it talks to.

## How it fits together

```
iPad (browser) ──HTTPS──> relay ──WebSocket── AuroraAgent.exe ──TCP 1130──> IVAO Aurora
   or, without a relay:  iPad ──HTTP──> AuroraConnector.exe (on the Aurora PC) ──TCP 1130──> IVAO Aurora
```

Aurora speaks plain TCP on port 1130, not WebSocket, so something on the Aurora PC has to bridge it. Two ways:

1. **Relay** (recommended for controllers): a small server runs the website; the controller starts the small
   `AuroraAgent.exe` on the Aurora PC and opens the link or QR code on the iPad. Nothing to install on the iPad, no
   shared network needed. One backend process per session. See [deploy/ANLEITUNG.md](deploy/ANLEITUNG.md) to host one.
2. **Local connector**: `AuroraConnector.exe` (or `npm run dev`) on the Aurora PC serves the same page on the local
   network.

## Development

Requirements: Node.js 22+.

```powershell
npm run install:all     # backend + frontend dependencies
npm run mock:aurora     # a fake Aurora on port 1130 with sample traffic (no Aurora needed)
npm run dev             # backend (port 4000) + Vite frontend (port 5173)
```

The backend connects to `127.0.0.1:1130` by default - the mock or a real Aurora (`AURORA_HOST`/`AURORA_PORT`, see
[backend/.env.example](backend/.env.example)). Stop a real Aurora's port first if you run the mock on the same PC.

Builds:

| Command | Result |
|---|---|
| `npm run build:exe` | `release/AuroraConnector.exe` (Windows, bundled with pkg) |
| `npm run build:agent -- https://<your-relay>` | `release/AuroraAgent.exe` for your relay |
| `npm run pack:relay` | relay image + `release/relay-deploy/` (compose file, instructions) |
| `npm run build:manuals` | the manuals as PDF (`docs/MANUAL.*.pdf`; needs Edge or Chrome) |
| `docker compose up -d --build` | the relay with HTTPS (Caddy), see [.env.example](.env.example) |

Checks (no framework): a backend module with a self-check runs it when started directly, for example
`node backend/src/airportProfile.js` or `node backend/src/gates.js`; the frontend ones are the `*.check.mjs` files
(`node frontend/src/airport/importTables.check.mjs`).

## Airport profiles

A profile is one JSON file (schema in [backend/src/airportProfile.js](backend/src/airportProfile.js), every field is
checked when it is read). Besides runways, seats and go-around data it can carry:

- `stands` - parking positions `[{ "id": "A12", "lat": 50.04, "lon": 8.57 }]`: a parked aircraft gets its gate from its position.
- `gates.airlines` - which gates an airline uses: `{ "DLH": { "name": "Lufthansa", "gates": ["A15-25", "B20", "H10/S", "V106-270/R"] } }`.
  A gate is a stand, a block or a whole pier; `/S` and `/N` mark gates for flights from Schengen / non-Schengen
  airports, `/R` a remote stand used only when nothing else is. `gates.superHeavy` lists stands for A380-class aircraft,
  `gates.apronSouth` the pier letters of the south apron. The gate draw ([backend/src/gates.js](backend/src/gates.js))
  picks from these and snaps the result to a real stand. All optional.
- `procedures.sidTable` - the SIDs by their first waypoint, `frequencies` - published frequencies per station.

The setup wizard in the app fills a profile page by page (runways and the position come from public airport data, stands
from OpenStreetMap on request) and can share it with everybody through the relay's library.

## Data sources

- Airport and runway lists: [OurAirports](https://ourairports.com/data/) (public domain). Stands fetched by the wizard:
  © OpenStreetMap contributors (ODbL).
- Airline radiotelephony callsigns: the FAA's ICAO designators list (`FAA_ICAO_Telephony.json`, `npm run fetch:telephony`).
- The Frankfurt profile (stands, SIDs, frequencies, gate preferences) was compiled from the German AIP of DFS and is
  meant for flight simulation. Check the AIP's terms before using it for anything else.

## Repository layout

```
backend/            Node.js (Express + Socket.io): Aurora client, strips, airport profiles, relay (backend/src/relay)
frontend/           React 18 + Vite + Tailwind: the strip board and the setup wizard
airports/           shipped airport profiles
scripts/            build helpers (exe, agent, relay package, manuals, data lists)
deploy/             hosting a relay (Caddy, compose, instructions - German)
docs/               manuals; DEVELOPMENT-NOTES.de.md is the long German development log
```

## License

[MIT](LICENSE)
