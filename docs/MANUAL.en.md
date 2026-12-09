# Aurora Flight Strips - Manual (English)

Digital flight strips for IVAO controllers, on an iPad (or any browser). The tool reads the traffic, flight plans and
labels from your IVAO Aurora client and lets you work the strips by touch: assume a flight, set level, speed, heading and
waypoint, hand it to the next controller. It is an unofficial third-party tool and is not affiliated with IVAO.
For flight simulation only.

> Contact: problems `support@lineupandwait.de` - feature requests `featurerequest@lineupandwait.de`
> Start page (download, status): <https://aurora-flight-strips.duckdns.org>

## 1. What you need

- A Windows PC that runs **IVAO Aurora** (the ATC client).
- An iPad (Safari) or any current browser with internet access. It does not have to be on the same network as the PC.
- About five minutes the first time.

## 2. Set up (relay, recommended)

1. In Aurora, set **3rd Party Software Access** to **YES** (Aurora settings, `F7 → Other`).
2. Open <https://aurora-flight-strips.duckdns.org> on the PC and choose **Download AuroraAgent.exe**. Start it.
3. Windows may say "Windows protected your PC", because the file is not signed. Choose **More info → Run anyway**.
   To be sure the file is the right one, open **Verify the download** on the start page and compare the SHA-256 value
   with the result of `Get-FileHash .\AuroraAgent.exe` in PowerShell.
4. The agent opens a page with a **QR code**. Scan it with the iPad camera and open the link in Safari.
5. In Safari choose **Share → Add to Home Screen**. The tool then opens like an app.
6. Keep the agent window open while you control.

**The link is your access.** Anyone who has your link can control your Aurora through the tool. Do not share it. If it
leaked, delete the file named in the agent window and start the agent again to get a new address.

## 3. The board

- **Header (always visible):** time, ATIS, wind with headwind/crosswind per runway, QNH, VMC/IMC (or LVO) and the two
  status lights **Server connected** and **Aurora connected**. If Aurora is not connected, nothing on the board is live.
- **Position:** `Delivery`, `Apron`, `Tower`, `Approach`, and below them the seats of your airport. Your choice is
  stored on this device only and decides which controls you can use.
- **Runway configuration:** the buttons (for example `RWY 26 / RWY 08`) are shared by everybody at the airport. If the
  ATIS suggests another direction, a button offers it. It is never switched automatically.
- **Lists:** `INBOUND` and `OUTBOUND` for your airport, and the `STANDBY QUEUE`. Drag the handle on a strip to reorder;
  the order is shared with the other controllers.
- **Buttons:** `ONLINE STATIONS` (who is online), `XFER-FILTER` (whom you may hand over to), `SOUNDS`, `DARK MODE`,
  `GLOBAL LIST` (all traffic in range), `ONLY MINE` (only your own flights), `MENU` (settings).

## 4. Working a strip

- **ASSUME** takes the flight over; the other controls unlock after that.
- **FL** opens a round picker: the centre key enters a level on a number pad, the six segments are `Runway`, `Low`,
  `Mid`, `High 1`, `High 2` and `Top`. The level is written to the flight's label in Aurora.
- **SPD**: presets or number pad, then `OK`, or finish with `-` / `+`. **HDG**, **WPT** (with suggestions from the
  routes of traffic in range) and **SQK** (requests a new squawk) work the same way.
- **NEXT ATC / XFER** hands the flight over, **→ QUEUE** parks it in the standby queue, **CLR LBL** clears the labels the
  tool wrote.
- **EMERG** marks an emergency for everybody.
- Flights that are not yours are shown dimmed. Warnings and sounds: **MENU → WARNINGS & SOUND**.

Frankfurt (EDDF) has extra fields (gate, apron area, crossing points). Other airports get what their profile contains.

## 5. Settings

**MENU** opens seven tabs: `VIEW`, `HEADER & COLORS`, `QUICK SELECT`, `WARNINGS & SOUND`, `OPERATION & TEAM`, `AIRPORT`,
`DIAGNOSTICS`. Settings are stored per device. **Language:** under `VIEW` (English by default, German available; the
page reloads when you change it).

## 6. Another airport

Frankfurt (EDDF) is built in. For any other airport:

1. **MENU → AIRPORT**, type the ICAO code and choose **LOOK UP**.
2. The tool looks in this order: a profile that ships with the tool, a profile somebody already shared in the **shared
   library**, public airport data. Then the setup wizard opens.
3. In the wizard every value says where it comes from: **AUTO** (fetched from public data) or **CHECK** (fetched or
   guessed, please look at it). Everything can be changed.
4. Steps: **Airport**, **Runways**, **Stations**, **Seats** (these four are required), then **Runway details**,
   **Go-around**, **VFR**, **Taxi & pushback**, **SID & STAR**, **Stands**. You may skip the optional steps; the profile
   is then marked incomplete.
5. **Stands** can be fetched from OpenStreetMap with one click (only the airport position is sent). SID/STAR tables and
   stands can also be imported from a CSV or JSON file.
6. **SHARE, SAVE AND USE** shares the airport with everybody (an optional name or IVAO VID can be shown as author);
   **SAVE AND USE** keeps it on this connector only.

**Rules of the shared library.** A new airport is live at once, marked as community and not reviewed. Single values (a
SID name, a stand, a station) can be changed by anyone. Anything that deletes or rebuilds (runways, configurations,
seats, a different position, more than 30 % changed) and every change to a verified profile waits for the operator.
Until he decides, you see your own version and everybody else sees the previous one. Earlier versions are kept (20
revisions).

**Airport file:** `SAVE AS FILE` and `LOAD FILE` pass an airport on as a file. `BACK TO EDDF` returns to the built-in
Frankfurt profile.

## 7. Limits you should know

- Profiles of other airports are **community data**, not verified. Check runways, headings and stations.
- The agent is not code-signed (Windows warns on first start).
- Everything you do on the board goes through Aurora; if Aurora refuses a command you see an error message.
- The relay is a small private server with a limited number of simultaneous users. The tool has no login: the link is
  the access.
- Not an official IVAO product, and for flight simulation only. Never use it for real-world navigation.

## 8. Privacy in short

The relay sees your IP address and the Aurora data it forwards (kept in memory only, not stored). Settings profiles are
stored on the server under a random session ID. The optional author name of a shared airport is public. Details:
**Privacy** on the start page (German and English).

## 9. Troubleshooting

| Problem | What to try |
|---|---|
| "No Aurora agent connected" | Start AuroraAgent.exe on the PC; the page reloads itself every 5 seconds. |
| Header shows Aurora not connected | In Aurora, set 3rd Party Software Access to YES; restart the agent. |
| QR page lost | Press ENTER in the agent window to open it again. |
| Windows warning | **More info → Run anyway** (the file is not signed). |
| Wrong airport after switching | **MENU → AIRPORT → BACK TO EDDF**, then look it up again. |
