> **Hinweis:** Das ist das lange deutsche Entwicklungsprotokoll des Projekts (früher die README). Die Frankfurter Daten
> (Stände, SIDs, Frequenzen, Gate-Vorlieben der Airlines) liegen inzwischen als normales Profil in `airports/EDDF.json`;
> Stellen hier, die von den vier EDDF-PDFs, `backend/src/pdf/` oder `prebuild:chart-data` sprechen, sind überholt.
> Die aktuelle README ist `README.md`.

# iPad Aurora Connector

Handbuch für Lotsen: [Deutsch](docs/MANUAL.de.md) · [English](docs/MANUAL.en.md) (als PDF auf der Relay-Startseite; `npm run build:manuals` erzeugt sie aus den Markdown-Dateien, `docs/MANUAL.*.pdf`, und `npm run pack:relay` legt sie ins Server-Paket). Entwurf des Forenbeitrags: [docs/FORUM-POST.md](docs/FORUM-POST.md).

Lokaler Connector zwischen der IVAO-Aurora-3rd-Party-Schnittstelle und einem iPad zur Verwaltung
digitaler Flugstreifen (Flight Strips) - zugeschnitten auf die ATC-Abläufe in Frankfurt (EDDF).

- **Backend** (`backend/`): Node.js/Express + Socket.io. Verbindet sich per TCP mit Aurora
  (Port 1130, natives Aurora-Protokoll), pollt Traffic/Flugpläne/Positionen und streamt sie in
  Echtzeit per WebSocket an alle verbundenen Frontends. Fragt zusätzlich die öffentliche
  **IVAO-Whazzup-Tracker-API** ab (`backend/src/ivao/WhazzupClient.js`) für eine netzwerkweite
  ATC-Liste und eine ATIS-basierte Betriebsrichtungs-Vorschlagsfunktion.
- **Vier EDDF-Referenz-PDFs als Source of Truth**: `GL_EDDF_AIRAC2606.pdf` (grober Gate-Bereich +
  Airline-Name pro Airline-Code), `EDDF-Gates.pdf` (die offizielle DFS-AIP-INS-Checkpoint-Tabelle -
  liefert sowohl die vollständige, nicht-fortlaufende Liste real existierender Standnummern als auch
  deren exakte Koordinaten, seit diesem Update auch für die automatische Gate-Erkennung bei Outbounds
  genutzt, siehe „Gate-Koordinaten & Auto-Detection" unten), `QV_EDDF_AIRAC2513.pdf` und
  `QV_EDDF_APP_AIRAC2513.pdf` (SIDs, Frequenzen) liegen im Projektstamm
  und werden beim Backend-Start echt geparst (`backend/src/pdf/`, via `pdf-parse`s `getTable()` für
  die eigentliche Tabellenstruktur, nicht nur Fließtext-Regex). Nichts davon wird erfunden – siehe
  „Bekannte Einschränkungen" für die Grenzen dieses Parsings bei den dichteren SID-Tabellen.
- **Frontend** (`frontend/`): React (Vite) + Tailwind CSS, für Touch/Apple-Pencil-Bedienung im
  iPad-Querformat optimiert. Design im IVAO-Aurora-Stil: tiefes Schwarz/Grau, Radar-Grün/Cyan/Amber
  als Akzentfarben mit fester Bedeutung (Grün = Live-/Ist-Zustand, Amber = ATC-zugewiesener Wert,
  Cyan = Identität/Struktur-Chrome), Monospace-Schrift für alle flugrelevanten Daten. Kantig/flach:
  Tailwinds gesamter `border-radius`-Namespace ist in `frontend/src/styles/index.css` per
  `@theme { --radius-*: initial; }` deaktiviert, plus explizites `rounded-none` auf den Flächen –
  es gibt also projektweit keine abgerundeten Ecken, auch nicht in Dropdowns/Popovers.

## Wichtig: Aurora spricht TCP, nicht WebSocket

Die offizielle Aurora-3rd-Party-Doku (wiki.ivao.aero) beschreibt ein reines **TCP-ASCII-Protokoll
auf Port 1130** (kein WebSocket, keine Push-Events – reines Request/Response). Das Backend übersetzt
dieses Protokoll und stellt es dem Frontend als WebSocket (Socket.io) bereit – genau die Brücke, die
gefragt war, nur dass die Aurora-Seite zwangsläufig TCP ist. Da Aurora keine Push-Events kennt, pollt
der Service Traffic (`#TR`) und Positionen/Label (`#TRPOS`) in konfigurierbaren Intervallen (Default
4 s / 2 s, siehe `backend/.env`).

## Voraussetzungen

- Node.js ≥ 18
- Aurora (IVAO-ATC-Client) mit aktivierter **3rd Party Software Access**: In Aurora unter
  `PVD → Settings` bzw. `F7 → Other` die Option **3rd Party Software Access** auf **YES** setzen.
- iPad und der Rechner mit Aurora müssen im selben WLAN sein.

## Installation

```bash
npm run install:all
```

Installiert die Abhängigkeiten für Backend und Frontend (nutzt `concurrently` im Root, das per
`npm install` im Root-Verzeichnis mitkommt – einmal `npm install` im Projektstamm reicht dafür aus).

Kopiere die Backend-Konfiguration:

```bash
cp backend/.env.example backend/.env
```

(unter Windows/PowerShell: `Copy-Item backend\.env.example backend\.env`)

## Starten

### Mit echtem Aurora

Aurora muss laufen und 3rd Party Software Access muss aktiv sein (Port 1130, siehe oben).

```bash
npm run dev
```

Startet Backend (Port 4000) und Frontend (Port 5173) gleichzeitig.

### Ohne Aurora testen (Mock-Server)

Zum Testen der kompletten Kette ohne laufendes Aurora liegt ein kleiner Simulator bei, der sechs
Beispielflüge über dasselbe Protokoll bereitstellt (u. a. einen VFR-Flug, einen Heavy für die
25R-Sperre, einen Text-Piloten und einen absichtlich außerhalb des 30-Minuten-Inbound-Fensters):

```bash
npm run mock:aurora
```

Im laufenden Mock-Terminal schaltet `lvp` + Enter zwischen normalem und LVP-auslösendem METAR um
(alternativ `AURORA_MOCK_LVP=1` beim Start setzen, um direkt mit aktivem LVP zu starten).

In einem zweiten Terminal (mit `AURORA_HOST=127.0.0.1` und `AURORA_PORT=1130` in `backend/.env`,
das sind bereits die Defaults):

```bash
npm run dev
```

### Vom iPad aus zugreifen

1. Auf dem Rechner die lokale IP ermitteln:
   - Windows: `ipconfig` (IPv4-Adresse, z. B. `192.168.1.50`)
2. Auf dem iPad in Safari öffnen: `http://<IP-des-Rechners>:5173`
3. Optional: Seite über „Zum Home-Bildschirm“ hinzufügen, damit sie wie eine App im Vollbild läuft.
4. Falls die Verbindung nicht klappt: Windows-Firewall für Node.js bzw. die Ports 4000 und 5173
   freigeben (eingehende Verbindungen im privaten Netzwerk zulassen).

## Kopfzeile: ATC Position & Runway Configuration

- **Einklappbare Kopfzeile („Zen-Modus")** – maximiert die vertikale Höhe für die Flugstreifen auf dem
  iPad. Eine immer sichtbare schmale Leiste (Wetter und Wind, Windkomponenten, Server-/Aurora-Status, ⚙ MENÜ,
  ▴/▾-Toggle) bleibt stehen - **ohne sichtbaren Titel** (der „AURORA · EDDF"-Schriftzug ist seit 20.10. weg, nur für
  Screenreader bleibt eine unsichtbare Überschrift): so passt alles auf einer 13"-iPad-Breite (1366 px) in **eine Zeile**,
  auch mit Windkomponenten (die haben `text-xs`). Bei starken Böen oder der Rückenwind-Warnung für Bahn 18 wird es zu breit
  und die Leiste bricht wie bisher in eine zweite Zeile um; alles Setup-hafte darunter (ATC Position, Online Stationen, XFER-Filter, Betriebsrichtung,
  Sound-Buttons, Light/Dark-Mode, Globale Liste, Flugzahl, ATIS-Vorschlag) sitzt in einem
  einklappbaren Block (`isMenuExpanded`-State in `App.jsx`, per `localStorage` gemerkt). Animiert per
  CSS-Grid-`0fr`/`1fr`-Trick (`grid-template-rows` transitioniert, `overflow-hidden` clippt während der
  Bewegung) - der einzige Weg, sauber zu/von einer intrinsischen Höhe zu animieren, ohne einen
  willkürlich geschätzten `max-height`-Wert zu erfinden. Verbindungsstatus bleibt bewusst **immer**
  sichtbar (auch eingeklappt) - sicherheitsrelevant, sollte man nicht erst wieder ausklappen müssen, um
  zu sehen. Safe-Area-Padding sitzt seit „iOS WebApp-Architektur" oben ohnehin am äußersten
  Root-Container, nicht an der Kopfzeile selbst - das Einklappen ändert nur den Inhalt *innerhalb* der
  Kopfzeile, der Root-Container und damit der Abstand zur Notch/Statusleiste bleibt unangetastet, auch
  im eingeklappten Zustand (direkt per `getComputedStyle` verifiziert).
- **ATC Position** – zweistufige Tab-Leiste: erste Reihe Delivery/Apron/Tower/Approach, zweite Reihe
  die 12 konkreten Sitze (Apron Gesamt/East/West, Tower Gesamt/Nord/Süd, Approach Gesamt/Nord/Süd
  Approach/Arrival/Departure). Bewusst als eigene Buttons statt `<select>` gebaut – ein natives
  Dropdown öffnet auf iOS ein systemeigenes, abgerundetes Rad, das sich nicht `rounded-none` stylen
  lässt, was die kantige Designvorgabe gebrochen hätte. Bewusst **pro Gerät lokal** (localStorage,
  `ATCPositionSelector.jsx`) statt über Socket.io synchronisiert – jedes iPad wählt seine eigene Rolle
  unabhängig. Steuert, welche Ground-Status-/Crossing-Point-Buttons dieses Gerät bearbeiten darf
  (siehe unten); es wird keine Frequenz dafür nachgeschlagen, da Aurora selbst schon weiß, mit welcher
  Frequenz der Controller eingeloggt ist – das ist nicht Aufgabe dieses Tools.
- **Betriebsrichtung 25/07** – im Gegensatz zur ATC Position **global und über Socket.io
  synchronisiert** (`runwayConfig:set`/`runwayConfig:update` in `server.js`), weil der ganze Flughafen
  tatsächlich nur eine Richtung gleichzeitig fliegt. Filtert Runway-Dropdown, Centerbahn-Querungspunkte
  sowie SID/STAR-Vorschläge in jedem Streifen. Zusätzlich ein **ATIS-Vorschlag**: Das Backend liest
  die live EDDF-ATIS über die IVAO-Whazzup-API und parst `RWY xx`-Erwähnungen; weicht das von der
  aktuellen Einstellung ab, erscheint in der **immer sichtbaren schmalen Leiste** (seit 20.10.; vorher nur im
  aufgeklappten Block, in der Zen-Ansicht unsichtbar) ein Knopf „ATIS: BR 07 ▸“ - ein Tipp übernimmt die Richtung der ATIS,
  nie automatisch (das bleibt eine bewusste Ein-Klick-Entscheidung eines Controllers). **Der Connector startet nach jedem
  Neustart wieder mit BR 25** (die Einstellung liegt nur im Speicher) - die Windkomponenten in der Kopfzeile und die
  SID-Vorschläge folgen dem Knopf BR 25/BR 07, nicht der ATIS; der Knopf in der Leiste macht eine Abweichung sofort sichtbar.
- **Wind je Bahn** (`components/WindComponents.jsx`, `utils/windComponents.js`, 19.10.) – aus dem Wind des METARs
  (derselbe wie im Feld WIND) rechnet die Kopfzeile Gegen-/Rückenwind (HW/TW) und Seitenwind (XW, R = von rechts,
  L = von links) in Knoten für die aktive Betriebsrichtung (alle Pisten 25 bzw. 07) und einmal für Piste 18, z. B.
  `RWY 25 HW 7 (12) · TW – · XW 3R (5)` - HW, TW und XW stehen immer alle da (die nicht zutreffende Stelle zeigt „–"), der Wert
  in Klammern gilt für die Böe. Kompassrose (wahre Richtung wie der
  METAR-Wind): Pisten 25 = 246°, Pisten 07 = 066°, Piste 18 = 180°; der Tooltip zeigt alle drei Richtungen.
  Variabler Wind (VRB) wird im schlechtesten Fall gerechnet (voller Rückenwind, voller Seitenwind), Windstille
  ergibt 0, m/s werden umgerechnet. **Bahn 18**: Rückenwind ab 10,0 kt gelb, ab 15,0 kt rot (auf 0,1 kt gerundet, wie
  angezeigt; Böen zählen mit - der schlechtere Wert entscheidet). Ab 15,0 kt zusätzlich eine blinkende Warnung
  „⚠ RWY 18 RÜCKENWIND xx.x KT" in der Titelleiste, und der SID-Vorschlag stellt die SIDs von 18 nach unten, die
  Alternative der Centerbahn (25C/07C) nach oben (siehe SID-Button). Der Schalter „Windkomponenten" (Einstellungen →
  KOPFZEILE & FARBEN) blendet die Werte aus, die Warnung bleibt immer an. Prüfung `node
  frontend/src/utils/windComponents.check.mjs`; im Mock `AURORA_MOCK_WIND=36016G26` (Launch-Config
  `test-mock-aurora-wind`).

## Einstellungen-Menü (⚙ MENÜ)

Der Knopf **⚙ MENÜ** in der schmalen Kopfzeile öffnet die Einstellungen in sieben Reitern. Alles gilt **pro Gerät**
(`localStorage`, Schlüssel `aurora-connector.settings`); geteilt bleiben nur Betriebsrichtung, Online-Stationen und
Reihenfolge. Jeder geladene oder importierte Wert läuft durch `sanitize()` - ein falscher Typ oder unbekannter Wert
fällt still auf den Standard zurück, ein kaputter Speichereintrag setzt alles auf Standard. Code: `frontend/src/
settings/` (`schema.js` = Standardwerte, Validierung und Optionslisten in einem; `store.js` = Persistenz +
`useSetting(selector)` **ohne React-Context** - eine Komponente rendert nur neu, wenn sich ihr gewählter Wert ändert),
Oberfläche `components/settings/`. „REITER AUF STANDARD" setzt nur die Einstellungen des offenen Reiters zurück.

**ANSICHT**
- **Spalten**: Automatisch (Standard) / Beide / Nur Inbound / Nur Outbound. *Automatisch* folgt **derselben Top-Down-
  Logik wie die Buttons** (`utils/boardColumns.js` auf `constants/topDown.js`), nicht dem Sitznamen allein: Delivery →
  Outbound; Apron/Tower → beide; Approach → Inbound, und Outbound nur über die „Departure"-Scheibe - **solange niemand als
  Departure online ist, übernimmt „Approach Gesamt" die Abflüge**, mit besetzter Departure sieht der Sitz nur Inbound
  (Sitz „Arrival": Inbound, Sitz „Departure": Outbound). Allein auf einem Sitz deckt man alles darunter ab, wie bei den
  Buttons. Eine ausgeblendete Spalte steht in einer Hinweiszeile mit „BEIDE ANZEIGEN"; ein **Notfall blendet seine
  Spalte immer ein**.
- **Layout**: Automatisch (nebeneinander ab breitem Bildschirm, wie bisher) / Nebeneinander / Untereinander / Umschalter
  (eine Spalte mit INBOUND/OUTBOUND-Reiter samt Zählern - praktisch im Hochformat).
- **Nur meine Streifen**: nur von dir übernommene Streifen plus Notfälle (ohne bekannten eigenen Callsign wirkt der Filter
  nicht, statt das Board zu leeren). Schnellschalter **NUR MEINE** im aufklappbaren Kopfzeilen-Menü.
- **Größe** (Kompakt 88 % / Normal / Groß 120 %): skaliert die Streifen-Ansicht als Ganzes (CSS `zoom`, Schrift *und*
  Tippflächen; die Kopfzeile bleibt). Popover-Positionen (Waypoint-Vorschläge, Zielflughafen-Decoder) sind in Chromium
  geprüft; auf dem iPad (Safari) gegenprüfen.
- **Nach vergebenem Squawk einklappen**: der Streifen klappt zu, sobald ein Squawk zugewiesen ist (auch beim Einschalten für
  vorhandene); ein manuelles Aufklappen bleibt.
- **Gate auch bei Outbound** (Automatisch/An/Aus): das Stand-Feld neben der Ground-Status-Leiste (ohne „Ziehen" - Outbound
  hat die Live-Erkennung). Automatisch: überall, wo der Sitz Apron abdeckt.
- **Board-Regeln**: Inbound-Fenster 15/30/45/60 min, Radius der Globalen Liste 50/100/200 NM, **Standardsortierung**
  Inbound (Callsign/ETO/Piste) und Outbound (EOBT/Callsign/Piste). „Piste" **gruppiert mit Überschriften**; sie gilt für die
  Rest-Ebene (die „von mir assumed"-Ebene bleibt in Übernahme-Reihenfolge), ein manuelles Verschieben geht vor und die
  Überschriften beschreiben immer, was wirklich nebeneinander steht. **Automatisch** (Standard für Gate und beide
  Sortierungen) ist ein **Profil pro Sitz nach Top-Down-Logik** (`utils/seatView.js`): Tower → beide Spalten nach Piste;
  nur Approach → Inbound nach ETO; sonst Callsign/EOBT. Ein Sitz, der eine unbesetzte Station darunter übernimmt,
  bekommt auch deren Ansicht.
- **Apron-Sitze (Gesamt/East/West) filtern und gruppieren nie nach Stand oder Apron-Bereich**: jeder Apron-Sitz sieht alle
  Flüge in derselben Ansicht (beide Spalten, Outbound nach EOBT, Gate-Feld an). Einen geteilten Apron gibt es nur mit
  Delivery - die Zuordnung East/West entscheidet die Übergabe durch Delivery, nicht der Stand: ein übernommener Streifen
  steht oben in der Spalte („von mir assumed"-Ebene). Die Sortier-/Gruppier-Option „Apron-Bereich" der ersten Menü-Version
  ist entfernt, ein gespeicherter Wert fällt über `sanitize()` auf „Automatisch" zurück; `apronArea` bleibt als Datenfeld
  für die (N)/(S)-Anzeige bei XING.
- **Mindestabstand oben (iPad als App)** (Automatisch / 0 / 24 / 32 / 40 / 44 / 48 / 56 / 64 / 80 / 96 px): Abstand über der Titelleiste, damit sie
  nicht hinter der iPad-Statusleiste liegt - Hintergrund und Eichung unter „Mobile Darstellung".

**KOPFZEILE & FARBEN**
- Schalter für UTC-Uhr (neu), ATIS-Buchstabe, Wind, Windkomponenten (je Bahn, siehe „Wind je Bahn"), QNH, METAR-Zeitgruppe und Flugzahl; QNH in hPa oder inHg
  (`utils/metar.js formatQnh`, 1013 hPa = 29.91 inHg). Sind alle Wetter-Elemente aus, verschwindet die Leiste.
- **Kontrast** Normal/Hoch, **Farbpalette** Standard/**Farbenblind-sicher**, **Abdunkeln** Aus/Leicht/Stark. Alles läuft
  über CSS-Variablen auf `<html>` (`data-contrast`, `data-palette` in `styles/index.css`), folgt also auch jedem Popover;
  das Abdunkeln ist ein schwarzer Schleier über allem. Die farbenblind-sichere Palette verschiebt die fünf Statusrollen
  auseinander (live/erteilt **blau**, zugewiesen **orange**, Identität **weiß** - im Light Mode **schwarz**, Squawk-Abweichung
  **magenta**, Notfall rot) und wurde per Simulation (Protanopie/Deuteranopie/Tritanopie, Farbabstand CIE76 der schwächsten
  Paare) bestimmt: Standard dunkel 14, neue Palette 18+ (frühere Messung). Hell am 20.10. neu gemessen (Machado-Simulation,
  CIE76, schwächstes Paar der fünf Rollen): Standard 3 (zugewiesen/Squawk-Abweichung, beide dunkle Warmtöne), farbenblind-
  sicher 20. Von Betroffenen nicht getestet.
- **Light Mode: Farbkonzept nach Radix Colors** (20.10.; https://www.radix-ui.com/colors, MIT, Version 3.0.0 - hell: Slate für
  Flächen und Text, Cyan/Amber/Green/Red/Yellow/Orange für die Rollen). Das ist ein etabliertes, nach Aufgaben gestuftes
  System: jede Stufe hat dort einen festen Zweck, und genau dafür wird sie genutzt. Seite Slate 4, Streifen und Dialoge weiß,
  Schaltflächen/Eingaben/Streifenkopf Slate 3 (gedrückt Slate 5), Rahmen Slate 7, **Füllungen** (gewählter Reiter, BR 25,
  Badges) Stufe 9 mit schwarzem Text, **Text und Linien** der Akzente Stufe 11 - um 25 % Richtung Stufe 12 abgedunkelt,
  damit alles WCAG AA (4,5:1) schafft (Stufe 11 allein erreicht auf den grauen Flächen nur 3,9-4,2:1). Messung mit der
  Kontrast-Prüfung im Browser: altes Hell von 189 geprüften Textstellen 95 unter AA (63 davon abgedunkelte), jetzt 6 (4
  abgedunkelt; übrig bleiben bewusst blasse Texte wie das deaktivierte XFER), Hoher Kontrast 0. Technik: `@theme` in
  `styles/index.css` = hell, `:root.dark` überschreibt; neue Tokens `radar-inset` (`-weak`/`-strong`), `radar-hover`,
  `radar-field` und `radar-{cyan,amber,green}-solid` ersetzen die fest verdrahteten `bg-black/30`, `bg-white/5`, `bg-black`
  und `bg-radar-*`-Füllungen in 33 Komponenten (Dark Mode: exakt dieselben Werte wie vorher - 19 Zustände Element für
  Element verglichen, identisch). Die Tailwind-Töne für Notfall, Warnung und Squawk-Abweichung (`red-*`, `yellow-*`,
  `orange-*`) liegen im Light Mode auf Radix-Tönungen mit dunklem Text (`:root:not(.dark)`). Prüfung: `node
  frontend/src/styles/palette.check.mjs` (Kontraste aller vier hellen Varianten Normal/Hoch x Standard/Farbenblind +
  Dark-Mode-Invariante).

**SCHNELLWAHL** (alles als Liste mit „＋ HINZU" und ✕, „STANDARD" stellt die Werkseinstellung wieder her)
- **Speed-Presets**: die Tasten im Speed-Feld (3-stellig, bis 480, höchstens 12).
- **Text-Makros**: die Standardanweisungen (heute nur im Code änderbar; `constants/textMacros.js` bleibt der Standard).
  Semikolons/Zeilenumbrüche werden entfernt (sie wären das Paketende des Aurora-Protokolls).
- **Favoriten-Waypoints**: stehen mit ★ im Waypoint-Feld, sobald es geöffnet oder geleert wird, beim Tippen die
  passenden zuerst. **Favoriten-SIDs/STARs**: im SID-/STAR-Vorschlag steht an jeder Zeile ein ☆ (antippen = Favorit);
  Favoriten stehen oben, der Rest behält die Chart-Reihenfolge.

**WARNUNGEN & TON**
- **Squawk-Warnung** vor PUSH, TAXI, LINEUP und TO (je einzeln schaltbar, Standard an): weicht der gesetzte Squawk vom
  zugewiesenen ab, kommt vor der Freigabe ein Fenster mit beiden Codes (frischer `#TRPOS` wird angefordert; „jetzt korrekt",
  wenn der Pilot es gerade berichtigt). **Bestätigung** vor TO und vor CLRD APP (Standard an): eine Rückfrage, **zusammen
  mit der Squawk-Warnung in einem Fenster** (`ClearanceGuardModal.jsx`, `FlightStrip.guard`). Zurückstellen (TO → leer, TAXI
  aus) ist nie gesperrt.
- **Ton**: Lautstärke 0-200 % (100 % = wie bisher), je Ereignis (Notfall, Querung/REQ CROSS, Baylist, Transfer-Ping) Klang
  (Alarm/Doppel-Gong/Ping/Ding/Piep, ▶ zum Probehören - schaltet SOUND ein, falls aus) und Ein/Aus (die drei Kategorien des
  bisherigen Sound-Managements, COORD gilt für Querung+Baylist, beide Menüs teilen sich den Wert). **Wiederholen bis
  quittiert** (Einmal/10/20/30 s): Notfall - bis der Streifen angetippt oder im roten Banner QUITTIEREN gedrückt wird
  (nur dieses Gerät: wer den Notfall setzt, kennt ihn; die anderen müssen ihn selbst zur Kenntnis nehmen);
  Querung - bis Tower beantwortet; Baylist - bis ACC/REJ/ADJ am Streifen (`utils/pendingAlerts.js`, Hook
  `useRepeatWhile`).

**BEDIENUNG & TEAM**
- **Linkshänder-Layout** (Sortier-Pfeile rechts) und **Sortier-Pfeile ein/aus** (aus = volle Streifenbreite).
- **Profil auf dem PC** (`PcProfileSection.jsx`, `settings/profileSync.js`): Die Einstellungen eines iPads liegen zusätzlich auf dem
  Connector-PC (`aurora-connector-profiles.json` neben der Exe, im Dev-Betrieb in `backend/`; `PROFILES_FILE` verschiebt sie) und
  gehen nicht verloren, wenn die Web-App vom Home-Bildschirm gelöscht wird (Browser-Speicher weg) oder sich die Adresse ändert
  (IP/Port = neuer Speicher). Name eintragen + „AUF PC SPEICHERN": ab dann zieht jede Änderung nach ~2 s automatisch nach.
  Neues iPad oder App neu installiert: Namen in der Liste antippen + „LADEN" (verknüpft den Namen ebenfalls). Ein bloß
  eingetippter Name verknüpft nichts - eine frisch installierte App (alles Standard) kann so nie das gesicherte Profil
  überschreiben; „AUS" beendet die automatische Sicherung. Ein Name gehört zu einem iPad (zwei Geräte unter einem Namen
  überschreiben sich). Die Datei bleibt beim Tausch der Exe liegen; Profile löscht man, indem man die Datei bearbeitet. Backend:
  `profiles.js` (Selbsttest; höchstens 50 Profile à 100 KB, Schreiben über Temp-Datei + Umbenennen), Socket-Events
  `profile:list/load/save`; ohne Verbindung zum Connector geht nichts verloren, die nächste Änderung sichert wieder.
- **Team-Profil**: alle Einstellungen als Datei (`aurora-profil.json`) oder Text kopieren, auf einem anderen iPad per Datei
  oder eingefügtem Text übernehmen (wird validiert; Müll wird abgelehnt und ändert nichts). ATC-Position und Hell/Dunkel
  bleiben am Gerät. „ALLE EINSTELLUNGEN ZURÜCKSETZEN" braucht zwei Tipps.

**FLUGHAFEN** - welcher Flughafen aktiv ist (ICAO, Name), SETUP PRÜFEN (den Einrichtungsassistenten mit dem aktiven Profil öffnen),
ANDEREN FLUGHAFEN WÄHLEN (ICAO-Code → mitgeliefert, gemeinsame Bibliothek oder öffentliche Daten), FLUGHAFEN-DATEI (als Datei
speichern/laden) und ZURÜCK ZU EDDF. Ein Flughafenwechsel gilt für den ganzen Connector und lädt alle verbundenen Geräte neu - siehe
„Flughäfen weltweit“ weiter unten. Die **Sprache** (Englisch/Deutsch) steht im Reiter ANSICHT ganz oben.

**DIAGNOSE** - Alter der letzten echten Antwort je Quelle (Aurora-`#TRPOS`, Sweep-Dauer und Rückstau, `#TR`, Flugplan,
IVAO-Tracker, METAR, Baylist, Nachbar-ATC), Vergleich Aurora↔Tracker (`[live]`), Streifenzahlen, Server-Laufzeit und
**„Oberfläche gebaut"** (Build-Zeit der Seite, die dieses Gerät wirklich zeigt - der Service Worker der PWA kann eine
ältere Version weiter ausliefern; `vite.config.js` `__BUILD_TIME__`) und **„Anzeige"** (iPad-App oder Browser, iOS-Rand
oben, Mindestabstand, Fenstergröße - zum Eichen des Rands oben). Das Backend
sendet alle 3 s `diag:update` (`server.js buildDiag`, Zeitstempel in Serverzeit, damit die Uhr des iPads keine Rolle
spielt); grün/gelb/rot nach dem Abfragetakt der jeweiligen Quelle.

## Bedienung der Flugstreifen

Jeder Streifen zeigt Callsign, Muster, Abflug/Ziel und Route sowie folgende interaktive Feldgruppen:

- **FL** – Tippen öffnet ein echtes radiales „Blüten"-/Pie-Popover statt einer Liste, und zwar auf
  **jeder** Ebene: ein runder Stempel in der Mitte zeigt den aktuellen Wert und öffnet bei Tipp einen
  Ziffernblock für freie FL-Eingabe (000-660); sechs Blütenblätter ringsherum fassen die üblichen
  Bereiche zusammen - **Runway** (`LND`/`APP`/`T&G`/`LAPP`), **Low** (FL010-090, 10er-Schritte), **Mid**
  (FL100-190, 10er-Schritte), **High 1** (FL200-290, 10er-Schritte), **High 2** (FL300-390,
  10er-Schritte), **Top** (FL400-660, 20er-Schritte). Sechs statt weniger, gröberer Kategorien - eine
  einzelne "High"-Blüte über den gesamten Bereich FL200-660 hätte 47 Werte in einem einzigen Ring
  gebraucht, mit entsprechend dünnen, kaum noch treffbaren Segmenten; jede Blüte hier bleibt bei
  ca. 9-14 Werten. Tippt man ein Blatt an, öffnen sich die konkreten Werte **ebenfalls als
  Kreissegmente** (echte SVG-Donut-Wedges, keine Liste/kein Raster), ein einzelner Ring reicht dank der
  Sechsteilung überall aus - bei vielen Werten mit radial nach außen gedrehter Beschriftung wie die
  Ziffern einer Uhr, bei wenigen (Runway, 4 Werte) aufrecht. Der runde Stempel wird zum „← ZURÜCK"
  sobald man in einer Blüte steckt. Sendet `#LBALT`. Rein optisch die eine bewusste Ausnahme vom sonst
  strikten „keine runden Ecken"-Grundsatz dieses Projekts (siehe „Projektstruktur" oben) - ein echtes
  Pie-Menü braucht für die angestrebte Touch-Muskelgedächtnis-Wirkung echte Kreisgeometrie, nichts sonst
  im Tool folgt diesem Ausnahmefall.
  `LND` (-2) und `APP` (-1) sind Auroras eigene dokumentierte Sonderwerte für exakt diese Bedeutung -
  bestätigt. `T&G` und `LAPP` haben keinen dokumentierten Code und werden als reiner Text gesendet
  (unverifiziert, ob Aurora das an dieser Stelle akzeptiert - siehe Einschränkungen; `LAPP` ersetzt
  eine frühere GA-Näherung aus einer vorigen Version, die hier nicht mehr verwendet wird). Die
  Anzeige (zugewiesen wie eingeklappte Zusammenfassung) ist immer strikt dreistellig mit führenden
  Nullen (`formatFL()`, `padStart(3, '0')` vor dem „FL"-Präfix) - „FL035", nicht „FL35".
- **SPD** – Tippen öffnet ein Popover mit drei Eingabewegen für `#LBSPD`, alle münden im selben Feld:
  - **Presets**: `300`/`280`/`250`/`220`/`200`/`180`/`170` - ein Tipp **füllt die Anzeige** (wie drei
    Ziffern am Block einzeln getippt), committet aber nicht sofort - Wert-vor-Modifikator ist die
    verbindliche Reihenfolge: erst die Zahl (Preset oder Ziffernblock), dann optional `−`/`+`.
  - **Ziffernblock**: freie Eingabe (000–480).
  - **Bestätigen - zwei gleichwertige Wege**: **OK** committet den reinen Zahlenwert ohne Modifikator
    (Popover schließt). Sobald bereits ein gültiger 3-stelliger Wert angezeigt wird, ist ein Tipp auf
    `−`/`+` selbst schon der Abschluss - er committet **sofort mit genau diesem Modifikator und
    schließt in derselben Sekunde**, ganz ohne zusätzlichen OK-Tipp danach (`250` + `+` → `250+`
    sofort raus). Vor einem gültigen Wert bewaffnet `−`/`+` stattdessen nur den Modifikator vor (für
    den Fall, dass jemand ihn ausnahmsweise doch zuerst setzt), ohne zu schließen. Hängt das Zeichen
    **direkt an die Zahl** an - `250-`/`220+`, kein ausgeschriebenes „or greater/or less" mehr. Reiner
    Text an `#LBSPD` - unverifiziert wie oben, siehe Einschränkungen.
  - **✕ AUFHEBEN-Button**: unten im Popover, nur sichtbar wenn bereits ein Wert gesetzt ist. Hebt die
    Geschwindigkeit vollständig auf (leert `#LBSPD`, VAPP-Suffix inklusive). Das geschlossene Feld
    selbst zeigt inzwischen nur noch Wert + VAPP-Badge (kein `−`/`+`/✕ mehr außen) - Platzgrund, siehe
    „Kompakte Streifen ohne horizontales Scrollen" unten.
  - **VAPP-Button**: reiner Erinnerungs-Marker („minimum approach speed zugewiesen“), fährt als
    `" VAPP"`-Textsuffix im echten Speed-Label mit statt als eigenes Flag (siehe Änderungslog) - Presets,
    Ziffernblock-Eingabe und der ✕-Button lassen einen bestehenden VAPP-Suffix unangetastet, nur ✕
    entfernt ihn mit.
- **HDG** – kleines Ziffernblock-Popover (001–360). Aurora hat keinen eigenen Heading-Befehl; laut
  Auroras eigener „Advanced Aurora Functions"-Doku wird ein per QDM zugewiesenes Heading intern exakt
  so umgesetzt: als `Hnnn` (z. B. `H065`) in dasselbe Waypoint-Label geschrieben, das auch Klartext-
  Wegpunkte zeigt. Dieser Picker macht also nichts anderes als Aurora selbst - baut den `Hxxx`-String
  und schickt ihn über die bestehende `#LBWP`-Aktion (kein separater Aurora-Befehl nötig). Über dem
  Ziffernblock sitzt zusätzlich **PRESENT HEADING · PH**: ein Tipp schreibt den Klartext `PH` ins
  Waypoint-Feld und schließt das Popover (kein Heading-Wert nötig).
- **WPT** – Tippen öffnet ein Textfeld mit iPad-Tastatur und Auto-Complete. Die Vorschläge werden
  live aus den Routen der aktuell im Radarbereich befindlichen Flüge aufgebaut (Aurora liefert keine
  vollständige Navdatenbank über die 3rd-Party-Schnittstelle). Sendet `#LBWP`.
- **SQK** – Tippen fordert über `#TRSQK` einen neuen Squawk-Code von Aurora/dem IVAO-Server an
  („Assign Squawk“). Zeigt dauerhaft zwei Werte: groß der zugewiesene Code (`ssrLabel`), klein/abgedimmt
  darunter, was hier als der tatsächlich vom Flugzeug live gesendete Code interpretiert wird (`ssrSet`)
  - analog zu Auroras eigener Unterscheidung „SSR Assigned" vs. „SSR" in dessen Label-System, aber
  nicht unabhängig gegen ein echtes Aurora verifiziert (siehe Einschränkungen).
- **Live-Altitude, Ground Speed** – neben dem zugewiesenen FL wird abgedimmt die live Höhe (Höhenfeld,
  als „FLxxx"/Hundert-Fuß-Wert formatiert) **und Ground Speed** (Speed-Feld) angezeigt. Quelle ist Auroras
  eigenes `#TRPOS` (Sekunden alt); nur wenn Aurora keinen Wert hat, füllt die IVAO Tracker API auf - siehe
  „Aktuelle Höhe, Geschwindigkeit & Entfernung" unten.

## Inbound / Outbound & Reihenfolge

Das Haupt-Interface ist in zwei getrennte, per Drag & Drop sortierbare Listen geteilt
(`InboundOutboundBoard.jsx`, `@dnd-kit/react`): **Inbound** (`arrival === 'EDDF'`) und **Outbound**
(`departure === 'EDDF'`). Traffic, der weder von noch nach EDDF fliegt, erscheint in keiner der beiden
Listen. Outbound sortiert standardmäßig nach EOBT, Inbound nach Callsign; sobald in einer Liste einmal
manuell per Ziehen am Griff-Symbol (⠿, bewusst getrennt von den vielen Buttons im Streifen selbst)
umsortiert wurde, „friert" diese Liste in der manuellen Reihenfolge ein - neue Flüge werden dann nach
dem jeweiligen Standard-Sortierkriterium einsortiert, statt ans Ende zu wandern. Die Reihenfolge ist
**global geteilt** (`order:set`/`order:update`), nicht pro Gerät - wie ein gemeinsames physisches
Strip-Board, das alle Controller ansehen. Kein Aurora-Bezug, rein dieses Tool.

## Frankfurt-spezifische Zeile (nur bei Dep/Arr = EDDF)

Erscheint nur, wenn der Streifen tatsächlich von/nach EDDF fliegt:

- **Ground-Status-Kette** (nur bei Abflügen, da Ankünfte diesen Workflow schlicht nicht durchlaufen):
  IFR CLR → STARTUP → PUSH → TAXI → LINEUP/TO, rollenbasiert nach der aktuell gewählten ATC Position
  freigeschaltet (siehe `GroundStatusRow.jsx`):
  - **Delivery**: darf IFR CLR + STARTUP setzen.
  - **Apron (Gesamt/East/West)**: sieht STARTUP nur gesperrt/grau, darf PUSH + TAXI setzen. **Ein zweiter Tipp auf ein erteiltes TAXI**
    öffnet `TaxiIntersectionPicker.jsx`: Intersection für den Start = ein Rollwegbuchstabe **M, R, L, S oder W** plus bis zu
    **zwei Ziffern** (`S2`, `W10`; Ziffern erst nach dem Buchstaben, keine führende 0, `utils/taxiIntersection.js` mit Prüfung
    `taxiIntersection.check.mjs`). ÜBERNEHMEN speichert sie als `taxiIntersection`, der Knopf heißt dann „TAXI S2" - auf allen
    iPads **am selben Connector** (lokales Streifenfeld, geht wie die anderen über `strips:update` an alle iPads, auch der Tower-
    Sitz dort sieht sie auf seinem TAXI). Zwischen verschiedenen Connectors (jeder Lotse hat sein eigenes Aurora und seinen eigenen
    Connector) geht das Gate über ein Aurora-Label (`#LBGTE`); alle Bodenstatus-Knöpfe (IFR CLR bis TO), PUSH-Detail und die
    Intersection laufen über den **Abgleich-Hub** (Abschnitt „Abgleich zwischen Lotsen", Gemeldet 23.10.: „Taxi wird nicht mit anderen Lotsen synchronisiert"). OHNE INTERSECTION lässt das Taxi stehen, **TAXI ZURÜCK** nimmt es samt Intersection zurück (das tat vorher der zweite Tipp).
    Ein Tipp auf PUSH öffnet `PushbackPicker.jsx`: **ein** flaches Dropdown mit „BAA 1"–„BAA 7" und
    North/East/South/West zusammen (exklusiv - entweder Brake Away Area oder Himmelsrichtung, kein
    zweistufiges Menü), Auswahl als `pushbackDetail` gespeichert und als „PB BAA 3" o. ä. angezeigt.
  - **Tower (Gesamt/Nord/Süd)**: sieht TAXI nur gesperrt/grau, darf LINEUP und **TO** (Take-off-Freigabe)
    setzen - beides auf **einem** Knopf, ohne sechsten Button in der Leiste (`utils/runwayStage.js`): jeder
    Tipp schaltet weiter **LINEUP → TO → zurück**, die Beschriftung zeigt immer, was erteilt ist. Ein kleines
    „›TO" am aktiven LINEUP sagt, dass ein weiterer Tipp die Take-off-Freigabe setzt; TO erscheint als
    vollflächig grüner Knopf (die letzte, folgenreichste Freigabe, auf einem vollen Board sofort erkennbar).
    Eine direkte Take-off-Freigabe ohne Line-up sind zwei Tipps hintereinander, ein falscher Status ist
    höchstens zwei Tipps vom gewünschten entfernt. Der Knopf behält in allen Zuständen dieselbe Breite, die
    Leiste springt nicht. Lokale Flags `lineup`/`takeoff` (ein TO-Streifen trägt immer auch `lineup`).
  - **Approach/Departure (alle fünf Sitze)**: sehen von der Kette **nur TO**, und zwar rein zur Ansicht (voll
    grüner, nicht klickbarer Knopf, Tooltip „Nur zur Ansicht - nicht deine Rolle") - und erst, wenn die
    Take-off-Freigabe wirklich erteilt ist. Beim Durchschalten des Towers (LINEUP → TO) bleibt der Knopf für sie
    bis zum TO weg, LINEUP taucht bei ihnen nie auf. Gerichtet nach Zuständigkeit (Top-Down, nicht Sitzname):
    gesehen wird TO, solange der Sitz die Approach-Gruppe abdeckt und den Knopf nicht ohnehin selbst bedient -
    ist der Tower unbesetzt, absorbiert Approach/Departure ihn und bekommt statt der Ansicht die echten Knöpfe
    (LINEUP → TO). Die Entscheidung liegt in `utils/runwayStage.js` (`runwayButtonView`: `'edit'` | `'view'` |
    `null`, Prüfung `runwayStage.check.mjs`); Delivery und Apron sehen den Knopf nicht.
  - Wer keine Position gewählt hat, sieht alle fünf Schritte rein informativ, nichts davon ist klickbar.
  - **Sobald der Flieger in der Luft ist, verschwindet die ganze Leiste** (IFR CLR bis TO, für jeden Sitz,
    19.10.): `utils/airborne.js` - die Live-Höhe (Auroras `#TRPOS`, der Tracker nur als Rückfall) liegt über der
    Feldhöhe 361 ft (Aurora zeigt am Boden „A004") plus 100 ft Reserve, also ab 462 ft; ein Flieger am Stand liegt
    real bei ~362 ft. Ohne bekannte Höhe bleiben die Knöpfe. Prüfung `node frontend/src/utils/airborne.check.mjs`.
  - Rein clientseitig durchgesetzt (keine Server-Auth) – passend zu einem Trusted-LAN-Tool für ein
    eigenes Team, nicht für ein Mehrmandanten-System. Reine lokale Statusflags, kein Aurora-Bezug.
Centerbahn-Querung existiert **nur bei Inbounds** (Outbounds bekommen stattdessen das SID-System und
kein APP-Feld - siehe unten). GATE existiert dagegen in **beiden** Richtungen (`GateField.jsx`):

- **GATE (beide Richtungen)** – zeigt das aktuelle Gate (oder „---"); ein Tipp öffnet ein zweistufiges
  Overlay zum **manuellen** Setzen/Überschreiben (ohne native Tastatur): erst Pier-Buchstabe, dann
  Ziffernblock (bis 3 Stellen) und darunter ein optionaler **Zusatzbuchstabe nach den Zahlen** (`OHNE` /
  `A` / `B`, Standard `OHNE`) für Stände wie „A66A", „A66B", „F232A", „V171B" (laut `EDDF-Gates.pdf`
  gibt es sie wirklich). Beispiele: „A15", „V162", „A66A". Das übersteuert jede Automatik.
  (In der Standliste gibt es außerdem `C14S`/`C15S`/`C16S` - ein `S`-Zusatz ist bewusst nicht im Picker.)
  Ein manuell gesetztes Gate wird als `gateSource: 'manual'` gespeichert (`patchLocal`/`strip:setGateManual`)
  und zusätzlich per `#LBGTE` an Aurora geschickt - darüber teilen sich die Nutzer des Tools ihre Gates, siehe
  „Gate-Sync über Aurora" unten. Ein aus Aurora übernommenes Gate trägt `gateSource: 'aurora'`
  („Aus Aurora übernommen - Tippen zum Ändern").
  - **Inbound**: zusätzlich ein „STATTDESSEN ZIEHEN"-Button im Popover, der ein echtes Gate aus
    `GL_EDDF_AIRAC2606.pdf` zieht (`backend/src/pdf/GateListParser.js`), passend zu Airline (aus dem
    Callsign-Präfix) und Schengen-Status der **Herkunft** (`strip.departure` - das ist für einen
    Inbound die relevante Grenzkontroll-Frage, nicht das Ziel, das für jeden Inbound ohnehin EDDF
    ist). Beliebig oft neu ziehbar. Hat die Airline keinen Eintrag in der Gateliste (z. B. ein Privat-Callsign wie
    `DEABC` → „DEA"), gibt es nichts zu ziehen: der Toast sagt „No gate data for airline DEA ...", die manuelle
    Eingabe geht immer. Jeder Fehlerfall von Ziehen/Setzen (unbekannter Streifen, Ausnahme) erscheint als Toast -
    der Handler schwieg früher bei einem unbekannten Streifen und hatte beim Ziehen kein `try/catch`.
  - **Outbound**: kein Zieh-Button - das automatische Gate kommt hier bereits aus etwas Besserem als
    einer Zufallsziehung (Live-Position gegen `EDDF-Gates.pdf`, siehe „Gate-Koordinaten &
    Auto-Detection" unten), die manuelle Eingabe ist hier reines Fallback für einen realen Stand, den
    die Chart-Daten dieses Tools nicht kennen.
  - Aus jedem gesetzten Gate (ob gezogen, auto-erkannt oder manuell) wird zusätzlich `apronArea`
    (Nord/Süd) abgeleitet, angezeigt als „(N)"/„(S)" neben XING - siehe dort für die eine Stelle, an
    der diese Ableitung auf Vermutung statt auf explizit gelesenem Text beruht.
- **XING (Centerbahn-Querung, nur Inbounds)** – (`CrossingPointControl.jsx`). Apron wählt einen
  Querungspunkt aus den von dir vorgegebenen Standardwerten (`eddfProcedures.CROSSING_POINTS`:
  BR25 → T/M8/M30/Y, BR07 → T/M6/M8) und tippt **„REQ CROSS"**; der Button blinkt dann amber
  (`animate-pulse`) bis Tower reagiert. Tower sieht bei einer offenen Anfrage ein blinkendes
  „ANFRAGE!" plus genau zwei Optionen - **bewusst kein einfacher „Ablehnen"-Button**, GND hat hier
  keine echte Alternative zur Wahl, Tower muss sich stattdessen konkret festlegen:
  - **ACCEPT** (grün): bestätigt exakt den angefragten Punkt.
  - **ALTERNATIVE** (amber): öffnet dasselbe Standard-Crossings-Dropdown wie Apron's eigene Auswahl:
    die getroffene Wahl überschreibt den angefragten Punkt und geht als modifizierte, finale
    Freigabe an Apron zurück (`crossingPoint` überschrieben, `crossingStatus: 'approved'` - Apron
    sieht danach denselben grünen „OK"-Zustand wie bei direkter Annahme, nur mit dem geänderten
    Punkt).
  **Welcher der vier/drei Punkte zu Nord bzw. Süd gehört, steht in keiner der beiden Quellen** - weder
  die Gateliste noch die Quickview-Charts nennen diese Zuordnung - daher zeigt dieses Tool nur die
  abgeleitete Apron-Seite als Kontext an (siehe GATE oben) und
  überlässt die eigentliche Punktwahl bewusst dem Controller, statt eine Zuordnung zu erfinden.
- **RWY (beide Richtungen) / APP (nur Inbounds)** – Runway-Dropdown gefiltert nach Betriebsrichtung,
  Approach-Typ-Dropdown (ILS/ILS Y/ILS Z/RNP X/RNP Y/RNP Z/GLS/GLS Y/GLS Z/VIS) **nur bei Inbounds** -
  Outbounds bekommen laut Vorgabe kein APP-Feld, da Anflugart Abflüge nicht betrifft. Für keins von
  beiden gibt es einen 3rd-Party-Befehl in der Aurora-Doku (obwohl Aurora intern durchaus ein
  „Runway"-Label-Feld kennt) – auch das läuft rein über `patchLocal`, sichtbar nur in diesem Tool.
- **SID-Button (nur Outbounds) / STAR-Button (nur Inbounds)** – schlägt anhand des ersten (Abflug)
  bzw. letzten (Ankunft) Wegpunkts der Route und der aktuellen Betriebsrichtung passende Frankfurter
  Verfahren vor. Für SIDs **komplett aus der SID-Tabelle von `QV_EDDF_AIRAC2610.pdf`** (`backend/src/pdf/
  QuickviewParser.js`, per `eddf:sidTable` an alle Clients verteilt): pro Zelle Wegpunkt, Pistenspalte(n)
  (25C/25L/07C/07R/18, verschmolzene Zellen gelten für beide Pisten), Chart-Formatierung (fett = bevorzugt,
  Klammer = Genehmigung nötig) und Hintergrundfarbe = **Initial Climb dieser SID** (weiß 4000ft, blau
  5000ft, gelb FL070 - die „Initial Climb"-Zeile der Chart ist eine Farblegende, kein Pistenwert). Es
  gibt keine handgepflegte Fallback-Tabelle mehr. Die Reihenfolge im Dropdown: für den Flug laut Chart-
  Legende gesperrte Designatoren zuletzt, dann passende (WTC/Triebwerke/EDDF-Ortszeit), dann Chart-
  Präferenz. Prüfung: `node frontend/src/constants/eddfProcedures.check.mjs` und `node
  backend/src/pdf/QuickviewParser.js`. Eine Auswahl sendet den Verfahrensnamen ganz normal per `#LBWP` – Auroras
  eigene Doku listet das Waypoint-Label explizit als den Ort, an dem „the active cleared waypoint,
  STAR, SID, or procedure" angezeigt wird, das ist hier also kein Workaround, sondern genau die
  vorgesehene Verwendung.

  **Die Piste folgt der SID** (19.10.): Jede Zeile trägt die Piste ihrer Chart-Spalte (`MARUN4W 25C`,
  `MARUN5R 18`), und die Auswahl trägt sie automatisch ins RWY-Feld des Streifens ein
  (`FlightStrip.handleSidStarSelect`) - eine SID von Bahn 18 setzt 18, eine Centerbahn-SID die Centerbahn. Eine
  über zwei Spalten verschmolzene Zelle (25C+25L bzw. 07C+07R) gilt für beide Pisten und bekommt standardmäßig die
  **Centerbahn** (25C/07C), außer der Streifen ist ausdrücklich für die andere Piste (25L/07R) freigegeben. Die
  Liste bietet immer die Centerbahn bzw. die gewählte Piste plus Bahn 18 an; steht der Streifen schon auf 18,
  bleiben die Centerbahn-SIDs trotzdem drin (eine Auswahl stellt die Piste zurück). Nur SIDs: ein VFR-Meldepunkt
  oder eine STAR lässt die Piste in Ruhe. **Rückenwind auf Bahn 18** (ab 15,0 kt, siehe „Wind je Bahn" in der
  Kopfzeile): die SIDs von 18 stehen dann unten, die Alternative der Centerbahn oben - auch eine mit ★ markierte
  18-SID -, und der Kopf der Liste sagt es (`runway18Last`, `SidStarPicker`).

  SID-String (`generateSidString()`): voller Wegpunktname + Zähler + Designator, Leerzeichen, Piste (MARUN →
  „MARUN3W 25C"). Eine frühere Fassung kürzte den Wegpunkt um den letzten Buchstaben („MARU3W") - die dritte
  Live-Test-Runde hat das als falsch bestätigt, die Kürzung ist entfernt.

  **Einstiegs-Wegpunkt** (20.10.): beginnt die Route mit `DCT` („DCT MARUN UN601 …"), gilt der erste echte Wegpunkt
  danach (`firstRouteWaypoint` in `eddfProcedures.js`) - in jeder Schreibweise, auch bei mehreren DCT; eine vorangestellte
  Geschwindigkeits-/Höhengruppe (`N0450F350`) zählt ebenfalls nicht als Wegpunkt. Danach greift wie bisher die
  Stammerkennung („MARUN8M" → MARUN). Besteht die Route nur aus DCT, kommt die Meldung „Kein bekanntes EDDF-SID-Verfahren".
- **CLRD APP-Button (nur Inbounds)** – setzt in einem Rutsch Altitude auf Auroras dokumentierten
  APP-Code (`-1`) und Waypoint auf den zusammengesetzten String (z. B. „ILS Y" + „25R" → `ILSY25R`),
  über die normalen `#LBALT`/`#LBWP`-Aktionen. **Smart**: sind RWY und APP auf dem Streifen bereits
  beide gesetzt, wendet ein Tipp die Kombination sofort an, ganz ohne Popover; ist nur eins von beiden
  gesetzt, fragt das Popover nur nach dem fehlenden Feld; sind beide leer, fragt es wie gehabt beides
  nacheinander ab.
  **Am Boden** (20.10.) verschwinden beim Inbound die Felder RWY und APP - die Vorauswahl dafür (`isOnGround` in
  `utils/airborne.js`, ausgewertet in `StripAssignmentRow`): Auroras On-Ground-Flag, oder - das Flag kann fehlen oder falsch
  sein - eine Höhe bis 461 ft **und** unter 50 kt (so zählen die letzten 100 ft der Final nicht). Die Werte bleiben am
  Streifen; in der Luft (auch nach einem Durchstarten) sind die Felder wieder da. STAR, CLRD APP und XING bleiben.

Darunter eine weitere Reihe mit den Handoff-/Zusatzaktionen:

- **ASSUME / REL** – ein kontextabhängiger Button: leer → „ASSUME“ (`#TRAS`), zugewiesen → zeigt
  die zuweisende Station und wirkt als „REL“ (`#TRRE`). Der Button kennt nicht die eigene
  Login-Station (siehe `#CONN`-Einschränkung unten) – er zeigt ehrlich Auroras tatsächlichen
  `assumedStation`-Wert, Aurora selbst entscheidet, ob eine Aktion erlaubt ist.
- **NEXT ATC / XFER (2-Schritt-Transfer)** – „NEXT ATC" öffnet ein Popover mit online befindlichen
  Lotsen: Auroras eigenes `#ATC`/`#ATCT` gemerged mit der öffentlichen **IVAO-Whazzup-Tracker-API**
  (`api.ivao.aero/v2/tracker/whazzup`, kein OAuth nötig - anders als IVAO's private API - siehe
  `WhazzupClient.js`), gefiltert auf EDDF-/EDGG-Stationen. Ein Tipp dort **wählt nur vor** (lokaler
  React-State, noch nichts gesendet); der Stationsname erscheint auf dem NEXT-ATC-Button. Erst ein
  zweiter, expliziter Tipp auf **XFER** löst `#TRTR` tatsächlich aus und merkt sich die gemeldete
  Frequenz lokal (`nextStationFreq`), sichtbar in der „NEXT:"-Anzeige des Streifens.
- **Fadenkreuz-Icon** – zentriert/selektiert den Flieger auf Auroras eigenem Radarbildschirm
  (`#ZSTR`).
- **Info-Icon** – kantiges Overlay mit Flugplan-Kurzübersicht (Muster, Wake Turbulence, Dep/Arr/Altn,
  Regeln, Route, Remarks). Zeigt sofort die bereits im Strip zwischengespeicherten `#FP`-Daten und
  stößt zusätzlich einen frischen `#FP`-Refresh an (falls der Pilot die Route geändert hat).
- **Chat-Icon** – Standardanweisungen (CPDLC-Style) aus `frontend/src/constants/textMacros.js`
  (frei editierbar), ein Tipp sendet die Phrase per `#MSGPM` als Privatnachricht an den Piloten
  (v. a. für /T-Textpiloten gedacht).

Fehlgeschlagene Aktionen (z. B. Assume auf einen bereits von anderer Station übernommenen Flieger)
erscheinen als Toast-Meldung unten im Bildschirm statt als stiller Fehlschlag - 12 Sekunden lang, ein Tipp schließt
sie (anfangs 4 s: zu kurz, um einen Aurora-Fehlertext zu lesen).

Änderungen werden über Socket.io an alle verbundenen Geräte gebroadcastet – mehrere iPads bleiben
also synchron (inklusive des lokalen VAPP-Markers).

## Notfall-Management (Emergency)

Jeder Streifen (beide Richtungen) hat oben eine immer sichtbare **EMERG**-Taste. Ein Tipp setzt
`strip.emergency = true` (reine lokale Anmerkung, kein Aurora-Bezug), pinnt den Streifen **an die
absolute Spitze seiner Liste** - noch vor der manuellen Drag-Reihenfolge und dem Standard-Sortierkriterium
(`InboundOutboundBoard.computeDisplayOrder`) - zeichnet die Karte mit einem roten Rahmen und öffnet
sofort ein Formular (`EmergencyModal.jsx`): Art des Notfalls (Auswahl gängiger Fälle + „Sonstiges"-
Freitext), Personen an Bord, verbleibender Kraftstoff (Zeit/kg/lbs), Gefahrgut (Ja/Nein + Freitext),
Frequenzwechsel möglich (Ja/Nein), Piste räumen möglich (Ja/Nein), Sektor sperren (Ja/Nein). Jedes Feld
speichert sofort (`patchLocal`) - „Save/Close" schließt daher immer sicher, auch bei einem unvollständig
ausgefüllten Formular. **„Notify Adjacent Sectors"** kodiert das Formular als Text und verschickt es per
`#MSGPM` an jede Station aus dem im Hintergrund gepflegten Nachbar-ATC-Cache (`neighborAtc`, siehe unten) -
ein Ersatz für „die direkt angrenzenden aktiven Lotsen", da eine echte Handoff-Ketten-Nachbarschaft die
eigene Stations-Identität bräuchte (siehe `#CONN`-Einschränkung). Liest bewusst den Cache statt live
`#ATC`/`#ATCT` nachzufragen - maximal `neighborAtcIntervalMs` alt, aber genau im Notfall-Moment keine
zusätzliche Aurora-Last erzeugen ist wichtiger als hundertprozentige Aktualität dieser Liste. Ein separater Button im Formular
(„Notfall aufheben") setzt `emergency` bewusst getrennt von der kleinen EMERG-Taste zurück, damit ein
versehentlicher Tipp die Markierung nicht sofort wieder löscht.

**An den XFER-Filter gekoppelt:** „Notify Adjacent Sectors" ging vorher blind an jede Station im
`neighborAtc`-Cache, auch an eine, die der Lotse über das „⚙ XFER-FILTER"-Menü (siehe „Next ATC /
Transfer-Dropdown" unten) bewusst als irrelevant ausgeblendet hat - zu viele Empfänger für einen
Notfall-Push. `FlightStrip.jsx` berechnet beim Klick auf „Notify Adjacent Sectors" die aktuell
sichtbare Teilmenge (`neighborAtc` minus `hiddenStations`) und schickt diese Callsign-Liste als
`stations` mit; `server.js`s `emergency:notifyAdjacent`-Handler schneidet sie mit seinem eigenen
`neighborAtc`-Cache (nie blind vertraut - schränkt nur ein, fügt nie eine Station hinzu, die der Cache
nicht ohnehin kennt). Fehlt `stations` oder ist die Schnittmenge leer, wird **niemand** benachrichtigt -
bewusst lieber zu wenige als zu viele Empfänger, genau der Zweck des Filters.

## VFR/IFR-Umschaltung & lokale „IFR CANC"-Zeitmarke

Der Flugregel-Wert aus dem Flugplan (`flightRules`: I/V/Y/Z) steuert, ob SID/STAR oder die vier
EDDF-Pflichtmeldepunkte angeboten werden:

- **V** (reiner Sichtflug) - immer VFR, kein Umschalt-Button, das SID/STAR-Popover zeigt sofort
  `Lima / November / Sierra / Romeo 1` (`VFR_REPORTING_POINTS`, `eddfProcedures.js`) statt Verfahren.
- **Y/Z** - `VfrIfrToggle.jsx` zeigt einen expliziten **IFR MODE / VFR MODE**-Umschalter. Y bedeutet
  „IFR-Flugplan, in der Luft aufgehoben" - beim ersten Umschalten nach VFR stempelt das Tool automatisch
  die aktuelle UTC-Zeit als **„IFR CANC HH:MMZ"** auf den Streifen (`ifrCancTimestamp`).
- Beide (`vfrModeActive`, `ifrCancTimestamp`) sind reine `patchLocal`-Felder wie Ground-Status/Pushback -
  **werden nie an Aurora gesendet**, exakt wie in der Vorgabe gefordert.

## LVO (Low Visibility Operations, früher „LVP-Modus") und VMC/IMC

Das Backend fragt periodisch (`METAR_INTERVAL_MS`, Default 60 s, plus einmal wenige Sekunden nach jedem
(Re-)Connect) EDDFs eigenes METAR über `#METAR` ab. Laut Doku lautet die Antwort `#METAR;Metardata` - der
Text direkt hinter dem Befehlscode, **ohne** ICAO-Feld (`AuroraSyncService.requestMetar`; die frühere
Annahme `#METAR;ICAO;Text` hat gegen echtes Aurora immer einen leeren String geliefert, die LVP-Erkennung
hat damit nie ein METAR gesehen; eine leere Antwort - Aurora direkt nach seinem Neustart - wird ignoriert,
das letzte METAR und der LVP-Zustand bleiben). Das METAR wird gegen die vorgegebenen Trigger geprüft
(`backend/src/aurora/metarLvp.js`, Selbsttest `node backend/src/aurora/metarLvp.js`): `BKN001` oder `OVC001`, RVR **600 m oder weniger**
(bei mehreren Bahnen genügt eine, `M0050` zählt, `P2000`/`P0600` nicht), `VV///` oder ein explizites `CAT II`/`CAT III`. Gelesen
wird nur das aktuelle Wetter: ein `TEMPO`/`BECMG`-Trend und die Bemerkungen (`RMK`) schalten nichts ein. Der gelbe Streifen unter der
Kopfzeile heißt jetzt „LVO - Low Visibility Operations anwenden" (Code und Zustand heißen intern weiter `lvp`; das
VIS-Anflug-Verbot hängt am selben Zustand). Zwei Korrekturen dabei: `VV///` hat vor einem Leerzeichen nie ausgelöst (das
Muster `` hinter dem Schrägstrich passte nicht), und RVR mit Vorsatz (`M0050`) wurde nicht gelesen.
**VMC/IMC** der Kontrollzone zeigt die Kopfzeile als Abzeichen („VMC" grün, „IMC" gelb, Tooltip mit der Regel; `visibilityCondition` in
`frontend/src/utils/metar.js`): **VMC** bei Sicht 5000 m oder mehr **und** keiner BKN/OVC-Schicht unter 015 (1500 ft), sonst **IMC**;
CAVOK ist VMC, eine Vertikalsicht (`VV002`, `VV///`) zählt als Wolkenuntergrenze (IMC), nur das aktuelle Wetter. Ohne METAR oder
ohne Sichtgruppe steht kein Abzeichen (nicht geraten); es hängt nicht an den Wetter-Schaltern der Kopfzeile. Mock:
`AURORA_MOCK_SKY="3000 BKN012"` ersetzt Sicht und Wolken (Launch-Config `test-mock-aurora-sky`).
`lvp:status` wird bei Änderung des LVP-Zustands **oder des METAR-Texts** an alle Clients gebroadcastet; die
Kopfzeile zeigt daraus immer **ATIS-Kennbuchstabe, Wind und QNH** (`ATIS B  WIND 240°/08KT  QNH 1015 141350Z`,
`—` bis der jeweilige Wert da ist; der Tooltip enthält den vollen METAR-Text, die Zeitgruppe zeigt das Alter -
`frontend/src/utils/metar.js`). Der **ATIS-Buchstabe** steht links vom Wind und kommt aus der IVAO-Whazzup-Datei
(`WhazzupClient.detectAtis`): bei IVAO hängt die ATIS an der Controller-Station, die sie veröffentlicht (z. B.
`EDDF_APP`), `atis.revision` ist der Buchstabe, bei mehreren EDDF-Stationen gewinnt die neueste Aufnahme; der Tooltip
nennt Station und Aufnahmezeit, ohne veröffentlichte ATIS steht `—`;
ein neu verbindendes Gerät bekommt sofort den aktuellen Stand inklusive des zuletzt gelesenen METAR-Texts
(nicht nur beim nächsten Wechsel - siehe Testing-Hinweis unten). Aktiv zeigt die Kopfzeile ein gelbes
Warnband mit dem METAR-Text und sperrt **VIS** in jedem Inbound-Approach-Dropdown
(`isRunway25RRestricted`-Schwesterlogik direkt in `FlightStrip.jsx`).

## Audio-/Blink-Warnsystem

Ein **Sound On/Off**-Button in der Kopfzeile (`useAudioAlerts.js`) entsperrt einen Web-Audio-Context
per echtem Tap (auf iOS zwingend nötig) und synthetisiert alle Töne selbst per Oszillator - keine
externen Audiodateien. Er bleibt der eine echte „alles aus"-Schalter (nur ein echter Tap kann iOS'
Audio-Sperre lösen) - ein zweites, feineres Menü **„⚙ SOUNDS"** (Sound Management, `SoundSettingsMenu.jsx`)
sitzt zusätzlich in der Kopfzeile und lässt drei Kategorien unabhängig per Checkbox ein-/ausschalten
(seit dem Einstellungs-Menü im Settings-Store `sound.categories`, der alte `localStorage`-Schlüssel
`aurora-connector.soundCategories` wird beim ersten Start einmal übernommen - eine echte Standing-Preference, im
Gegensatz zum Sound-On/Off-Zustand selbst, der bewusst NICHT persistiert wird, da ein AudioContext
ohnehin keinen Reload übersteht). **Lautstärke, der Klang je Ereignis und „Wiederholen bis quittiert"** stehen im
Einstellungs-Menü (Reiter WARNUNGEN & TON, siehe „Einstellungen-Menü"):

- **Warnungen (Emergency)** - aggressiver 4-Ton-Sweep (`playAggressiveTone`), ausgelöst wenn ein Streifen
  neu `emergency: true` wird. Nicht rollengebunden - ein Notfall ist unabhängig von der eigenen Position
  relevant.
- **Intercom / COORD** - fasst die beiden bereits bestehenden Ereignisse zusammen:
  - **REQ CROSS** (Apron → Tower) - doppelter Chime, ausgelöst wenn `crossingStatus` neu auf `'requested'`
    wechselt, nur für die Tower-Rolle.
  - **Eingehende Baylist-Anfrage** - hoher Ping, ausgelöst wenn ein neuer `#BAY`-Eintrag auftaucht, nur
    für die Approach-Rolle.
- **Transfer-Pings** - kurzer, dezenter Ping, ausgelöst wenn ein neuer Callsign in der (geräteübergreifend
  geteilten, nicht rollengefilterten) Inbound-Liste auftaucht. Bewusste Näherung: dieses Tool kann „an
  MEINE Station übergeben" nicht zuverlässig von „irgendwohin übergeben" unterscheiden (dieselbe
  `#CONN`-Einschränkung wie überall sonst - siehe Einschränkungen unten) - „neu im Inbound-Bestand" ist
  der nächstliegende, ehrliche Ersatz, dieselbe Näherung, auf der schon der blaue „Inbound, noch nicht
  assumed"-Akzentrahmen am Streifen selbst beruht (`stripAccentClass()` in `FlightStrip.jsx`).

Zwei der ursprünglich fünf in der Vorgabe genannten Ereignistypen (eingehende Textnachricht, IDENT, STCA)
sind weiterhin als Ton-Funktionen fertig implementiert (`frontend/src/audio/alertSounds.js`), aber
**bewusst an keiner Stelle aufgerufen** - siehe „Bekannte Einschränkungen" für den Grund (keine
dokumentierte Aurora-3rd-Party-Datenquelle für keinen der beiden).

## Standby Queue & Globale Liste

- **Standby Queue** - eine dritte, immer sichtbare, geräteübergreifend geteilte Fläche unterhalb von
  Inbound/Outbound (`StandbyQueuePanel.jsx`). Der **„→ QUEUE"**-Button auf jedem Streifen öffnet eine
  Grund-Auswahl (IFR Clearance/Startup/Pushback/Taxi/Sonstiges) und legt einen `{callsign, reason}`-
  Eintrag im Backend an (`standby:add`/`standby:remove`, rein In-Memory wie `order`). Bewusst **keine
  echte Kopie des Streifens**: `StripStore` ist pro Callsign eindeutig, ein zweiter Datensatz wäre nicht
  sauber abbildbar - die Queue zeigt stattdessen kompakte Karten, die auf denselben Live-Streifen
  zurückverweisen (der volle, interaktive Streifen bleibt unverändert in seiner Inbound-/Outbound-Spalte).
- **Globale Liste** (`GlobalFallbackList.jsx`) - standardmäßig ausgeblendet, per Kopfzeilen-Button
  einblendbar (Filter und **↩ REAKTIVIEREN** siehe „Global Fallback List" unten). Zeigt die Streifen als
  volle, interaktive `FlightStrip`-Karten - kein separates, abgespecktes Bauteil, da ein Controller, der
  hierher greift, wirklich etwas am Streifen tun will.

## Sichtbarkeit & Priorisierung im Board

- **Inbound-Fenster** (Standard 30 Minuten, im Menü ⚙ 15/30/45/60): Ein Inbound verschwindet aus der Haupt-Inbound-
  Spalte, sobald mehr als diese Zeit bis zum ETO des letzten bekannten Wegpunkts verbleibt (`utils/boardFilter.js`
  `withinInboundWindow`, mit 15 Minuten Kulanz nach hinten). Die ETO stammt aus `#TRPATHL`/`#TRPATHA`,
  das ohnehin für den Wegpunkt-Index abgefragt wird (`AuroraSyncService.fetchFlightPlan` schreibt jetzt
  zusätzlich `lastFixEto` auf den Streifen) - Aurora hat kein direktes „Minuten bis Landung"-Feld. Ein
  Streifen ohne auswertbare Pfad-Daten wird **nie** versteckt (fail-open); Notfälle ebenfalls nie.
  Ausgeblendete Inbounds bleiben über die Globale Liste erreichbar.
- **Notfall-Pinning**: siehe oben, überstimmt sowohl manuelle Drag-Reihenfolge als auch EOBT/Callsign-
  Standardsortierung.
- **Deckkraft nach Zuständigkeit (vereinfacht)**: Ein von irgendeiner Station übernommener
  (`assumedStation` gesetzt) oder als Notfall markierter Streifen erscheint mit voller Deckkraft, alle
  anderen gedimmt (60 %). Die in der Vorgabe verlangte feinere Unterscheidung „von mir selbst
  übernommen" vs. „direkter Nachbar in der Handoff-Kette" bräuchte die eigene Stations-Identität dieses
  Connectors, die wegen der `#CONN`-Doku-Unklarheit (siehe unten) bewusst nicht ermittelt wird - diese
  Vereinfachung ist eine bewusste, dokumentierte Näherung, keine vergessene Funktion.

## Zusätzliche Streifen-Felder

- **WTC-Badge** (`WtcBadge.jsx`) - zeigt die Wake-Turbulence-Kategorie (L/M/H/J) direkt aus dem
  Flugplan-Feld, keine Herleitung.
- **Squawk-Mismatch** - `SquawkButton.jsx` färbt sich orange (bewusst nicht Amber, das ist für
  ATC-zugewiesene Werte reserviert), sobald zugewiesener (`ssrLabel`) und live gemeldeter (`ssrSet`)
  Code beide gesetzt und unterschiedlich sind.
- **25R-Sperre für Heavy/Super & VFR** (`isRunway25RRestricted`, nur Inbound-RWY-Dropdown): A388,
  B74* (Wildcard für die ganze B742/B744/B747-8-Familie), B77X, A35K, DC10, MD11, L101 sowie jeder
  VFR-Flug sperren 25R als wählbare Option (durchgestrichen, deaktiviert).
- **Text-Piloten (/T)** - `TextMacroMenu.jsx` erkennt einen textbasierten Piloten über Auroras eigenes
  `voice`-Feld im Traffic-Position-Record (Wert `'3'`, dieselbe V/R/T-Konvention wie in IVAOs eigenen
  Clients - nicht unabhängig gegen ein echtes Aurora verifiziert) und schickt Standardanweisungen dann
  über **`#MSGFR`** (Primärfrequenz) statt `#MSGPM` (Privatnachricht), inklusive eigener Kennzeichnung
  im Popup-Header und grüner statt Amber-Einfärbung des Icons.
- **QDM-Werkzeug (Anker-Icon, im WPT-Feld)** - Tippen bei zwei verschiedenen Streifen berechnet live
  Distanz (NM) und Peilung zwischen den beiden Flugzeugen aus ihren `#TRPOS`-Live-Koordinaten
  (`frontend/src/utils/geo.js`, Haversine + Anfangspeilung - reine Geometrie). Erscheint als
  schwebendes Banner oben („DLH2WW ↔ DLH400: 14.6 NM | 239°"), das bei jedem Positions-Update
  automatisch neu berechnet wird (kein eigener Timer nötig - hängt einfach an `strips`, das ohnehin
  per Polling aktualisiert wird). Ein Tipp auf das Banner selbst ist der einzige Reset-Weg: beendet
  das Tracking, blendet das Banner aus und setzt beide Anker-Buttons zurück. Rein lokaler
  React-State pro Gerät (wie die ATC-Position-Wahl) - kein Aurora-Bezug, keine Socket.io-Synchronisation.
  Eine dritte Auswahl wird ignoriert, solange ein Paar aktiv ist; erneutes Tippen auf einen der beiden
  aktiven Anker hebt nur diesen einen auf. **Peilung ist eine Näherung, keine Chart-genaue Angabe**:
  angezeigt wird die missweisende (magnetische) Peilung, dafür auf die wahre Peilung (exakte Kugel-
  geometrie) eine feste Missweisungs-Konstante für den Raum Frankfurt angewendet (+3,6° Ost, Stand
  2026-09-13 nach aktuellem World Magnetic Model) - ein einzelner, für die ganze Region gültiger,
  aber nicht AIRAC-exakter und langsam driftender Wert (~0,1-0,2°/Jahr), keine wegpunktspezifische
  Chart-Angabe.
- **Zielflughafen-Decoder (nur Outbound)** (`AirportCodeTooltip.jsx`) - der ICAO-Code im Outbound-
  Streifen (gepunkteter Unterstrich als Antipp-Hinweis) öffnet ein kleines, schwebendes Pop-up
  (`ICAO - Stadt`, z. B. „EDDM - München"). Zuerst die lokal kuratierte deutsche Tabelle
  (`constants/airportNames.js`, Deutschland/Europa + die für EDDF-Verkehr realistischen
  Interkontinental-Hubs). Jeder andere Code wird beim Öffnen vom Connector erfragt (Socket `airport:lookup`,
  `backend/src/airports.js`): `ICAO_Airports.json` im Projekt-Root enthält ~19.800 Flughäfen der **OurAirports**-Datenbank
  (gemeinfrei, ein CSV-Download; `npm run fetch:airports` = `scripts/fetch-airports.js`, `--selftest`, bei Bedarf von Hand
  wiederholen - der Build fasst das Netz nie an, `stage-release-assets.js` kopiert die Datei). Angezeigt wird dann
  „GCLP - Gran Canaria Island (Spanien)" (Ort aus OurAirports, Land deutsch über `Intl.DisplayNames`); „…" steht nur den
  Moment der Abfrage, die Antwort wird je Code gemerkt, und ohne Antwort des Connectors fragt der nächste Tipp erneut.
  „Unknown Airport" bleibt nur für Codes, die auch OurAirports nicht kennt (oder geschlossene Plätze). opennav.com bietet
  keinen Massen-Download (nur Seite für Seite), deshalb nicht angezapft. Schließt sich automatisch nach ~3,5s oder bei Tap außerhalb.
  Bewusst dunkel/abgerundet **unabhängig vom Light/Dark-Mode** (`bg-gray-800`, `border-radius: 6px`
  per Inline-Style) - beides sind gezielte, kommentierte Ausnahmen von den sonst app-weiten Regeln
  (Theme-Tokens bzw. „keine abgerundeten Ecken", siehe `styles/index.css`), passend zum Wunsch nach
  einer nativen-Tooltip-Optik statt einem weiteren Picker im Radar-Look. Wie jedes Feld in Row 2 erst
  antippbar, sobald der Streifen assumed ist (rein informativ, kein Aurora-Bezug, aber bewusst nicht
  in die Ausnahmeliste von ASSUME/Locate/Flugplan aufgenommen, um den Scope auf genau das zu
  beschränken, was angefragt wurde).

## Baylist-Koordination (nur Rolle Approach)

`BaylistCoordControl.jsx`, sichtbar auf jedem Streifen sobald die gewählte ATC Position zur
Approach-Gruppe gehört (unabhängig von Inbound/Outbound - Approach umfasst laut Vorgabe auch eine
Departure-Teilrolle). Das Backend pollt Auroras natives `#BAY` (`AURORA_INTERVAL` `BAYLIST_INTERVAL_MS`,
Default 10 s) und broadcastet die komplette Liste (`baylist:update`) - inklusive eines sofortigen
Snapshots für jedes neu verbindende Gerät, nicht nur bei der nächsten Änderung. Ein offener Eintrag
für den Callsign eines Streifens zeigt **ACC/REJ/ADJ** (Adjust öffnet ein kleines Gegenvorschlag-
Textfeld); die Antwort geht als `#MSGPM`-Text an die anfragende Station (`accept CALLSIGN`,
`reject CALLSIGN`, `BAY revise CALLSIGN / Text1 / Text2` - siehe Trennzeichen-Hinweis unten). Ein
**COORD**-Button auf jedem Streifen öffnet umgekehrt ein Formular (`BaylistCoordControl.jsx`s
`CoordForm`): Empfänger-Dropdown (nur online befindliche Stationen, dieselbe Quelle wie das
Transfer-Popover - siehe „Next ATC / Transfer-Dropdown" unten), ein Eingabefeld für die gewünschte
Höhe und eines für den gewünschten Wegpunkt (Direct). Erst ein expliziter Tipp auf „SEND COORD"
verschickt `BAY offer CALLSIGN / ALT <Höhe> / DCT <Wegpunkt>` - nichts geht raus, solange das
Formular nicht bestätigt wurde. Das Ergebnis (`baylistStatus`) wird per `patchLocal` **dauerhaft am
Streifen gespeichert** und bleibt sichtbar, auch nachdem der zugehörige `#BAY`-Eintrag selbst wieder aus
Auroras Liste verschwindet - genau wie in der Vorgabe verlangt.

**Wichtig zum Text-Trennzeichen**: Die Doku beschreibt das Format nur knapp als
„`BAY offer/revise CallSign;Text1;Text2;`" (Semikolon-getrennt). `AuroraClient.sanitizeField` entfernt
aber aus jedem Argument alle Semikolons (sie sind das Feld-Trennzeichen des äußeren `#MSGPM;Ziel;Text`-
Pakets selbst - ein roher Strichpunkt im Text würde dessen Framing zerstören) - ein erster
Implementierungsversuch mit echten Semikolons im inneren Text wurde dadurch stillschweigend zu einem
unlesbaren, zusammengeschobenen String verstümmelt (bei eigenen Tests aufgefallen). Gesendet wird daher
` / ` als Trennzeichen statt `;` - lesbar und sanitizing-sicher, aber **nicht** nachweislich das exakte
Format, das ein echtes Aurora hier erwartet.

## Top-Down-Vererbung (IVAO-Prinzip)

Die Hierarchie APP > TWR > GND > DEL (`frontend/src/constants/topDown.js`, `HIERARCHY` - GND ist hier
derselbe Begriff wie überall sonst im Code `apron`, nur unter dem im Top-Down-Kontext geläufigeren
Namen) entscheidet, wessen UI-Rechte und Streifen-Sichtbarkeiten ein Gerät gerade hat. Über den
**„ONLINE STATIONS"**-Button neben der ATC-Positionswahl (`OnlineStationsMenu.jsx`) hakt man ab, welche
*anderen* Positionen aktuell separat besetzt sind - genuine geteilte State (`onlineStations` in
`server.js`, wie `runwayConfig`), nicht pro Gerät, da alle Controller dieselbe Antwort auf „ist da wer
drunter besetzt" brauchen. Die eigene gewählte Position gilt dabei immer implizit als online.

`effectiveGroupsFor(myPosition, onlineStations)` berechnet für jede Ebene bis zur eigenen: der „echte"
Zuständige dafür ist die niedrigstrangige online befindliche Station auf oder über dieser Ebene; man
selbst deckt eine Ebene nur ab, wenn man selbst dieser Zuständige ist. Ist z. B. niemand auf GND
gemeldet, erbt TWR automatisch PUSH/TAXI dazu; ist niemand auf DEL gemeldet, erbt die niedrigste online
befindliche Station (GND oder, falls die auch fehlt, TWR, usw.) IFR-CLR/STARTUP mit. Betroffen sind
`GroundStatusRow.jsx` (Clearance/Startup/Pushback/Taxi/Lineup - inklusive der bereits bestehenden
„read-only für Nachbarrolle"-Logik, die jetzt ebenfalls über das ererbte Set statt den bloßen eigenen
Positions-Namen geprüft wird), `CrossingPointControl.jsx` und `BaylistCoordControl.jsx` (Approach bleibt
naturgemäß unbeeinflusst - niemand erbt nach *oben*).

**Granulare Sub-Sektoren innerhalb einer Gruppe (NEU)**: `onlineStations` speichert seit dieser Runde
nicht mehr nur die 4 Top-Level-Gruppen, sondern dieselben 12 konkreten Positionen aus
`atcPositions.js`s `ATC_POSITION_GROUPS`, die auch für die eigene Positionswahl zur Verfügung stehen
(Delivery; Apron Gesamt/East/West; Tower Gesamt/Nord/Süd; Approach Gesamt/Nord Approach/Süd
Approach/Arrival/Departure) - `OnlineStationsMenu.jsx` bildet exakt diese Liste gruppiert ab, statt nur
die 4 groben DEL/GND/TWR/APP-Haken von vorher. Innerhalb einer Gruppe ist die jeweils erste gelistete
Position („Apron Gesamt", „Tower Gesamt", „Approach Gesamt") die Gesamt-Position; jede weitere ist ein
Sektor, der separat besetzt werden kann. `effectiveSlicesFor(myPosition, onlineStations)`
(`topDown.js`) berechnet, welche dieser Sektoren man selbst abdeckt: Hält man selbst eine Gesamt-
Position, deckt man jeden Sektor ab, der nicht separat online gemeldet ist; hält man selbst einen
spezifischen Sektor (nicht Gesamt), deckt man ausschließlich diesen einen ab - er übernimmt keine
unbesetzten Geschwister automatisch, das bräuchte eine explizite Gesamt-Anmeldung (wie bei einer
echten vACC). Beispiel: bin ich „Approach Gesamt" und „Süd Approach" meldet sich separat, behalte ich
„Nord Approach"/Arrival/Departure, verliere aber „Süd Approach" - die äußere Vererbung von
Tower/Apron/Delivery bleibt davon unberührt (die fragt nur, ob Approach als GRUPPE überhaupt irgendwo
online ist, nicht welcher Sektor genau). Die Kopfzeile zeigt einen kleinen Hinweis („Du deckst ab: ...")
nur dann, wenn man selbst eine Gesamt-Position hält UND dadurch tatsächlich einen Sektor an jemand
anderen abgegeben hat - im Normalfall (niemand sonst online, oder man hält ohnehin nur eine
spezifische Position als eigene Arbeitsposition) bleibt er unsichtbar.

Aktuell hat diese Sektor-Feinheit noch keine eigene Konsumenten unterhalb der Gruppenebene - kein
Streifen trägt irgendeine „das ist Nord-Approach-Luftraum"-Kennzeichnung, also bleibt der praktische
Effekt vorerst auf den Header-Hinweis und die korrekte Buchführung beschränkt. `effectiveGroupsFor`
bleibt für alle bestehenden Rechte-Prüfungen (`GroundStatusRow`, `CrossingPointControl`,
`BaylistCoordControl`) unverändert auf Gruppenebene - eine Gruppe gilt dafür als „online", sobald
irgendeine ihrer Positionen (Gesamt oder ein Sektor) besetzt ist.

**Sonderfall Apron+Tower auf einer Position**: Deckt eine Position beide Rollen gleichzeitig ab (z. B.
Tower, wenn niemand separat auf GND gemeldet ist), gibt es niemanden mehr, mit dem man die
Centerbahn-Querung koordinieren müsste - `CrossingPointControl` zeigt dann eine vereinfachte Ansicht
(Punkt direkt setzen, kein REQ-CROSS/Anfrage-Hin-und-Her mit sich selbst).

## Next ATC / Transfer-Dropdown & Sichtbarkeits-Filter

Das Transfer-Popover (`TransferControl.jsx`), das COORD-Formular (`BaylistCoordControl.jsx`) und das
„⚙ XFER-FILTER"-Menü (`TransferVisibilityMenu.jsx`) zeigen **ausschließlich online befindliche
Stationen** - Auroras eigenes `#ATC`/`#ATCT` gemischt mit der IVAO-Whazzup-Liste; der frühere dritte
Fallback auf Chart-Frequenzen (Stationen, die laut keiner Live-Quelle online sind) ist entfernt, da er
einen Transfer-Vorschlag zu einer eigentlich unbesetzten Station ermöglicht hätte.

**Zero-Latency-Dropdown (Background Polling & Caching):** alle drei Komponenten oben riefen früher bei
jedem Öffnen live `fetchNeighborAtc()` auf - ein echter Aurora-Roundtrip (`#ATC` + `#ATCT`, seriell durch
`AuroraClient`s Queue-Tiefe-1 + `minSendIntervalMs`-Rate-Limit, siehe „Anti-Flooding-Maßnahmen" unten),
spürbar als Ladezeit beim Antippen - für ein ATC-Tool inakzeptabel. Jetzt pollt `server.js` `#ATC`/`#ATCT`
selbst im Hintergrund (`neighborAtcIntervalMs`, Default 12s, wie IVAOs eigene Aktualisierungsrate) und
hält das Ergebnis in einer einfachen In-Memory-Cache-Variable; dieselbe Funktion (`recomputeNeighborAtc`)
mischt zusätzlich jeden Whazzup-Tick ein, und broadcastet nur bei echter Änderung (`neighborAtc:update`,
Socket.io) an alle Clients - ein frisch verbundenes iPad bekommt den aktuellen Stand sofort beim Connect
mitgeliefert. Frontend-seitig hält `useAuroraSocket.js` das als globalen `neighborAtc`-State (kein
`fetch()`, kein Extra-Kontext nötig - der bestehende Socket.io-Hook ist bereits die geteilte Datenquelle
für die ganze App); `TransferControl`/`BaylistCoordControl`/`TransferVisibilityMenu` lesen diesen Array
rein synchron beim Öffnen, ganz ohne `useEffect`/`loading`/`error`-State. Ergebnis: das Dropdown öffnet
sich augenblicklich, unabhängig davon, ob/wie ausgelastet die Aurora-Verbindung gerade ist.

Welche der online befindlichen Stationen im Transfer-Dropdown überhaupt sichtbar sind, legt das
**globale** „⚙ XFER-FILTER"-Menü fest - eine geteilte Einstellung (`localStorage`,
`aurora-connector.transferHiddenStations`), die für jeden Flugstreifen gleichzeitig gilt. Vorher hielt
jeder Streifen seine eigene Kopie (nur bei dessen eigenem Mount aus `localStorage` gelesen), wodurch eine
Änderung an einem Streifen bei bereits gerenderten anderen Streifen nicht ankam - jetzt liest jeder
Streifen dieselbe React-State-Quelle aus App.jsx. Gilt bewusst nur für den Transfer-Dropdown, nicht für
COORD - dessen Empfängerliste war nie gefiltert und soll es auch nicht werden.

Vorgewählt (aber noch nicht per XFER gesendet) zeigt der „NEXT ATC"-Button zweizeilig Callsign **und**
Frequenz (z. B. „EDDF_APP" / „120.775", klein/gedimmt darunter) - beide stammen aus demselben
`neighborAtc`-Cache-Eintrag, kein zusätzlicher Abruf nötig. Nach dem eigentlichen Transfer zeigt der
Streifen Ziel und Frequenz weiterhin in der „NEXT:"-Zeile (siehe „Zusätzliche Streifen-Felder" unten).

**Frequenz-Formatierung (`XXX.XXX`):** weder Auroras eigenes `#ATC`/`#ATCT` noch die IVAO-Tracker-API
garantieren dem Feld nach außen hin einen Dezimalpunkt oder volle 3 Nachkommastellen - der Mock-Server
verwendet nur zufällig schon korrekt formatierte Fake-Werte, weshalb der Bug dort nie auffiel. Statt zu
versuchen, einen eventuell fehlenden Punkt zu erkennen/reparieren, baut `utils/frequency.formatFrequency()`
das Format rein positionell auf: alle Nicht-Ziffern entfernen, die ersten 3 Ziffern sind MHz, bis zu 3
weitere sind kHz (rechts mit Nullen aufgefüllt) - funktioniert identisch, ob der Rohwert schon einen Punkt
hat, ihn irgendwo mittendrin verloren hat, oder komplett fehlt (z. B. `"1208"` -> `"120.800"`). Wird an
jeder Anzeigestelle angewendet (`TransferControl.jsx`, `BaylistCoordControl.jsx`) und **vor** dem
Ablegen in `preselected`/`nextStationFreq`, nicht erst beim Rendern - eine einmal fehlerhaft in die
„NEXT:"-Zeile persistierte Frequenz sollte gar nicht erst entstehen können. Das Aurora-seitige Feld
selbst bleibt unangetastet (`parseAtcList` reicht den rohen String unverändert durch) - bewusst ein
reiner Frontend-Fix, siehe `WhazzupClient.js` für die Gegenprobe, dass `atcSession.frequency` laut
offizieller Whazzup-v2-Doku bereits das richtige, korrekt typisierte Feld ist.

## Aktuelle Höhe, Geschwindigkeit & Entfernung

- **Höhenwarnung: 1000 ft vor der freigegebenen Höhe blinkt das Altitude-Feld** (20.10., `utils/altitudeAlert.js`,
  `hooks/useAltitudeAlert.js`, `FlightLevelPicker.jsx`, CSS `.altitude-alert`): kommt ein Flieger **von weiter weg** auf
  1000 ft an seine freigegebene Höhe heran - steigend oder sinkend -, blinkt das Feld **fünfmal gelb** (je 0,5 s, danach
  wieder normal). Die freigegebene Höhe ist das Altitude-Label (ganze Hundert Fuß: 70 = FL070 = 7000 ft; APP/LND/GA und ein
  leeres Label zählen nicht), die aktuelle Höhe die Live-Höhe in Fuß (Aurora, Tracker als Rückfall). **Keine Warnung**, wenn
  der Flieger beim ersten Sehen oder bei einer neuen Freigabe schon innerhalb der 1000 ft ist (ein 1000-ft-Schritt im
  Reiseflug verlässt das Band nie - es gibt kein „1000 ft davor") und nur **einmal je Annäherung**: erneut erst, nachdem der
  Flieger wieder 1100 ft heraus war (Hysterese gegen Höhen-Zittern) oder eine neue Freigabe erteilt wurde. Nur für Streifen,
  die diese Station hat - sonst blinkte das ganze Board. Prüfung `node frontend/src/utils/altitudeAlert.check.mjs`; im Mock
  `AURORA_MOCK_LIVE=1` (sinkt mit 50 ft/s) plus `AURORA_MOCK_PREASSUMED=DLH2WW` (Launch-Config `test-mock-aurora-altalert`).
- **Ground Speed & Flight Level** - `FlightLevelPicker.jsx` zeigt zusätzlich zur zugewiesenen Höhe die
  **aktuelle Höhe, gerundet als Flight Level formatiert** (z. B. „24063" -> „FL241", „4521" -> „045" - unterhalb
  von EDDFs echter, aus `QV_EDDF_APP_AIRAC2513.pdf` gelesener Transition Altitude von 5000ft kein „FL"-Präfix, siehe
  `eddfProcedures.formatAltitudeOrFL`/`EDDF_TRANSITION_ALTITUDE_FT`), `SpeedPicker.jsx` die **aktuelle Ground Speed**
  in kt. **Quelle: Auroras eigenes `#TRPOS`** (`utils/live.js`, `liveValue`) - es ist Sekunden alt und kommt mit
  jedem Positions-Sweep; die IVAO-Tracker-API (30-s-Takt plus ihr eigenes Alter, vorher die Hauptquelle - das war die
  Ursache von „Höhe und Geschwindigkeit sind zu träge") füllt nur noch auf, wenn Aurora für den Streifen keinen Wert
  hat. Einheiten: **Höhe in Fuß** - ein echter Datensatz (`#TRPOS;DLH447;340;-1;362;0;50.047797;8.564934;2000;...`)
  zeigt 362 für einen Flieger am EDDF-Stand (Feldhöhe 364 ft); die frühere „Hundert-Fuß-Stufen"-Annahme stammte aus
  erfundenen Mock-Werten. **Speed in Knoten** (Groundspeed aus dem FSD-Positionspaket) - das nennt die Doku nicht, es
  ist die plausible Lesart; bei jedem Tracker-Poll vergleicht das Backend beide Quellen für fliegende Streifen und
  schreibt `[live] Aurora vs. Tracker (n=..): Höhe Ø-Abweichung .. ft, GS .. kt` ins Log - eine falsche Einheit fiele
  dort als riesige Abweichung auf, die richtige liegt im Bereich des Tracker-Alters (einige 100 ft / wenige kt).
  Damit die Werte auch bei viel Verkehr schnell sind, fragt der Positions-Sweep priorisiert ab (siehe
  „Positions-Sweep" unten).
- **Point-Out entfernt**: Der Finger-Icon-Button, der ohnehin nur einen ehrlichen Fehler zeigte (kein
  dokumentierter Aurora-Befehl existiert dafür), ist auf ausdrücklichen Wunsch vollständig entfernt -
  `PointOutButton.jsx` gelöscht, `strip:pointOut` aus `server.js` und `useAuroraSocket.js` entfernt.

## QDM/Anker-Werkzeug: jetzt auf Live-Koordinaten der IVAO Tracker API

Distanz und Peilung zwischen zwei per Anker-Icon ausgewählten Fliegern (`App.jsx`s `qdmResult`,
schwebendes Banner via `QdmBanner.jsx`) werden jetzt **bevorzugt aus den Live-Koordinaten der IVAO
Tracker API** berechnet (echte Haversine-Formel, `utils/geo.js`s `greatCircle`) - fällt nur auf Auroras
eigenes `#TRPOS`-Lat/Lon zurück, wenn der Callsign gerade nicht im IVAO-Netzwerk auffindbar ist (siehe
oben, betrifft jeden Mock-Server-Testflug). Da `qdmResult` an `whazzupPilots` hängt, aktualisiert sich
die Anzeige jetzt mit jedem echten Whazzup-Tick (`WhazzupClient`s `'update'`-Event, siehe unten) statt
mit Auroras eigenem, unabhängigen Polling-Takt. Kill-Switch (Klick auf das Banner beendet Tracking,
blendet aus, setzt beide Anker zurück) unverändert.

Das Banner ist `position: fixed` und saß deshalb im iOS-Standalone/PWA-Modus unlesbar unter der
Statusleiste/Notch - `fixed` positioniert sich immer relativ zum Viewport, das Safe-Area-Padding auf
App.jsx's Root-Container (siehe oben) wirkt sich auf ein `fixed`-Kind grundsätzlich nicht aus (nur ein
`transform`/`filter`/`perspective` auf einem Vorfahren würde das ändern, hier gibt es keins). Fix:
`top-2` → `top-[calc(var(--top-inset)+1rem)]` direkt am Banner selbst (`--top-inset` = iOS-Rand oben bzw. der
Mindestabstand, siehe „iPad als Web-App" unter „Mobile Darstellung").

**Live gegen echte, aktuell online befindliche IVAO-Piloten verifiziert** (nicht nur gegen Mock-Daten):
ein direkter Socket.io-Test gegen den laufenden Backend-Prozess empfing 257 echte Piloten mit der
erwarteten Form `{groundSpeed, latitude, longitude, altitude, onGround}` - der komplette
Whazzup-Fetch-zu-Broadcast-Pfad ist damit bestätigt. Ein Ende-zu-Ende-Test mit einem tatsächlich
*gepaarten* Mock-Flug war dagegen nicht möglich: die Mock-Callsigns (DLH400 usw.) existieren nur lokal
und tauchen im echten IVAO-Netzwerk nicht auf, weshalb der QDM/GS-Pfad für sie immer auf den
Aurora-Fallback läuft - dieser Fallback-Pfad selbst wurde dagegen ausführlich getestet.

`WhazzupClient.js` ist jetzt ein `EventEmitter` und feuert `'update'` nach jedem echten Fetch;
`server.js` hängt daran sowohl den ATIS-Vorschlags-Check (vorher ein eigener, von Whazzups
tatsächlichem 30s-Takt unabhängiger 5s-Timer - konnte bis zu 5s alte Daten liefern, jetzt korrekt an
den echten Tick gebunden) als auch den neuen `whazzup:pilots`-Broadcast.

## Global Fallback List: EDDF-Filter & 200NM-Radar-Filter

Standardmäßig zeigt die Globale Liste jetzt nur noch Flüge, die **EDDF explizit als Herkunft oder Ziel
im Flugplan haben** (vorher: wirklich alles, auch komplett fremde Überflüge) **oder deren Flugplan noch
unvollständig ist** (Departure oder Arrival leer - ein Pilot, der seinen Plan erst nach dem Verbinden einreicht,
musste sonst über „Show Traffic within 200 NM" gesucht werden) - der eigentliche Grund, die Liste zu öffnen
(den 30-Minuten-Inbound-Filter des Haupt-Boards umgehen), bleibt davon unberührt.
Ein Toggle **„Show Traffic within 200 NM"** ersetzt diesen Flugplan-Filter bei Bedarf durch einen reinen
Positions-Filter: unabhängig vom Flugplan werden alle Flieger gezeigt, deren Live-Position (wieder
bevorzugt aus der IVAO Tracker API, mit Aurora-Fallback) innerhalb 200NM um EDDFs Referenzpunkt liegt
(`utils/geo.EDDF_REFERENCE_POINT`, 50.0333°N 8.5706°E laut Wikipedia/SkyVector, Stand 2026-09-14 -
verschiedene Quellen nennen für EDDF leicht unterschiedliche ARP-Konventionen, ein paar hundert Meter
Unterschied, gegen einen 200-NAUTISCHE-MEILEN-Radius völlig vernachlässigbar).

**Clean-Screen-Prinzip: abgegebene und released Streifen werden archiviert.** Ein per XFER übergebener oder
released Flieger ist nicht mehr in der Verantwortung dieses Lotsen - er blockierte trotzdem weiter die aktive
Inbound-/Outbound-Ansicht. Seit 17.10. gilt das für **Inbounds wie Outbounds** (vorher blieben übergebene Inbounds
stehen, damit APP→TWR→GND-Übergaben sichtbar bleiben - das war nicht gewollt: der Streifen kommt von selbst
zurück, sobald er an diese Station zurückübergeben wird, siehe „Release und Abgabe"). Bei XFER und RELEASE setzt
der Server (`strip:transfer`/`strip:release`, siehe „Release und Abgabe" unten) sofort `archived: true` (reine
lokale Anmerkung wie VAPP/Ground-Status, kein Aurora-Feld) - kein Warten auf `#TRTR`s/`#TRRE`s Antwort nötig.
`InboundOutboundBoard.jsx` filtert `archived`-Streifen aus beiden Spalten; diese Liste hier filtert
bewusst NICHT danach, ein archivierter Streifen taucht also automatisch hier auf, erkennbar an einem
kleinen „ARCHIVED"-Tag neben dem Callsign. Ein „↩ REAKTIVIEREN"-Button (gleiche Stelle wie „→ QUEUE")
holt den Streifen zurück auf das aktive Board - z. B. bei einem Missed Approach oder Return to Stand, wenn
ein vermeintlich abgegebener Flieger doch wieder in die aktive Verantwortung dieses Lotsen fällt.

**↩ REAKTIVIEREN für alles, was das Board nicht zeigt.** Der Button stand früher nur an archivierten
Streifen; ein Flug, der nie auf dem Board war (Flugplan fehlte, Inbound außerhalb des 30-min-Fensters),
hatte keinen Weg dorthin. Jetzt zeigt jeder Streifen, den das Board nicht anzeigt (`utils/boardFilter.js`,
`onBoard`), den Button: Die Seite (Inbound/Outbound) ergibt sich aus dem Flugplan; nennt er kein EDDF,
stehen **↩ ALS INBOUND** und **↩ ALS OUTBOUND** zur Wahl. Der Klick hebt die Archivierung auf und setzt das
lokale Feld `boardOverride`, das Flugplan-Regeln und 30-min-Fenster übersteuert - aber nur, wenn die Regeln den
Streifen sonst nicht zeigen würden (ein normal wieder sichtbarer Streifen bleibt regelgesteuert und verlässt das
Board später von selbst). Wieder entfernen: das ✕ am Streifen (archiviert, schlägt den Override).

**Release und Abgabe: ein geordneter Ablauf auf dem Server (16.10.).** Gemeldet: „Beim Releasen verschwindet der
Flieger, dann kommt eine Fehlermeldung, und er taucht unassumed wieder auf." Ursache waren drei einzelne Events
(`strip:release`, `strip:clearLabel`, ein Archiv-Patch), die sich überholten: ein Update, das noch „assumed by me"
meldete - auch der Erfolg eines Label-Befehls -, hob die Archivierung sofort wieder auf (die alte Auto-Wiederkehr
feuerte bei JEDEM Update mit „archiviert und von mir assumed"), und die Label-Befehle liefen hinter dem Release auf
einen nicht mehr assumeten Flieger (Aurora-Fehler → Toast). Jetzt: `strip:release` löst auf dem Server eine Sequenz
aus (`server.js` `hideWhile`): Streifen sofort archiviert und auf allen Geräten weg → die **gesetzten** Labels löschen
(solange der Flieger noch assumed ist) → `#TRRE`. Verweigert Aurora das und der Flieger ist danach noch „von mir
assumed", kommt der Streifen zurück und der Fehlertext erscheint als Toast (vorher ein frischer `#TRPOS`: ein Timeout
kann trotzdem durchgegangen sein - dann bleibt er weg). `strip:transfer` (XFER, Inbound wie Outbound) läuft
genauso. **Wiederkehr von selbst** (`backend/src/strips/handoffWatch.js`, Selbsttest): ein archivierter Streifen kommt zurück,
wenn er an diese Station (zurück)gegeben wird - ein anderer Lotse bietet ihn an (`nextStation` = diese Station,
`assumedStation` = der andere) oder ich assume ihn -, aber nur beim WECHSEL dorthin, nie wegen eines Wiederholungs-
Updates. Das ist eine Annahme über die Darstellung eines angebotenen Hand-overs in `#TRPOS` (die Doku sagt dazu
nichts). Damit eine Rückgabe zeitnah auffällt, fragt der Positions-Sweep abgegebene Streifen 10 min lang bevorzugt ab
(`HANDBACK_WATCH_MS`). Sonst bleibt der Weg zurück die Globale Liste (↩ REAKTIVIEREN). Fehler-Toasts bleiben 12 s und
lassen sich per Tipp schließen (4 s waren zu kurz, um einen Aurora-Text zu lesen).

**Gelandete Inbounds räumen ihre Labels selbst** (20.10., `backend/src/strips/landedWatch.js`, Selbsttest `node
backend/src/strips/landedWatch.js`): ist ein EDDF-Inbound von dieser Station übernommen, am Boden (Auroras On-Ground-Flag
oder eine Höhe bis Feldhöhe 361 ft + 100 ft) und **langsamer als 50 kt** (Auroras `#TRPOS`-Geschwindigkeit; unbekannt ist nie
0), löscht der Server die gesetzten Speed-, Altitude- und Waypoint-Labels in Aurora (`clearLabels` wie bei CLR LBL, das
CLRD-APP-Leuchten geht mit). **Einmal pro Landung**: ein Label, das der Lotse danach beim Rollen setzt, bleibt; erst ein
erneuter Flug (Höhe über dem Limit) beginnt eine neue Landung. Nur für Verkehr, den diese Station hat (Aurora lehnt Labels
auf fremden Flug ab); verweigert Aurora das Löschen, erscheint einmal ein Toast, CLR LBL bleibt der manuelle Weg. Mock:
`AURORA_MOCK_LANDED=DLH2WW:25` (Launch-Config `test-mock-aurora-landed`).

**Flugpläne werden nachgeladen.** `#FP` gab es früher nur beim ersten Sichten eines Callsigns. Auf IVAO
verbinden sich Piloten oft zuerst und reichen den Plan später ein: der Streifen blieb dann dauerhaft ohne
EDDF-Bezug - auf keinem Board und nicht in der Globalen Liste (der gemeldete „Flug nach Frankfurt taucht nicht
auf"). `AuroraSyncService._refreshOneFlightPlan` liest bei jedem Verkehrs-Tick einen überfälligen Plan neu:
fehlt Departure oder Arrival alle 20 s, vollständige Pläne alle 5 min (Änderungen; eine leere Antwort - etwa von
Aurora direkt nach dessen Neustart - überschreibt nie einen bereits bekannten Plan). Wie echtes Aurora `#FP` ohne
Plan beantwortet (leerer Record oder `@ERR`), ist nicht bekannt - beides wird nachgeladen.

**Positions-Sweep.** Aurora hat kein gesammeltes `#TRPOS`, und der Client sendet höchstens 4 Befehle pro Sekunde:
ein Sweep über alle bekannten Streifen dauert ~0,3 s pro Streifen, bei vielen Streifen also Sekunden pro Runde.
`AuroraSyncService._positionPlan` fragt deshalb in **jedem** Sweep die Streifen ab, die ein Lotse ansieht („von mir
assumed", oder nicht archivierter EDDF-Verkehr, der fliegt oder rollt, oder per REAKTIVIEREN aufs Board gelegt), und
vom Rest (geparkt, Überflüge, archiviert) nur die 5 am längsten nicht abgefragten. Die Sweeps laufen direkt
hintereinander (`setTimeout` statt `setInterval`), und `AuroraClient.isBusy()` meint „Rückstau" (mehr als ein
wartender Request) - vorher war die Queue während jedes Sweeps „busy" und die anderen Poll-Loops (neuer
Verkehr!, METAR, Baylist) übersprangen jeden Tick in einem Sweep. Gemessen mit 48 Mock-Streifen: neuer Verkehr
tauchte in der alten Exe 35 s nach dem Eintreffen noch nicht auf, jetzt nach 3 s; ein fliegender Streifen
aktualisiert sich im Median alle 3,1 s statt alle 14 s (max. 5 s statt 36 s).

**Squawk-Warnung vor der Freigabe.** Weicht der aktuell gesetzte Squawk (`ssrSet`) vom zugewiesenen (`ssrLabel`) ab
(beide bekannt, als 4-stelliger Code verglichen - dieselbe Definition wie die orange Färbung im `SquawkButton`,
`utils/squawk.js`), öffnet **PUSH** (und je nach Einstellung auch TAXI, LINEUP und TO) zuerst eine Warnung mit beiden
Codes (`ClearanceGuardModal.jsx`, Schalter im Menü ⚙ unter WARNUNGEN & TON): **… FREIGEBEN** führt die Freigabe wie
gewohnt aus (bei PUSH weiter zum Pushback-Picker), **ABBRECHEN** lässt den Streifen unverändert. Der Klick fordert per
`strip:refreshPosition` einen frischen `#TRPOS` an; die Warnung liest den Live-Streifen und zeigt „SQUAWK JETZT
KORREKT", wenn der Pilot den Code gerade berichtigt hat. Ohne Abweichung (oder ohne zugewiesenen/bekannten Live-Code)
geht die Freigabe wie bisher direkt durch; eine optionale Bestätigung vor TO/CLRD APP teilt sich dasselbe Fenster.

## Notfall-Korrekturen

- **„Security/Hijack" entfernt**: aus der „Nature of Emergency"-Auswahl gestrichen, da Hijack-/
  Sicherheits-Rollenspiele im IVAO-Netzwerk gegen die Regeln verstoßen - keine bloße Bereinigung
  unwahrscheinlicher Optionen, sondern eine Netzwerk-Regel.
- **People on Board per Touch-Numpad**: das POB-Feld ist jetzt ein Button, der ein dediziertes
  3-stelliges Ziffernblock-Popover öffnet (`EmergencyModal.jsx`s `PobNumpad`, gleiches Muster wie
  SpeedPicker/HeadingPicker) statt eines einfachen Texteingabefelds - eine vierte Ziffer wird schlicht
  nicht mehr angenommen.

## Flugplan-Parsing: Intelligente SID-Erkennung

Trägt ein Pilot die **komplette SID inklusive Zähler+Designator** in die Route ein (z. B. „MARUN8M"
statt nur „MARUN"), erkennt `eddfProcedures.resolveKnownWaypointStem()` den echten Wegpunkt-Stamm, indem
geprüft wird, ob der rohe erste/letzte Routen-Token mit einem der diesem Tool tatsächlich bekannten
Wegpunkte *beginnt* - nicht anhand einer festen Zeichenzahl (EDDFs eigene Wegpunkte sind nicht
einheitlich lang: FKS hat 3 Buchstaben, die meisten anderen 5). SIDs und STARs lösen dabei gegen
unterschiedliche bekannte Wegpunkt-Mengen auf (`SID_WAYPOINT_NAMES`/Chart-Tabelle vs.
`STAR_TRANSITIONS`). Ohne Treffer bleibt der rohe Token unverändert - die bestehende „kein bekanntes
Verfahren gefunden"-Anzeige greift dann wie gehabt. Live gegen die echten, aus
`QV_EDDF_AIRAC2513.pdf` geparsten SID-Daten getestet (Mock-Flug DLH400s Route beginnt jetzt bewusst mit
„MARUN8M").

## Gate-Koordinaten & Auto-Detection

`EDDF-Gates.pdf` wird jetzt nicht mehr nur für die Liste real existierender Standnummern genutzt,
sondern auch für deren **exakte Koordinaten** (`StandListParser.js`, DMS-zu-Dezimalgrad-Konvertierung,
Format anhand eines rohen Text-Dumps der echten Datei verifiziert: „A15 ⟶N 50 02 53.33 ⟶E 008 34
07.31"). Für **Outbounds** vergleicht `server.js` bei jedem echten Whazzup-Tick die Live-Position jedes
Fliegers (wieder aus der IVAO Tracker API, inklusive `onGround`-Flag, damit nur tatsächlich am Boden
befindliche Flieger geprüft werden) gegen alle 253 realen Standkoordinaten
(`StandListParser.nearestStand`, Haversine, Toleranz 0.05NM - EDDFs Stände liegen nur wenige Dutzend
Meter auseinander) und trägt das erkannte Gate automatisch ein (`gateSource: 'auto'`), statt es nur
manuell zuzuweisen. Ein zuvor **manuell** zugewiesenes Gate (`gateSource: 'manual'`) wird nie
automatisch überschrieben. **Inbounds** funktionieren weiterhin wie vor diesem Update (Airline- und
Schengen-Status-basierte Zufallsziehung, siehe „Bedienung der Flugstreifen" oben) - diese Logik war
bereits vorhanden und wurde für dieses Update nur verifiziert, nicht neu gebaut.

Bei der Untersuchung des Gate-Auto-Detection-Themas fielen außerdem zwei echte, vorbestehende Bugs in
`GateListParser.extractGateCandidates` auf und wurden mitkorrigiert: pdf-parse's Zellentext klebt
Gate-Codes manchmal ohne Leerzeichen direkt an den folgenden Airline-Namen („J2 - J4American Airlines"),
wodurch ein `\b`-Wortgrenzen-Check am Ende eines Zahlen-Patterns fälschlich fehlschlug (Ziffer-zu-
Buchstabe ist keine Regex-Wortgrenze) - American Airlines' zweites Gate („J4") ging dadurch bisher
komplett verloren. Behoben durch `(?!\d)`-Lookaheads statt `\b`. Als Nebeneffekt davon wurde außerdem
entdeckt, dass der übrig gebliebene Text nach Abzug aller erkannten Gate-Muster fast immer genau der
Airline-Name ist - siehe „Airline-Namen" unten.

## Gate-Sync über Aurora (17.10.)

Gemeldet: „Gelabelte Gates werden weder nach Aurora noch zwischen den Nutzern des Tools synchronisiert." Stimmte - ein
Gate (gezogen oder manuell) lag nur im Speicher des eigenen Connectors. Jeder Connector läuft auf einem eigenen PC neben
seinem eigenen Aurora; **geteilt wird nur das Netzwerk hinter Aurora**. Der Weg von Nutzer zu Nutzer führt deshalb über
Auroras Gate-Label, und Auroras Wert gilt als der gemeinsame:

- **Senden**: Ziehen (`strip:assignGate`) und manuelles Setzen (`strip:setGateManual`) schicken das Gate zusätzlich per
  `#LBGTE;CALLSIGN;GATE` an Aurora (`AuroraSyncService.setGate`; `;` und Zeilenumbrüche werden entfernt). Die lokale
  Anzeige zieht sofort nach, Auroras Echo landet in `assignedGate`.
- **Empfangen**: jeder `#TRPOS`-Record trägt Feld 21 „Assigned gate" (`assignedGate`). `strips/gateSync.js` (Selbsttest
  `node backend/src/strips/gateSync.js`) entscheidet bei jedem Update: nennt Aurora ein anderes Gate als wir →
  übernehmen (`gateSource: 'aurora'`, `apronArea` wird mit abgeleitet; so kommt ein Gate auch nach einem Neustart des
  Connectors zurück); ist Auroras Gate verschwunden, obwohl wir eines gesehen hatten → jemand hat es gelöscht, unseres
  geht auch (ein nur aus der Live-Position erkanntes Gate, `gateSource: 'auto'`, bleibt); läuft gerade unser eigenes
  `#LBGTE`, zählt ein älterer Wert im selben Record nicht als Neuigkeit.
- **Verweigert Aurora** das `#LBGTE` (Fehler oder Timeout), bleibt das Gate lokal, der Fehlertext erscheint als Toast
  („Gate set locally only - Aurora: …"), und es wird später auch nicht als „gelöscht" zurückgenommen.
- Die Whazzup-Auto-Erkennung überschreibt weder ein manuelles noch ein aus Aurora übernommenes Gate.

**Nicht gegen echtes Aurora geprüft** (die Doku führt für `#LBGTE` keine Argumente auf, nur das Ergebnis
`#LBGTE;CALLSIGN;GATE`; Aurora lief bei diesem Bau nicht): (1) ob `#LBGTE;CALLSIGN;GATE` die richtige Form ist, (2) ob
Aurora das Gate-Label netzweit an andere Controller weitergibt - nur dann sehen andere Tool-Nutzer das Gate, (3) ob
Aurora das Label auch für nicht assumeten Verkehr annimmt (Delivery/Apron setzen Gates oft vor der Übernahme).
Klärt sich nur mit einem laufenden Aurora (am besten zwei Controller). Folge der Entscheidung „Aurora ist die gemeinsame
Wahrheit": verliert Aurora seine Labels (Annahme: bei dessen Neustart), räumt das Tool die zuvor synchronisierten Gates
ab. Mock: `AURORA_MOCK_GATE_ERR=1` lässt `#LBGTE` mit `@ERR` antworten (Launch-Config `test-mock-aurora-gate-err`).

## Airline-Namen (Funkrufzeichen)

Der Streifen zeigt neben dem Flugzeugtyp, **wie ein Lotse die Maschine anspricht**: das ICAO-Funkrufzeichen
(Telephony-Designator) zum 3-Buchstaben-Code des Callsigns - `TUI4AB` -> **TUI JET**, `BAW16` -> SPEEDBIRD,
`EJU...` -> ALPINE. Die Quelle ist FAA JO 7340.2 Kap. 3 Abschn. 3 (die US-Veröffentlichung der ICAO-Doc-8585-
Decode-Tabelle, gemeinfrei) als `FAA_ICAO_Telephony.json` im Projekt-Root; erzeugt mit `npm run fetch:telephony`
(`scripts/fetch-telephony.js`, bei Bedarf von Hand wiederholen - der Build fasst das Netz nie an). `stage-release-
assets.js` kopiert die Datei, `prebuildChartData.js` legt sie als `telephony` in `chart-data.json`,
`EddfChartData.airlineNames()` schickt sie als `eddf:airlines` ans Frontend.

**Lücken-Ergänzung:** Die FAA-Tabelle führt ~540 Designatoren ohne Telephony (z. B. `SXS` SunExpress, `MSC` Air
Cairo). `fetch-telephony.js` ergänzt genau diese aus Wikipedias „List of airline codes" (API, CC BY-SA) - aber nur,
wenn beide Quellen für den Code **dieselbe Airline** nennen (Wortmengen von FAA-Firmenname bzw. dessen Klammer-
Handelsname und Wikipedia-Airline sind identisch); Wikipedia allein ist nicht belastbar, bei den ~3650 Codes, die
beide Listen haben, weicht sein Funkrufzeichen in ~1 von 5 Fällen vom FAA-Wert ab (meist eingestellte Airlines mit
neu vergebenem Code). Ergebnis: 12 Ergänzungen (`AMV AMW BAY EAQ EMU FNA MGR MSC SPM SXS UIA WCW`), ein FAA-Eintrag
wird nie überschrieben, jede Ergänzung steht mit beiden Namen unter `supplement` in der JSON (Prüfung: `node
scripts/fetch-telephony.js --selftest`). `123atc.com/call-signs` spiegelt nur die FAA-Liste („Database of all
FAA-authorized airline call signs", `SXS` dort: „None assigned") und liefert nichts Zusätzliches.

Vorher kamen die Namen aus `GL_EDDF_AIRAC2606.pdf` (`GateListParser.cleanAirlineName`) - das sind die
**Handelsnamen** der Gateliste, nicht die Funkrufzeichen („TUI fly" statt „TUI JET", „easy Jet Europe" statt
„ALPINE"). Sie bleiben nur noch Rückfall für Codes ohne Telephony-Eintrag. Aus demselben Audit (Parser gegen den
Rohtext der Gateliste) wurden Fehler im Parser behoben, die auch das **Gate-Ziehen** verfälschten: ein
einzelner Großbuchstabe am Namensanfang (`AJet`) bzw. vor einem Apostroph (`T’way`) oder Umlaut (`Süden`) zählte als
Pier-Buchstabe (A/T/S), und Flugzeugtypen aus Bemerkungen (`A388`, `A321`) als Stand. Prüfung:
`node backend/src/pdf/GateListParser.js`.

Die Zuordnung im Frontend (`frontend/src/utils/operator.js`, Prüfung `node frontend/src/utils/operator.check.mjs`)
dekodiert nur Callsigns der Form **3 Buchstaben + Ziffer** (`TUI4AB`, `DLH9HG`): eine Registrierung wie `DEABC`
wird nicht über ihre ersten drei Buchstaben einer Airline zugeordnet (die Tabelle hat ~5700 Designatoren, da wären
Zufallstreffer die Regel). Danach gilt wie bisher die IVAO-Konvention `RMK/CS/NAME` in den Remarks.

## Kompaktere Streifen bei zugewiesenem Squawk

Sobald `strip.ssrLabel` gesetzt ist (ein Squawk zugewiesen wurde), erscheint oben rechts am Streifen ein
Einklapp-Button (▴/▾). Eingeklappt zeigt der Streifen nur noch eine einzeilige Zusammenfassung
(Callsign, Airline/Muster, Route, zugewiesene Höhe, Squawk, Gate falls gesetzt) - für den Feinschliff
in dicht besetzten Listen, nicht automatisch (ein Streifen ohne Squawk lässt sich nicht einklappen, da
er meist noch aktiv bearbeitet wird).

## Mobile Darstellung: kompakte Streifen ohne horizontales Scrollen

Eine frühere Version reagierte auf schmale Bildschirme mit einem umbrechenden 2-Spalten-Raster
unterhalb von Tailwinds `md`-Breakpoint (768px). Auf einem echten iPad zeigte sich das als genau das
Gegenteil von stabil: Felder schoben sich ineinander, Zeilen brachen willkürlich um, und ein langer
Wert (z. B. ein voll ausgeschriebener SID-Name wie `MARUN8M`) verzerrte die Zeilenhöhe des ganzen
Streifens. Die direkt darauffolgende Version ging ins andere Extrem: ein starres CSS-Grid mit harten
Pixel-Spalten (`120px_minmax(220px,1fr)_92px_248px_52px_160px_100px]`, feste `h-16`-Zeile) behob zwar
das Überlagern, machte den Streifen dabei aber so breit, dass `InboundOutboundBoard.jsx`s
Listen-Wrapper horizontal scrollen musste, sobald das Board im `xl`-Split (Inbound links, Outbound
rechts - ab 1280px) lief. Auf einem echten iPad im Split-Layout war genau das der Praxistest, den die
Simulation im Browser-Pane nicht abgebildet hatte: horizontales Scrollen mitten im ATC-Workflow ist
inakzeptabel.

Seit dieser Runde gilt daher: **kein starres Breiten-Raster mehr, stattdessen `flex flex-wrap` -
ein Streifen wächst bei Bedarf in die Höhe (mehr Zeilen), nie in die Breite über das verfügbare
Spaltenmaß hinaus**.

- `FlightStrip.jsx` ist jetzt drei kurze `flex flex-wrap`-Zeilen statt eines breiten Grids:
  1. **Identität** (`flex-nowrap`, eine Zeile): Callsign (prominent), Muster/WTC, Squawk.
  2. **Zuweisungen** (`flex-wrap`): Route, FL, SPD, HDG, WPT, dann richtungsabhängig
     Ground-Status/GATE/RWY/SID (Outbound) bzw. GATE/XING/RWY/APP/STAR/CLRD APP (Inbound).
  3. **Handoff/Comms** (`flex-wrap`): ASSUME/REL, Locate, Flugplan, Textmakro, COORD, NEXT ATC/XFER,
     Standby.
  Reicht die Spaltenbreite nicht für alle Elemente einer Zeile, brechen sie einfach in die nächste
  Zeile um (kein fixes „zweizeilig" - je nach zugewiesenen Werten und Bildschirmbreite können es auch
  drei oder vier werden) - der Streifen wird dadurch höher, nie breiter als seine Spalte.
  `whitespace-nowrap`/`truncate`/`overflow-hidden` bleiben auf jedem Textfeld erhalten (inkl.
  `title`-Tooltip bei Route/Wegpunkt), ein zu langer Wert wird weiterhin sauber abgeschnitten statt
  umzubrechen oder die Zeilenhöhe zu verzerren.
- Alle Eingabe-Controls wurden für dieses Layout spürbar verkleinert: `h-11`/`min-w-[88px]`-Buttons
  (FL, SPD, SQK, HDG, WPT) sind jetzt `h-7`–`h-9` mit engeren Innenabständen und kleinerer Schrift
  (`text-xs`/`text-[10px]`/`text-[11px]` statt `text-base`), Zeilen-Paddings/-Gaps durchgängig auf
  `px-1.5 py-1 gap-1` reduziert - genau die im Auftrag verlangte „massive" Platzoptimierung.
- `InboundOutboundBoard.jsx`s Listen-Wrapper hat kein `overflow-x-auto`/`w-max`/`flex-shrink-0` mehr -
  jeder Streifen füllt stattdessen die volle Breite seiner Spalte (`min-w-0 flex-1`) und reflowt intern,
  statt dass die Liste horizontal scrollt.
- Kein `absolute` innerhalb des Streifens: `WaypointInput.jsx`s Vorschlagsliste hängt (wie schon
  `SpeedPicker.jsx`, `HeadingPicker.jsx` u. a.) per `createPortal` an `document.body` statt `absolute`
  relativ zur eigenen Zelle - die Streifenzeile steckt in einem `opacity-60`-Wrapper (Drag-Handle), der
  einen eigenen CSS-Stacking-Context aufmacht und ein absolut/fix positioniertes Kind darin einsperren
  würde.
- Verifiziert im Browser-Pane bei 1366×1024 (12.9" iPad Pro Querformat, `xl`-Split aktiv - beide Spalten
  passen ohne jedes horizontale Scrollen), bei ~650px (eine Split-Spalte einzeln) und bei 375px
  (Handy-Breite, Einzelspalte): `document.body.scrollWidth === window.innerWidth` bleibt in allen drei
  Fällen exakt gültig, kein Element überlagert ein anderes, jedes Feld bleibt bedienbar. Ein bewusst
  langer Wegpunkt wie „MARUN8M" (siehe oben) truncatet weiterhin sauber statt die Zeile zu verzerren.

### iPad als Web-App: Titelleiste hinter der Statusleiste (17.10., nachgebessert 19.10.)

Gemeldet: Als Web-App auf dem Home-Bildschirm verschwindet die Titelleiste zum Teil hinter der iPad-Statusleiste
(Uhrzeit, Akku). Ursache: die App läuft mit `apple-mobile-web-app-status-bar-style: black-translucent` - die Statusleiste
liegt dann **über** der Seite. Die erste Korrektur (17.10., Mindestabstand 24 px nur bei `navigator.standalone`) hat auf
dem iPad **nicht gehalten** („verschwindet immer noch"). Welche Ursache wirklich zutrifft, lässt sich ohne das Gerät nicht
sagen; deshalb sind jetzt mehrere Möglichkeiten zugleich abgedeckt:

- **Abstand**: überall eine CSS-Variable (`styles/index.css`): `--top-inset: max(env(safe-area-inset-top, 0px),
  var(--min-top, 0px))` - der größere von iOS-Wert und einem Mindestabstand. `--min-top` setzt `settings/store.js`
  (`applyEffects`) aus `utils/safeArea.js`: in der Standardeinstellung („Automatisch") **48 px** (am iPad gemessen: iOS meldet 32 px, die durchscheinende Leiste - Liquid Glass - deckt aber etwa 40-48 px
  ab), nur in der iOS-App, im normalen Browser und in einer Desktop-App 0.
  Verwendet wird `--top-inset` vom Root-Container in `App.jsx` (`paddingTop`), vom QDM-Banner (`fixed`, hängt nicht am
  Container) und vom Einstellungs-Menü (`fixed`-Overlay).
- **Erkennung der App**: `navigator.standalone` **oder** - nur auf iOS - die Media-Query `(display-mode: standalone)`
  (neuere iPadOS-Versionen melden die App auch darüber, die Manifest-Angabe ist `standalone`; iPadOS in der
  Desktop-Ansicht nennt sich „MacIntel", ein Touchscreen entlarvt es). Sonst blieb der automatische Abstand 0, ohne dass
  es jemand merkte.
- **Root-Container bleibt `h-screen w-screen`**: eine kurz eingebaute `fixed inset-0`-Fassung (19.10.) ließ die
  Titelleiste auf dem iPad noch weiter unter die Statusleiste rutschen und wurde zurückgenommen.
- **Fertiger Pixelwert aus JS** (20.10.): `settings/store.js` setzt `--top-inset` als fertigen Pixelwert (der größere von
  gemessenem `env(safe-area-inset-top)` - `measureSafeTop()` - und dem Mindestabstand) direkt auf `<html>`, bei
  Größen-/Orientierungswechsel neu; die CSS-Regel `max(env(), var())` bleibt nur als Rückfall. Auf dem iPad hatte die
  reine CSS-Rechnung nichts bewirkt.
- **Messwerte vom Gerät** (20.10.): jedes Gerät schickt kurz nach dem Verbinden (und bei Größen-/Orientierungswechsel)
  seine Maße an den Connector (`utils/displayReport.js`, Socket `client:display`): Browser/Plattform, `navigator.standalone`,
  display-mode, gemessenes `env(safe-area-inset-top)`, `--top-inset`, Padding des Root-Containers, `visualViewport`,
  `scrollY`, innerWidth/-Height, screen und wo Root, Header, Titel und eine `position: fixed; top: 0`-Sonde wirklich liegen.
  Der Server hält den letzten Bericht je Gerät (IP + Browser) und liefert ihn unter **`GET /api/displays`** - am PC lesbar,
  ohne dass jemand etwas vom iPad ablesen muss (`curl http://localhost:4000/api/displays`).
- **Eichknopf**, weil die echte Höhe von Modell und iPadOS-Version abhängt: **Einstellungen → ANSICHT → RAND OBEN (IPAD
  ALS APP) → „Mindestabstand oben"** (Automatisch / 0 / 24 / 32 / 40 / 44 / 48 / 56 / 64 / 80 / 96 px; in der iPad-App steht der Abschnitt als erster im
  Reiter) - ist die Titelleiste noch angeschnitten,
  eine Stufe höher wählen. **Einstellungen → DIAGNOSE → „Anzeige"** zeigt, was das Gerät meldet (iPad-App oder
  Browser, `navigator.standalone`, `display-mode`, iOS-Rand oben in px, wirksamer Mindestabstand, Fenstergröße) - damit
  lässt sich die Ursache am Gerät ablesen.

**Am Gerät gemessen (20.10.)**: iPad Pro 13" quer, Safari 27.2 (iPadOS 27) - die App wird als Home-Bildschirm-App erkannt, iOS
meldet `env(safe-area-inset-top)` = 32 px, der Header liegt bei y=32, und trotzdem war die Titelleiste verdeckt: die
durchscheinende Leiste oben deckt mehr ab, als das System sagt (Einschätzung des Lotsen: 40-48 px). Der Standardwert 48 px ist
darauf eingestellt; ob er auf dem iPad passt, ist noch nicht bestätigt. Ein bereits gestartetes Home-Bildschirm-Fenster zeigt die alte Oberfläche weiter: die App einmal ganz schließen
(im App-Umschalter wegwischen) und neu öffnen; DIAGNOSE → „Oberfläche gebaut" zeigt den Stand. Neu zum Home-Bildschirm
hinzufügen ist nicht nötig (die Meta-Tags sind unverändert). Selbsttest: `node frontend/src/utils/safeArea.check.mjs`.

## Flughäfen weltweit: Profil, Einrichtung & gemeinsame Bibliothek

Frankfurt (EDDF) bringt das Tool fertig mit. Jeder andere Flughafen läuft über ein **Profil**: eine JSON-Datei
(`schema: 1`) mit Pisten und Betriebsrichtungen, Stationen, Sitzen, Go-Around, VFR-Meldepunkten, Rollweg-Buchstaben,
Standplätzen und SID-/STAR-Tabellen. Der Connector liefert das aktive Profil unter `/airport.json`; die Oberfläche lädt es,
bevor sie startet (ohne Verbindung das zuletzt gesehene aus dem Browser-Speicher). `airports/EDDF.json` ist das mitgelieferte
Profil; `backend/src/airportProfile.js` prüft und ergänzt jedes Profil (fehlende Werte werden mit Standardwerten gefüllt, nichts
Unbekanntes bleibt stehen), `frontend/src/airport/profile.js` gibt es der Oberfläche als `airport()`.

**Flughafen wählen** (⚙ MENÜ → FLUGHAFEN → ICAO-Code → SUCHEN). Das Tool sucht in dieser Reihenfolge:

1. ein **mitgelieferter** Flughafen (`airports/*.json`),
2. ein Flughafen aus der **gemeinsamen Bibliothek** auf dem Relay (siehe unten) - der Erste, der ihn einrichtet, hat die Arbeit für alle,
3. sonst **öffentliche Daten**: Position, Höhe und Pisten aus OurAirports (`ICAO_Runways.json`, erneuerbar mit
   `npm run fetch:runways`; gemeinfrei). Die Pistenrichtungen sind magnetisch; was das Tool aus den Daten ableitet
   (Betriebsrichtungen, Nachbarstationen, Zeitzone, Standardsitze), landet im Einrichtungsassistenten.

Beim ersten Start an einem Flughafen, den noch niemand bestätigt hat, zeigt ein Banner „Dieser Connector arbeitet für …“ mit
FLUGHAFEN WÄHLEN / PASST SO. Ein Flughafen aus einer **Datei** (⚙ MENÜ → FLUGHAFEN → DATEI LADEN) geht ebenfalls zuerst durch den
Assistenten, damit man ihn ansehen kann. ZURÜCK ZU EDDF stellt den mitgelieferten Flughafen wieder her.

**Einrichtungsassistent** (zehn Seiten): *Flughafen*, *Bahnen*, *Stationen* und *Sitze* sind Pflicht; *Bahn-Details*, *Durchstart*,
*VFR*, *Rollen & Pushback*, *SID & STAR* und *Stände* lassen sich überspringen - das Profil gilt dann als „unvollständig“ und jeder kann
es später über FLUGHAFEN → SETUP PRÜFEN fertigstellen. Jeder Wert zeigt, woher er kommt (**AUTO** aus öffentlichen Daten,
**CHECK** geraten oder geholt - bitte ansehen, **EDITED** von dir) und ist überschreibbar. Der Entwurf liegt im Browser
(`aurora-connector.airportDraft`), ein abgebrochenes Setup lässt sich mit WEITERMACHEN fortsetzen. Am Ende: SPEICHERN UND NUTZEN,
oder - mit „Mit allen teilen“ - TEILEN, SPEICHERN UND NUTZEN.

- **Standplätze:** aus **OpenStreetMap** holen (ein Klick; der Connector fragt die öffentlichen Overpass-Server
  `overpass-api.de`, `overpass.kumi.systems` und `overpass.private.coffee` der Reihe nach, 8 s je Server, und sendet dabei **nur die
  Position des Flughafens**; „try again in a minute“ heißt, dass alle drei gerade nicht antworten - sie sind öffentlich und manchmal
  überlastet) oder per **Datei** (CSV oder JSON) importieren, oder von Hand eintragen. Daten © OpenStreetMap-Mitwirkende, ODbL.
  Die Gate-Ziehung (Inbound) und die Stand-Erkennung aus der Live-Position arbeiten an anderen Flughäfen mit diesen Standplätzen.
  Das Gate-Feld richtet sich nach der Form der Standnamen im Profil: Frankfurt fragt zuerst den Pier-Buchstaben, andere Flughäfen
  die Nummer mit einem Buchstaben davor (oder ohne).
- **SID/STAR-Tabellen:** eintippen oder als Datei importieren (Formate: `frontend/src/airport/importTables.js`, Selbsttest daneben).
  Ohne Tabelle schlägt das Tool keine Verfahren vor („kein Vorschlag“ statt erfundener Procedures); die PDFs mit Charts, Gate- und
  Standlisten werden nur für EDDF gelesen.
- **Sprache der Oberfläche:** Englisch ist die Voreinstellung (⚙ MENU → VIEW → *Language* → DEUTSCH, die Seite lädt neu). Alle
  Bezeichnungen in dieser README (⚙ MENÜ, ANSICHT, KOPFZEILE & FARBEN, …) sind die der deutschen Oberfläche.
  Die englischen Texte stehen direkt im Code (`t('Runway')`), das Wörterbuch `frontend/src/i18n/de.js` liefert die deutschen;
  `node frontend/src/i18n/i18n.check.mjs` prüft, dass jeder Text eine deutsche Fassung hat und die `{Platzhalter}` übereinstimmen.
  Die Relay-Seiten (Startseite, Impressum, Datenschutz) und die Freigabe-Mails bleiben deutsch.

**Gemeinsame Bibliothek** (läuft im Relay, `backend/src/relay/library.js`): Wer am Ende des Assistenten *Mit allen teilen* wählt
(optional mit Name oder IVAO-VID, die zum Flughafen angezeigt werden), veröffentlicht das Profil. Ein neuer Flughafen ist **sofort**
für alle da, als „Community, ungeprüft“. Für Änderungen an einem vorhandenen gilt die Regel des Betreibers:

| Änderung | Wirkung |
|---|---|
| einzelne Werte: SID-Kennung/Zähler, Station, Meldepunkt, Höhe, Standplatz **hinzufügen/umbenennen** | sofort gültig |
| **Löschen** (Standplatz, SID, Sitz, Piste), anderer Aufbau der Pisten/Konfigurationen/Sitze, **anderer Flughafen-Ort** (> 1,5 NM), **mehr als 30 %** der Einträge auf einmal, **jede Änderung eines mitgelieferten Profils** | wartet auf die **Freigabe des Betreibers** |

Bis zur Entscheidung sieht der Einreicher seine eigene Fassung, alle anderen die bisherige. Der Betreiber bekommt **eine E-Mail**
mit dem Unterschied und einem Link auf die Prüfseite (`/library/review/<Schlüssel>`: Freigeben / Ablehnen, 30 Tage gültig); ohne
eingerichtete Mail wartet die Änderung auf dem Server; der Link steht nirgends im Log (nur eine Kurzkennung), also Mail einrichten. Die Bibliothek behält die letzten 20
Revisionen je Flughafen, zählt Veröffentlichungen je Internet-Adresse (20 je Stunde, 5 neue Flughäfen je Tag) und fasst höchstens 2000
Flughäfen. Mail einrichten (Gmail mit **App-Passwort**): `deploy/ANLEITUNG.md`, Abschnitt „Freigabe-Mails“; Test:
`docker compose exec relay node src/relay/mailer.js --send-test`.

| Einstellung (Umgebung) | Bedeutung |
|---|---|
| `AIRPORT_FILE` | wo der gewählte Flughafen liegt (Standard: `aurora-connector-airport.json` neben der Exe) |
| `AIRPORT_ICAO` | startet mit diesem mitgelieferten Flughafen statt dem gespeicherten |
| `AIRPORTS_DIR` | Ordner der mitgelieferten Profile (Standard: `airports/`) |
| `LIBRARY_URL` | Adresse der gemeinsamen Bibliothek (Standard: das Relay; leer = Bibliothek aus) |
| `OVERPASS_URL` | nur diesen Overpass-Server für die Standplätze fragen (eigene Instanz, Tests); leer = die drei öffentlichen |
| `SMTP_USER`, `SMTP_PASS`, `NOTIFY_TO`, `PUBLIC_URL` | Freigabe-Mail im Relay (`NOTIFY_TO` leer = `SMTP_USER`; der Link kommt nur aus `PUBLIC_URL`) |
| `LIBRARY_MAX_PER_HOUR` | Veröffentlichungen je Internet-Adresse und Stunde (Standard 20) |

**Was bewusst so ist:** Die Text-Makros (SCHNELLWAHL) tragen Frankfurter Frequenzen nur dort, wo der Connector für EDDF läuft;
an jedem anderen Flughafen starten sie ohne Frequenzen. Bereits gespeicherte Makros bleiben unverändert (die Einstellungen
liegen am Gerät) - wer vorher mit Frankfurt gearbeitet hat, setzt sie einmal mit STANDARD zurück. Die EDDF-Sitznamen
(„Tower Gesamt/Nord/Süd“) bleiben deutsch, weil das Gerät die gewählte Position unter diesem Namen merkt.

## Projektstruktur

```
backend/
  src/
    aurora/
      AuroraClient.js       TCP-Client für das Aurora-Protokoll (Framing, Request-Queue)
      AuroraSyncService.js  Polling-Orchestrierung, Strip-Edit-Aktionen
      protocol.js           Befehle/Record-Feldnamen laut Aurora-Doku
      WaypointIndex.js      Aggregiert Wegpunkte aus Routen/Pfaden für Auto-Complete
      metarLvp.js           LVP-Erkennung aus rohem METAR-Text (RVR/VV///CAT II-III)
      liveCheck.js          Vergleich Aurora-#TRPOS vs. Tracker (Höhe/GS) - Einheiten-Sicherung fürs Log
    ivao/
      WhazzupClient.js      Public IVAO-Whazzup-Polling (ATC-Liste + ATIS-Runway-Erkennung + ATIS-Buchstabe)
    pdf/
      EddfChartData.js      Lädt alle vier PDFs beim Start, hält das Ergebnis im Speicher
      GateListParser.js     Gateliste -> Airline/grober Gate-Bereich/Schengen (+ Zufallsziehung)
      StandListParser.js    Reale, nicht-fortlaufende Standliste aus EDDF-Gates.pdf + snapToRealStand()
      QuickviewParser.js    Frequenzen (getTable) + SID-Tabelle (rohe Textpositionen + gerenderte
                             Pixel: Spalte, Fett/Klammer-Stufe, Initial-Climb-Farbe pro Zelle)
      schengen.js            Statische ICAO-Präfix -> Schengen-Zuordnung (geopolitisches Faktum,
                             kein AIRAC-Datum)
    strips/
      handoffWatch.js       Wer hat den Streifen (mine/offered) - Wechsel-Erkennung für die Auto-Wiederkehr (Selbsttest)
      gateSync.js           Gate-Sync mit Aurora (#LBGTE senden, Auroras Gate/Löschen übernehmen) (Selbsttest)
      landedWatch.js        Gelandeter Inbound (am Boden, < 50 kt, von mir): Labels automatisch löschen, einmal pro Landung (Selbsttest)
      StripStore.js         In-Memory-Ablage der Flugstreifen + generisches patchLocal() für alle
                             lokalen Felder (VAPP-Marker liegt jetzt im echten speedLabel, Ground-
                             Status, Gate, Crossing-Point, Runway/Approach, Emergency, VFR/IFR, ...)
    server.js                Express + Socket.io Verdrahtung + globaler runwayConfig/order/
                              standbyQueue/lvp/baylist-State
    airports.js              ICAO-Code -> Ort/Land aus ICAO_Airports.json: Rückfall des Zielflughafen-Decoders (Selbsttest)
    airportProfile.js        Flughafenprofil (schema 1): prüfen/ergänzen, aktives Profil (/airport.json, airport:*-Events) (Selbsttest)
    airportAutofill.js       Vorschlag für einen neuen Flughafen aus ICAO_Runways.json (Position, Höhe, Pisten) (Selbsttest)
    stands.js                Standplätze aus OpenStreetMap (Overpass, drei Server nacheinander) + Zufallsziehung (Selbsttest)
    libraryClient.js         fragt die gemeinsame Bibliothek des Relays / veröffentlicht dorthin (Selbsttest)
    relay/                   Relay (siehe "Relay"): broker.js (Server, ein Backend-Prozess je Agent), agent.js
                              (AuroraAgent.exe am Aurora-PC), common.js (Sitzungsadresse, Befehlsfilter; Selbsttest),
                              library.js (gemeinsame Flughafen-Bibliothek: freie vs. freigabepflichtige Änderungen),
                              libraryRoutes.js (/library/…, Prüfseite), mailer.js (Freigabe-Mail über Gmail) (jeweils Selbsttest)
    profiles.js              Einstellungs-Profile der iPads auf dem PC (aurora-connector-profiles.json, Selbsttest)
    config.js / index.js
  scripts/
    mockAuroraServer.js      TCP-Simulator inkl. #TRAS/#TRRE/#TRTR/#ATC/#ATCT/#ZSTR/#MSGPM/#MSGFR/
                             #METAR/#BAY/#LBGTE (LVP per stdin "lvp" oder AURORA_MOCK_LVP=1 umschaltbar);
                             Last-/Timing-Knöpfe AURORA_MOCK_EXTRA / _APPEAR / _LATE_PLAN / _LIVE sowie _LABELS_NEED_ASSUME / _RELEASE_ERR / _HANDBACK / _GATE_ERR / _WIND / _LANDED / _DESTS (task_state.md)
    probeAurora.js           nur lesende Rohprobe gegen ein laufendes Aurora (siehe task_state.md)
FAA_ICAO_Telephony.json      Projekt-Root, neben den PDFs: ICAO-Designator -> Funkrufzeichen
                             (npm run fetch:telephony, scripts/fetch-telephony.js)
ICAO_Airports.json           Projekt-Root: ICAO-Code -> Ort/Land aller Flughäfen (OurAirports, gemeinfrei;
                             npm run fetch:airports, scripts/fetch-airports.js)
ICAO_Runways.json            Projekt-Root: Position, Höhe und Pisten aller Flughäfen (OurAirports, gemeinfrei;
                             npm run fetch:runways, scripts/fetch-runways.js) - Grundlage des Autofills
airports/                    die mitgelieferten Flughafenprofile (EDDF.json), Vorlage fürs Einrichten neuer Flughäfen
Dockerfile, .dockerignore    Image des Relays: Broker + Backend + Oberfläche + Chart-Daten (siehe "Relay")
docker-compose.yml, .env.example, deploy/Caddyfile
                             Compose des Relays (Volume für die Profile, Download-Ordner) + Caddy (HTTPS)
scripts/build-agent.js       npm run build:agent -- https://<relay>: release/AuroraAgent.exe (optional signiert)
scripts/pack-relay.js        npm run pack:relay: Server-Paket release/relay-deploy/ (Image als Datei, Compose, Anleitung)
deploy/ANLEITUNG.md, deploy/legal/
                             Server einrichten Schritt für Schritt; Vorlagen für Impressum und Datenschutz
frontend/
  src/
    airport/                  profile.js (airport(): das aktive Flughafenprofil), loader.js (lädt /airport.json vor dem Start),
                              draft.js (Entwurf des Assistenten), importTables.js (SID/STAR/Standplätze aus Dateien) (+ *.check.mjs)
    i18n/                     index.js (t('English text'), Sprache einmal beim Laden), de.js (deutsches Wörterbuch),
                              i18n.check.mjs (jeder Text hat eine deutsche Fassung, Platzhalter stimmen)
    audio/alertSounds.js      Web-Audio-Oszillator-Töne (ding/doppel-chime/ping/beep/aggressiv)
    settings/
      schema.js               Einstellungen: Standardwerte + Validierung + Optionslisten (EIN Schema), Profil-Export/Import
      store.js                Persistenz (localStorage) + useSetting(selector) ohne Context (+ settings.check.mjs)
      profileSync.js          Profil auf dem PC: verknüpfter Name + automatische Sicherung nach jeder Änderung (+ profileSync.check.mjs)
    hooks/
      useRepeatWhile.js       Wiederholton, solange etwas unquittiert ist
      useAuroraSocket.js      Socket.io-Verbindung + State (runwayConfig, atisSuggestion, order,
                               lvpStatus, baylist, standbyQueue) + Fehler-Events
      useAudioAlerts.js       Sound-An/Aus-State + Web-Audio-Unlock (Session-lokal, nicht persistiert)
    utils/
      time.js                 minutesUntilEto() (30-Min-Filter), nowUtcHHMM() (IFR-CANC-Marke)
      geo.js                  Haversine-Distanz + Peilung (wahr/magnetisch) fürs QDM-Werkzeug
      boardOrder.js           Reihenfolge der Inbound/Outbound-Spalten (Notfall / von mir assumed / Rest)
      boardFilter.js          Was das aktive Board zeigt (Inbound-Fenster, archiviert, boardOverride) + REAKTIVIEREN
      boardColumns.js         Welche Spalten ein Sitz sieht (Top-Down: Delivery/Apron/Tower/Approach + Departure-Scheibe)
      seatView.js             "Automatisch" je Sitz: Gate bei Outbound + Standardsortierung (Top-Down)
      pendingAlerts.js        Was noch quittiert werden muss (Wiederholton Notfall/Querung/Baylist)
      diag.js                 Alter der Server-Zeitstempel für den Diagnose-Reiter
      operator.js             Callsign -> Funkrufzeichen ("TUI4AB" -> "TUI JET"), nur 3 Buchstaben + Ziffer
      metar.js                Wind/QNH/Zeitgruppe aus dem rohen METAR für die Titelleiste
      squawk.js               Squawk-Abweichung (zugewiesen vs. aktuell), gemeinsam für Button und PUSH-Warnung
      runwayStage.js          LINEUP -> TO -> zurück auf einem Knopf (Ground-Status-Leiste) + wer ihn bedient/nur sieht
      live.js                 Live-Höhe/-Speed: Aurora #TRPOS zuerst, Tracker-API als Rückfall
      safeArea.js             Mindestabstand oben für die iPad-Web-App (--top-inset, unter der Statusleiste)
      altitudeAlert.js        1000 ft vor der freigegebenen Höhe: wann das Altitude-Feld blinkt (Selbsttest)
      airborne.js             Wann ein Abflug "in der Luft" ist (Feldhöhe 361 ft + 100 ft) - dann entfällt die Ground-Status-Leiste; isOnGround: Inbound am Boden (RWY/APP weg)
      windComponents.js       Gegen-/Rücken-/Seitenwind je Bahn aus dem METAR-Wind, Rückenwind-Limit Bahn 18
      displayReport.js        Maße des Geräts (Safe-Area, wo der Header liegt) für den Connector: GET /api/displays
      (jeweils mit *.check.mjs-Selbsttest daneben, nicht Teil des Bundles)
    components/
      settings/               SettingsMenu.jsx (⚙ MENÜ, 7 Reiter), tabs.jsx, controls.jsx, PcProfileSection.jsx (Profil auf dem PC)
      airport/                AirportTab.jsx (Reiter FLUGHAFEN), SetupWizard.jsx + steps.jsx + ui.jsx (Einrichtungsassistent),
                              AirportBanner.jsx („Dieser Connector arbeitet für …“ beim ersten Start)
      EmergencyBanner.jsx     roter Banner "QUITTIEREN" (nur mit Wiederholton für Notfälle)
      WindComponents.jsx      Kopfzeile: Wind je Bahn (HW/TW/XW) + Warnung Rückenwind Bahn 18
      FlightStrip.jsx, AppHeader.jsx (App.jsx-Kopfzeile, inkl. StatusBadge),
      InboundOutboundBoard.jsx (dnd-kit), StandbyQueuePanel.jsx,
      GlobalFallbackList.jsx, QdmBanner.jsx, ATCPositionSelector.jsx (2-Tier-Tabs),
      RunwayConfigToggle.jsx
      fields/                FlightLevelPicker (Live-Altitude + LND/APP/T&G/LAPP), SpeedPicker
                              (Presets + Ziffernblock + +/--Suffix + VAPP-Textsuffix + ✕), HeadingPicker
                              (Ziffernblock -> Hxxx), WaypointInput, SquawkButton (Live+Assigned+
                              Mismatch-Färbung), FlatDropdown/LabeledSelect (gemeinsame Listen-Popover,
                              jetzt mit disabledOptions), GroundStatusRow, PushbackPicker, SidStarPicker
                              (inkl. VFR-Meldepunkte), ClearedForApproachButton, CrossingPointControl,
                              GateField, HandoffControls, TransferControl (2-Schritt), LocateButton,
                              FlightPlanOverlay, TextMacroMenu (privat/Primärfrequenz), WtcBadge,
                              ClearanceGuardModal (Squawk-Warnung/Bestätigung vor PUSH/TAXI/LINEUP/TO/CLRD APP),
                              EmergencyButton/EmergencyModal, VfrIfrToggle, PointOutButton,
                              StandbyButton, BaylistCoordControl, QdmButton, AirportCodeTooltip
                              (Zielflughafen-Decoder, nur Outbound), StripAssignmentRow/
                              StripHandoffRow (FlightStrip.jsx's Row 2/Row 3, ausgelagert)
    constants/
      atcPositions.js        Die 12 EDDF-Rollen (4 Gruppen) + Rollen-Gruppen-Zuordnung fürs Gating
      eddfProcedures.js      SID/STAR/Runway/Approach/Crossing-Point-Referenzdaten + String-Generatoren
                              + VFR_REPORTING_POINTS + isRunway25RRestricted (siehe Datei-Kommentar
                              zur Quelle/Aktualität)
      textMacros.js          Editierbare CPDLC-Standardphrasen
      airportNames.js         Kuratierte ICAO -> Stadt/Name-Tabelle für den Outbound-Zielflughafen-
                              Decoder (knownAirportName()); lookupAirportName() fragt den Connector nach
                              allen anderen Codes, Rückfall "Unknown Airport" (+ airportNames.check.mjs)
    lib/utils.js              cn() - clsx + tailwind-merge, Standard-shadcn/ui-Klassen-Merge
    styles/index.css          Tailwind-Entry, radar-Farbpalette (@theme = hell nach Radix Colors, :root.dark = dunkel),
                              radius-Namespace aus (+ palette.check.mjs: Kontraste)
```

## Standalone .exe Release

Für Lotsen, die dieses Tool nutzen wollen, ohne selbst Node.js zu installieren oder ein Terminal zu
bedienen: `npm run build:exe` (Hauptordner) baut eine einzelne, eigenständige `release/AuroraConnector.exe`
- Doppelklick, fertig, kein zweiter Prozess, kein `node_modules`-Ordner daneben.

**Architektur - ein Port statt zwei:** im Dev-Betrieb laufen Vite (5173) und das Backend (4000) getrennt;
für die `.exe` kompiliert `npm run build --prefix frontend` das Frontend nach `frontend/dist`, und
`server.js` liefert diesen Build im Produktionsbetrieb selbst über `express.static` aus (siehe
`server.js`s `servesOwnFrontend`-Guard) - das iPad braucht nur noch einen einzigen Port für App **und**
Socket.io/API. `useAuroraSocket.js`s Backend-URL nutzt dafür bewusst `window.location.origin` statt eines
einkompilierten Ports (`import.meta.env.PROD`-Zweig) - sonst hätte ein per `SERVER_PORT` geänderter Port
die Verbindung stillschweigend gebrochen.

**Lokale IP im Terminal:** `index.js` liest beim Start über `os.networkInterfaces()` jede nicht-interne
IPv4-Adresse aus (ein PC hat oft mehrere - WLAN, LAN, VPN - siehe `printReadyBanner`) und zeigt sie groß
im (für den Endnutzer einzigen sichtbaren) Konsolenfenster. Bewusst nur ASCII im Bannertext (kein „läuft"/
„öffne") - Windows-Konsolen laufen oft in einer Nicht-UTF-8-Codepage, in der Umlaute als Mojibake
erscheinen (in diesem Projekt selbst schon beobachtet: `netstat`-Ausgaben mit „ABH�REN" statt „ABHÖREN").

**Profildatei neben der Exe:** `aurora-connector-profiles.json` (die Einstellungs-Profile der iPads, Reiter Bedienung & Team)
entsteht beim ersten Speichern neben der `AuroraConnector.exe`. Beim Tauschen der Exe bleibt sie liegen; zieht man die Exe in
einen anderen Ordner um, muss die Datei mit.

**pkg statt Node SEA, mit einer Korrektur:** das ursprünglich vorgeschlagene `pkg`-Paket ist seit 2024
archiviert/unmaintained; `@yao-pkg/pkg` ist die aktiv gepflegte Fortführung mit identischer CLI/Config -
`"pkg": { "assets": [...] }` in `backend/package.json` funktioniert exakt wie angefragt.

**Der harte Teil - warum `pdf-parse` nicht einfach mitkompiliert:** `pdf-parse` (für Gateliste/Standliste/
Frequenzen) hängt an `pdfjs-dist`, das ausschließlich als ESM (`.mjs`, kein CJS-Build) ausgeliefert wird.
pkgs Ausführungsumgebung in der fertigen `.exe` kann **kein ESM laden** - weder `require()` (`ERR_REQUIRE_
ESM`) noch `import()` (direkt gegen eine frisch gepackte Test-`.exe` verifiziert: selbst eine echte,
nicht eingebettete `.mjs`-Datei außerhalb des Snapshots scheitert mit „a dynamic import callback was not
specified" - pkgs eigener Require-Shim registriert diesen V8-Callback schlicht nie, unabhängig vom
Node-Target). Node-Version hochsetzen (18 -> 20 -> 22) ändert daran nichts, da der Fehler aus pkgs eigenem
`Module.require`-Wrapper kommt, nicht aus Node selbst. Eine externe `node_modules`-Kopie neben der `.exe`
(via computed `require()`-Pfad, um pkgs statische Analyse zu umgehen) löst zwar das Bundling-Problem, aber
nicht das ESM-Problem - `pdfjs-dist` bleibt unladbar, egal wo die Datei liegt.

**Die Lösung - vorberechnen statt live parsen:** die vier EDDF-PDFs sind statische AIRAC-Referenzdaten,
kein Live-Zustand. `backend/scripts/prebuildChartData.js` läuft **einmalig beim Bauen der Release**, in
normalem, ungepacktem Node (wo `pdf-parse` problemlos funktioniert) und schreibt das Ergebnis als
`backend/assets/chart-data.json` - reines JSON, für pkg trivial. `EddfChartData.load()` bevorzugt diese
Datei, wenn vorhanden; `GateListParser.js`/`QuickviewParser.js`/`StandListParser.js` requiren `pdf-parse`
jetzt **lazy, innerhalb der jeweiligen Parse-Funktion** statt am Datei-Anfang - sonst hätte allein das
Requiren dieser Module (für ihre PDF-unabhängigen Hilfsfunktionen wie `assignRandomGate`/`nearestStand`,
die eine `.exe` bei jeder Gate-Zuweisung im Normalbetrieb aufruft) `pdf-parse` mitgezogen und wäre exakt
am selben ESM-Problem gescheitert. Ergebnis: die gepackte `.exe` lädt/braucht `pdf-parse`/`pdfjs-dist` zu
keinem Zeitpunkt - der verbleibende „Failed to make bytecode... pdf.mjs"-Hinweis beim Bauen ist rein
kosmetisch (pkg bündelt die Datei spekulativ mangels Erreichbarkeitsanalyse durch die jetzt überall
lazy requires, sie wird im gepackten Betrieb aber nie tatsächlich ausgeführt).

**Konsequenz:** eine neue AIRAC-Zyklus-PDF im Projekt-Root braucht für die `.exe` einen Neu-Build
(`npm run build:exe`) - der Dev-Betrieb (`npm run dev`) parst die PDFs weiterhin live bei jedem Start,
unverändert.

**`backend/assets/`/`backend/public/` als stille Fallen für den Dev-Betrieb:** beide Ordner sind reine
Build-Artefakte (gitignored, bei jedem `build:exe` neu geschrieben), aber `config.js`/`server.js` werten
ihre bloße Existenz als „das ist ein gepackter Build" - blieben sie nach einem `build:exe` liegen, würde
ein späteres `npm run dev` still die eingefrorenen Build-Daten statt der Live-PDFs/des Vite-Dev-Servers
verwenden. `backend/scripts/cleanReleaseArtifacts.js` räumt daher automatisch vor jedem `npm run dev`
auf (`predev`-Skript, npms Lifecycle-Konvention).

**Der komplette Release-Build** (`npm run build:exe`, Hauptordner):
1. `npm run build --prefix frontend` - Vite-Produktionsbuild nach `frontend/dist`.
2. `node scripts/stage-release-assets.js` - kopiert `frontend/dist` nach `backend/public/` und die vier
   EDDF-PDFs (plus `FAA_ICAO_Telephony.json` und `ICAO_Airports.json`) nach `backend/assets/` (pkg kann nur Assets
   innerhalb des eigenen Build-Root einbetten - `backend/`, nicht den Projekt-Root eine Ebene höher).
3. `npm run prebuild:chart-data --prefix backend` - parst die vier PDFs einmalig, schreibt
   `backend/assets/chart-data.json`.
4. `npm run package --prefix backend` - `pkg . --targets node22-win-x64 --output ../release/
   AuroraConnector.exe` (Node 22 seit der zweiten Live-Test-Runde unten - node20 wurde zwischenzeitlich
   EOL, node24/26 unterstützt `@yao-pkg/pkg` noch nicht; `pdf-parse`s eigenes `engines`-Feld verlangt
   ohnehin nur `>=20.16.0` - zum Bauzeitpunkt relevant, auch wenn `pdf-parse` zur Laufzeit der `.exe`
   selbst nie geladen wird).

## Relay: als Webseite für mehrere Lotsen

Zur Weitergabe an andere Lotsen: Jeder startet nur die kleine **AuroraAgent.exe** auf dem PC, auf dem sein Aurora läuft, und
öffnet am iPad eine Webseite - kein Router, keine IP, keine Firewall-Frage, das iPad muss nicht im selben Netz sein.

```
iPad (Safari) --HTTPS--> Relay-Server <--WebSocket, ausgehend vom PC-- AuroraAgent.exe --TCP 1130--> Aurora
```

- **Agent** (`backend/src/relay/agent.js`, gebaut als `release/AuroraAgent.exe`): reicht nur Bytes durch, zwischen Auroras
  3rd-Party-Schnittstelle (`127.0.0.1:1130`) und einer WebSocket-Verbindung zum Relay. Richtung Aurora lässt er nur die Befehle
  durch, die das Tool sendet (`relay/common.js`, Liste aus `aurora/protocol.js`); alles andere beantwortet er mit `@ERR`. Sein
  Schlüssel liegt in `%APPDATA%AuroraAgentaurora-agent.json` (nicht neben der Exe: eine neue Agent-Version, egal wo
  gespeichert, behält dieselbe Adresse), daraus ergibt sich die feste iPad-Adresse `https://<relay>/s/<sitzung>/`
  (Hash des Schlüssels, 128 Bit - der Link verrät den Schlüssel nicht). Beim ersten Start öffnet er im Browser des PCs die Seite
  mit dem QR-Code für das iPad, danach jederzeit mit ENTER. Mit Relay und Aurora verbindet er sich von selbst neu.
- **Broker** (`backend/src/relay/broker.js`, `npm run relay`): pro verbundenem Agent **ein eigener Prozess** des normalen Backends
  (`src/index.js`, unverändert, nur auf 127.0.0.1 - `SERVER_HOST`). Dessen Aurora-Verbindung reicht er zum Agent durch, dessen
  Oberfläche unter `/s/<sitzung>/`. Der Aurora-Port der Sitzung lauscht nur, solange der Agent „Aurora verbunden" meldet - sonst
  zeigt die Oberfläche „Aurora nicht verbunden" wie bei der Exe. Schließt der Prozess seine Aurora-Verbindung, fängt auch der
  Agent eine neue an (keine späte Antwort landet in der neuen). Ohne Agent bleibt die Sitzung `IDLE_MINUTES` (10) bestehen, dann
  endet ihr Prozess; ein Absturz wird bis zu fünfmal neu gestartet. Einstellungs-Profile je Sitzung in
  `DATA_DIR/sessions/<sitzung>.json`. Höchstens `MAX_PER_IP` (5) Agents je Internet-Adresse - sonst könnte jeder mit
  ausgedachten Schlüsseln alle Plätze belegen. Weitere Seiten: `/` (Startseite mit Download der Agent-Exe aus `AGENT_FILE`, dem Hinweis zur Windows-Warnung bei unsignierten Dateien und - eingeklappt für Fortgeschrittene - deren SHA-256-Prüfsumme),
  `/impressum` und `/datenschutz` (aus `LEGAL_DIR`, unten auf jeder Seite verlinkt),
  `/pair/<sitzung>` (QR-Code), `/healthz`.
- **Kein Login**: Aurora prüft die IVAO-Anmeldung, die Webseite nicht. Wer die Sitzungsadresse hat, steuert das Aurora dahinter
  - der Link ist der Zugang (darum zeigt der Agent „nicht weitergeben"), erraten lässt er sich nicht. Neue Adresse:
  diese Datei löschen (der Agent zeigt ihren Pfad).
- **Oberfläche**: gebaut mit relativen Pfaden (`vite.config.js` `base: './'`, Manifest `start_url`/`scope` `./`), der Socket im
  Verzeichnis der Seite (`useAuroraSocket.js`) - dieselbe Oberfläche läuft unter `/` in der Exe und unter `/s/<sitzung>/` im
  Relay; zum Home-Bildschirm hinzugefügt öffnet sie die eigene Sitzung.

**Betrieb** - Schritt für Schritt in `deploy/ANLEITUNG.md` (liegt auch im Server-Paket):
1. `npm run pack:relay` (Docker Desktop) baut das Image und legt das **Server-Paket** nach `release/relay-deploy/`: Image als
   Datei (`aurora-relay.tar.gz`, ca. 106 MB, x86_64), `docker-compose.yml` ohne Bauschritt, `deploy/Caddyfile`, `.env.example`,
   Vorlagen `legal/*.html.example`, `download/`. Der Server braucht nur Docker - keinen Quelltext, keine PDFs, kein Node.
2. Agent: `npm run build:agent -- https://<DOMAIN>` - die Adresse steckt dann in der Exe; signiert, wenn `SIGN_PFX`
   (Zertifikatsdatei) und `SIGN_PASSWORD` gesetzt sind und `signtool` (Windows SDK) im PATH liegt. Nach `download/` auf dem
   Server, dann bietet die Startseite sie an (ohne Neustart).
3. Auf dem Server: `docker load -i aurora-relay.tar.gz`, `.env` (`DOMAIN`), `legal/impressum.html` und
   `legal/datenschutz.html` ausfüllen, `docker compose up -d`. Caddy holt das Zertifikat selbst.
4. Update (neue Version, AIRAC): Paket neu packen, nur die Image-Datei kopieren, `docker load` + `docker compose up -d`.
   Laufende Sitzungen starten dabei neu (Betriebsrichtung, Reihenfolge, Standby-Queue weg, Profile bleiben); Agents und
   iPads verbinden sich selbst wieder. Die Agents selbst bleiben, wie sie sind.
5. Logs rotieren (3 x 10 MB je Dienst, `docker-compose.yml`). Die AIRAC-Dateinamen stehen nur noch in `backend/src/config.js`.

**Für die Lotsen**: `https://<DOMAIN>` → AuroraAgent.exe laden und starten (in Aurora `3rd Party Software Access` = YES) →
QR-Code mit dem iPad scannen → in Safari Teilen → Zum Home-Bildschirm. Das Fenster des Agents offen lassen, solange gelotst wird.

**Zu beachten**
- Speicher, gemessen im Container: je Sitzungsprozess 75-82 MB (RSS), Broker 55 MB; Docker zählt für Broker + 5 Sitzungen
  zusammen 165 MB, weil sich die Prozesse Speicher teilen. 2 GB reichen für den Pilot, 4 GB für `MAX_SESSIONS` 40.
- Jede Sitzung fragt den IVAO-Tracker selbst ab (alle 30 s). Für den Pilot unkritisch; bei vielen Sitzungen gehört die Abfrage
  einmal zentral in den Broker.
- Latenz: jeder Aurora-Befehl läuft PC → Server → PC; Server in Deutschland, im Pilot messen.
- Statistik (`relay/stats.js`): Der Broker schreibt je beendeter Sitzung eine Zeile `{start, end, airports}` nach
  `relay-data/stats/sessions.jsonl` (Millisekunden; **keine** IP, Sitzungs-ID oder Rufzeichen) und fragt den Flughafen jeder
  Sitzung einmal je Minute beim Worker ab (`/api/health`, Feld `airport`). Eine Sitzung läuft vom Verbinden des Agents bis zu
  seinem letzten Trennen und zählt zu dem Tag, an dem sie begann (Berlin). Mit `SMTP_*`/`NOTIFY_TO` (wie die Freigabe-Mail)
  kommt **jeden Abend ab 22:00** der Tagesbericht (Sitzungen, Flughäfen, längste und durchschnittliche Dauer; laufende
  Sitzungen zählen bis jetzt mit) und **am 1.** der Monatsbericht für den Vormonat. Was verschickt ist, steht in
  `stats/sent.json`; eine fehlgeschlagene Mail wird nach 15 Minuten wiederholt. Einträge über 100 Tage werden beim Start
  gelöscht. Test: `node src/relay/stats.js`.
- Datenschutz: Der Server sieht die Aurora-Daten aller Sitzungen (nur im Speicher; Logs kürzen die Sitzung auf 6 Zeichen).
  Für eine öffentliche Seite Impressum und Datenschutzerklärung.
- Braucht das Tool einen neuen Aurora-Befehl, muss der Agent neu gebaut und verteilt werden (Befehlsliste). Ändert sich die
  Verbindung Agent ↔ Broker inkompatibel, `PROTOCOL_VERSION` in `relay/common.js` erhöhen - ein alter Agent bekommt dann
  „bitte neu herunterladen".
- Die Exe für den LAN-Betrieb bleibt unverändert nutzbar - auch als Rückfallebene, wenn der Relay ausfällt.

**Teststand (21.10.)**: mit Docker Desktop: Image gebaut (466 MB, als Datei 106 MB); `chart-data.json` aus dem
Linux-Build inhaltlich identisch mit dem aus Windows; Container als Benutzer `node`, Healthcheck `healthy`; Mock-Aurora auf dem PC
→ Agent → Container → Sitzungsprozess → Browser: Oberfläche, Strips, ASSUME bis zum Mock und zurück; Container-Neustart (Agent nach
1 s wieder da, iPad-Seite verbindet sich selbst); 6. Agent von derselben Adresse abgewiesen; voller Aufbau mit Caddy auf
`https://localhost`: Weiterleitung http → https, Startseite, Impressum/Datenschutz, Download der Exe (byte-gleich), gebaute
Agent-Exe über `wss://` durch Caddy, Socket.io des iPads per WebSocket durch Caddy (7 Strips, Aurora verbunden), QR-Seite mit
`https`-Link; Server-Paket mit gelöschtem lokalem Image per `docker load` gestartet. **Nicht getestet**: echte Domain mit
Let's-Encrypt-Zertifikat, ein echtes Aurora, das iPad selbst (das Browser-Pane der Entwicklung lehnt Caddys Test-Zertifikat ab
und blockiert Service Worker), die Signatur (kein Zertifikat), viele Sitzungen gleichzeitig.

## Erste Live-Test-Runde: 18 Korrekturen

Nach dem ersten echten Einsatz gegen reale Aurora/IVAO-Sessions kamen 18 konkrete Punkte zurück, in vier
Blöcken. Node-Version: `>=22` überall (`package.json`s `engines`), aus demselben EOL/pkg-Grund wie oben -
Node 26 existiert zwar, ist aber noch nicht LTS und von `@yao-pkg/pkg` noch nicht als Target unterstützt.

**1. UI & Strip-Design**

- **Einklappbare Streifen, minimal**: der zusammengeklappte Zustand zeigt jetzt wirklich nur noch
  Callsign, Höhe, Speed, Wegpunkt (`FlightStrip.jsx`) - vorher auch Airline/Route/Squawk/Gate.
- **„✕"-Button zum kompletten Entfernen**: patcht dieselbe `archived`-Markierung, die ein abgegebener
  Outbound schon automatisch bekommt (siehe „Clean-Screen-Prinzip" in „Global Fallback List" weiter
  oben), jetzt aber manuell und für beide Richtungen. Über die Globale Liste jederzeit reaktivierbar.
- **Route raus aus dem Streifen**: nur noch über den Flugplan-Button (`FlightPlanOverlay.jsx`) sichtbar,
  der sie schon vorher zeigte.
- **Inbound/Outbound-Asymmetrie**: Inbounds zeigen nur die Herkunft (Ziel ist immer EDDF, redundant),
  Outbounds nur das Ziel (Ursprung immer EDDF) - nie beide, nie die Route.
- **Kein Gate bei Outbounds**: `GateField` dort komplett entfernt; die Live-Positions-Auto-Erkennung
  (`server.js`) läuft weiter im Hintergrund, `strip.gate` wird nur nicht mehr angezeigt.
- **BAA groß, BAA1-BAA7**: `PushbackPicker.jsx` komplett neu - großes 2-Spalten-Raster statt Listenzeilen,
  nur noch `BAA1`...`BAA7` (keine Facing-Richtungen mehr, keine „Break away area"-Bezeichnung irgendwo).
- **VFR-Sprache**: neuer `VfrLanguageToggle.jsx`, rein lokal (kein Aurora-Feld), erscheint neben den
  Handoff-Controls bei jedem VFR-operierenden Streifen.
- **Gate-Eingabe ohne native Tastatur**: `GateField.jsx`s Freitext-`<input>` ersetzt durch ein
  zweistufiges Overlay - erst Pier-Buchstabe (A/B/C/D/E/F/G/H/J/V), dann ein Ziffernblock (bis 3 Stellen,
  gleiches Muster wie `PobNumpad`/`FlightLevelPicker`s Freieingabe).
- **Drag & Drop auf `@hello-pangea/dnd`**: `@dnd-kit/react` komplett ersetzt (`InboundOutboundBoard.jsx`
  neu geschrieben) - auf echtem iPad unzuverlässig laut Live-Test. Gepinnte Streifen (Notfall, „bei mir
  assumed") rendern als normale, nicht-draggbare Zeilen oberhalb eines einzelnen `Droppable`, das nur den
  Rest enthält - robuster als einzelne Draggables per `isDragDisabled` innerhalb einer gemeinsamen Liste.

**2. ATC-Logik & Interaktion**

- **Gesperrt bis assumed**: Row 2 (Freigaben) und der Comms-Teil von Row 3 sind `pointer-events-none
  opacity-40`, solange `strip.assumedStation !== ownCallsign` - ASSUME selbst bleibt immer erreichbar.
  `ownCallsign` kommt von `#CONN` (siehe Block 4) und fällt bei unbekanntem Callsign bewusst offen (nie
  gesperrt) statt geschlossen. **Ausnahme (16.10.): das Gate-Feld** (Ziehen/manuell) bleibt auch bei nicht
  übernommenen Streifen bedienbar - es ist nur eine lokale Notiz des Tools, nichts davon geht an Aurora (die Sperre
  sitzt jetzt je direktem Kind der Zeile, `StripAssignmentRow.jsx` `LOCKED`, damit ein Kind per `data-unlocked`
  ausscheren kann).
- **HandoffControls zeigt „BEI {station}"**: statt der alten „REL {station}"-Optik (die immer aktiv
  aussah, egal wer assumed hatte) - ausgegraut, tippen übernimmt trotzdem (Aurora bleibt die Autorität
  darüber, ob das erlaubt ist).
- **Chronologische Sortierung**: „bei mir assumed" sortiert nach `assumedAt`, ältestes zuerst, vor dem
  Rest. (Spätere Runde, überholt die ursprüngliche Pin-Variante: die Gruppe wird jetzt über
  `assumedStation === ownCallsign` gebildet und `assumedAt` vom Server gestempelt - also auch für
  Assumes direkt in Aurora und nach einem Neustart; ein neu assumeter Flieger landet unter den bereits
  assumten, und die Gruppe hat dieselben Sortier-Buttons wie der Rest. Logik: `frontend/src/utils/boardOrder.js`.)
- **Clear Label**: neuer „CLR LBL"-Button + `strip:clearLabel`-Handler, leert Höhe/Speed/Wegpunkt lokal
  UND in Aurora (leere Strings an `#LBALT`/`#LBSPD`/`#LBWP` - siehe Block 4 zur Altitude-Vorsicht dort).

**3. Daten-Parsing & IVAO API**

- **Callsign-Dekodierung über Remarks**: wenn der 3-Buchstaben-Airline-Code nicht bekannt ist, durchsucht
  `FlightStrip.jsx` jetzt `strip.remarks` nach `CS/NAME` (IVAOs eigene Konvention für Privat-/GA-Flüge
  ohne ICAO-Airline-Code).
- **SID-Endziffern/-Buchstaben strikt ignoriert**: `resolveKnownWaypointStem` in `eddfProcedures.js`
  strippt jetzt per festem Muster (`\d+[A-Z]$`) VOR dem Abgleich mit bekannten Wegpunkten, nicht nur per
  Präfix-Suche danach - „ANEKI2L" wird zuverlässig zu „ANEKI", auch für Wegpunkte, die (noch) nicht in
  der Chart-/Fallback-Tabelle stehen.
- **Next-ATC-Frequenz: richtige Quelle**: `AuroraSyncService.fetchNeighborAtc()` nahm bei einer Station,
  die in BEIDEN Listen auftaucht, bisher `#ATCT`s (Transfer-Liste) Frequenz - nichts in der Doku sagt,
  dass die live aktualisiert wird, anders als `#ATC` („wer ist gerade online, mit was"). Jetzt gewinnt
  `#ATC` immer; `#ATCT` liefert nur noch die `inTransferList`-Mitgliedschaft.
- **Gate-Präzision**: `StandListParser.snapToRealStand()` gab bei einem reinen Pier-Buchstaben-Draw
  (z. B. „H" für Iberia, wenn die Gateliste-PDF für diese Airline nie eine konkrete Standnummer nennt)
  bisher den bloßen Buchstaben unverändert zurück - jetzt wird zufällig ein echter, nummerierter Stand
  unter diesem Pier aus `EDDF-Gates.pdf` gezogen.

**4. System, Setup & Socket-Stabilität**

- **Auto-Setup ATC-Position**: `#CONN` (siehe unten) plus neues `guessAtcPositionFromCallsign()` in
  `atcPositions.js` - bewusst konservativ (nur `_DEL`/`_GND`/`_APR`/`_TWR`/`_APP`/`_A_APP`/`_D_APP` (Fallback `_ARR`/`_DEP`), mit
  `_N_`/`_S_`-Erkennung nur für Tower/Approach, nicht für Apron, dessen Split hier Ost/West statt
  Nord/Süd ist) - läuft bei jeder Änderung von `ownCallsign`, überschreibt die gespeicherte Auswahl.
- **`#CONN` erstmals genutzt**: die Doku nennt für `#CONN`s Erfolgsantwort uneindeutig `#CTRL;CALLSIGN`
  statt (wie jeder andere Befehl) `#CONN` selbst zu echoen - `AuroraSyncService.getOwnCallsign()`
  akzeptiert beide Codes (`acceptCodes`, gleiches Muster wie `#ZSTR`/`#ZTR`), statt auf einen zu wetten.
  Löst die zuvor an mehreren Stellen dokumentierte „#CONN-Ambiguität", die eigene Stations-Identität nie
  zu verwenden.
- **Online-Nachbarn vorauswählen, ohne Auto-Add**: der XFER-Filter (`hiddenStations`, eine Exclude-Liste)
  wurde zu `visibleStations` (eine Include-Liste) - eine Exclude-Liste kann „neu eingeloggt, erstmal
  nicht sichtbar" strukturell nicht abbilden, da eine Station, die beim Erstellen der Exclude-Menge noch
  nicht existierte, nie darin landet und deshalb sofort als „nicht ausgeblendet" gilt. `App.jsx` trackt
  `visibleStations` automatisch (fügt hinzu UND entfernt) passend zu `neighborAtc`, bis der Lotse das
  XFER-FILTER-Menü einmal manuell anfasst - danach eingefroren. Bewusst nicht nur ein einmaliger
  Snapshot beim ersten `neighborAtc`: live im eigenen Test beobachtet, dass Auroras `#ATC`/`#ATCT`-Poll
  und der IVAO-Whazzup-Tick unabhängig voneinander ticken, wodurch der allererste Snapshot durchaus
  unvollständig sein konnte.
- **Transfer-Timeout erhöht**: `AuroraClient`s `requestTimeoutMs` von 5000 auf 8000ms - echte
  IVAO/Aurora-Latenz ist höher/variabler als die lokale Mock-Server-Zielgröße, gegen die der alte Wert
  kalibriert war. Queue-Tiefe, CRLF-Terminierung und Argument-Validierung erneut geprüft, alle bereits
  korrekt.
- **`#LBALT`-Fehler behoben**: die eigentliche Ursache - `FlightLevelPicker.jsx`s Runway-Petal sendete
  für „T&G"/„LAPP" die LITERALEN Textstrings statt eines der laut offizieller Doku einzig gültigen Werte
  (`Integer: >=0 Höhe, -1 APP, -2 LND, -3 GA`). T&G mappt jetzt auf GA (-3, ein Touch-and-Go IST ein
  Go-Around nach Aufsetzen); LAPP hat keine ehrliche Entsprechung unter APP/LND/GA und wurde ersatzlos
  entfernt statt falsch zugeordnet.

Nebenbefund beim Nachlesen der offiziellen Doku: es gibt ein bisher ungenutztes `#LBGTE`
(Gate-Zuweisung) - dieses Tool hat Gate-Werte bisher ausschließlich lokal gehalten, nie an Aurora
gesendet. Nicht Teil dieser Runde (der Live-Test-Punkt war die Zuweisungs-Präzision, nicht die
Aurora-Synchronisation) - nachgeholt am 17.10., siehe „Gate-Sync über Aurora".

## Zweite Live-Test-Runde: UI-Feinschliff & Socket-Backlog

Weitere Punkte aus demselben Live-Test, teils Verfeinerungen der ersten Runde, teils ein neu
gemeldeter Backend-Fehler.

**UI**

- **Ground Speed jetzt im Speed-Feld**: `pilotGroundSpeed` (aus der IVAO Tracker API) wanderte von
  `FlightLevelPicker.jsx` zu `SpeedPicker.jsx` - das Höhen-Feld zeigt jetzt ausschließlich Höhe
  (zugewiesen oben, live/Tracker-Fallback darunter), das Speed-Feld analog Speed oben, GS darunter.
- **FL010 aus dem LOW-Menü entfernt**: `FlightLevelPicker.jsx`s `low`-Band beginnt jetzt bei FL020
  (`range(20, 90, 10)`) - FL010 ist an EDDF in der Praxis keine sinnvolle Freigabe.
- **Gate-Gewichtung: Terminal vor Vorfeld**: `GateListParser.assignRandomGate()` bevorzugt jetzt
  echte Terminal-Piers gegenüber Vorfeld-/Bus-Positionen (aktuell nur `V`, siehe
  `REMOTE_STAND_LETTERS`) - gleiches Fallback-Prinzip wie die schon bestehende
  Spezifisch-vor-Pier-Präferenz: eine Airline, die laut Chart NUR Vorfeld-Positionen hat, bekommt
  trotzdem eins zugewiesen, statt leer auszugehen.
- **SID-Vorschlag zeigt Piste 18 jetzt immer zusätzlich**: `suggestSid()` in `eddfProcedures.js`
  kombiniert ab jetzt IMMER die Vorschläge der aktiven Betriebsrichtung (07/25) MIT allen
  Piste-18-Vorschlägen aus der statischen Tabelle (vorher nur bei aktiver 25 oder für SULUS). ANEKI,
  SOBRA und CINDY hatten bereits reale `rwy18`-Einträge; MARUN und AMTIX sind jetzt ergänzt, beide
  aber **unbestätigte Platzhalter** (`d: 'L', n: 1`, wie bereits andere grob geschätzte Zähler in
  dieser Datei) - vor echtem Einsatz gegen die aktuelle AIRAC-Karte prüfen.

**Backend: Socket-Timeouts & Nachrichten-Queue**

Der Bericht beschrieb u.a. einen Fehler `@ERR;#TRPOS;<Callsign>;Incomplete data in command` beim
„Transfer" und vermutete fehlende/falsch formatierte Transfer-Argumente. Beim Nachprüfen gegen die
offizielle Protokoll-Doku (frisch erneut abgerufen) stellte sich heraus:

- **`#TRPOS` ≠ Transfer**: `#TRPOS` ist „TRaffic POSition", Auroras Positions-Abfrage pro Callsign
  (`_fetchPosition`/`_syncPositions` in `AuroraSyncService.js`), nicht der Handoff an einen anderen
  Lotsen (das ist `#TRTR`). Beide senden bereits exakt die laut Doku dokumentierten Argumente
  (`#TRPOS;CALLSIGN` bzw. `#TRTR;CALLSIGN;STATION` - keine Frequenz, anders als im Bericht vermutet).
  Der Fehler war also nie ein Formatierungsfehler.
- **Tatsächliche Ursache: unbegrenzt wachsender Backlog** - `positionIntervalMs` steht standardmäßig
  auf 2000ms, aber `AuroraClient` limitiert auf einen Send pro `minSendIntervalMs` (250ms). Ein
  Sweep über bereits ~8 bekannte Callsigns dauert allein dadurch länger als das Intervall, von echter
  Aurora-Latenz ganz zu schweigen - und `setInterval` wartet nicht auf das Ende des vorherigen
  `async`-Durchlaufs. Bei mehr Verkehr stapelten sich dadurch immer mehr komplette Sweeps auf
  `AuroraClient`s Queue, ohne jede Gegendruck-Bremse. Das erklärt beide gemeldeten Symptome auf einen
  Schlag: andere Befehle wie `#BAY`/`#ATCT` warteten hinter diesem wachsenden Rückstau so lange, dass
  sie selbst das großzügige 8000ms-Timeout aus der ersten Runde noch rissen - und `#TRPOS`-Abfragen
  wurden so spät tatsächlich gesendet, dass der abgefragte Callsign Auroras Tracking in der
  Zwischenzeit bereits verlassen haben konnte. Behoben durch einen Re-Entrancy-Guard in
  `_syncTraffic()`/`_syncPositions()` (`AuroraSyncService.js`) - ein neuer Tick, während der vorherige
  Sweep noch läuft, wird übersprungen statt draufgestapelt. Per isoliertem Lasttest mit simulierter
  Latenz bestätigt: ohne Guard 25 gestapelte Sweeps in 5s, mit Guard nur 2 (genau passend zur echten
  Sweep-Dauer), nie überlappend.
- **`#TRPOS`-Fehler zusätzlich lokal gedämpft**: `_fetchPosition()` entfernt einen Callsign jetzt
  proaktiv aus dem Store, sobald Aurora ihn explizit per `@ERR` ablehnt (nicht bei Timeout/Verbindungsabbruch,
  die beide nichts über den Callsign selbst aussagen) - verhindert, dass ein bereits abgemeldeter
  Callsign bei jedem einzelnen Positions-Tick erneut denselben Fehler wirft, bis die nächste
  `#TR`-Sweep ihn regulär entfernt.
- **TCP-Chunk-Buffering erneut geprüft**: `AuroraClient._onData()` sammelt eingehende Chunks bereits
  korrekt in einem Puffer und verarbeitet nur vollständige, per `\n` (bzw. CRLF) terminierte Zeilen -
  das entsprach schon vor dieser Runde genau der gewünschten Pufferung. Keine Änderung nötig, nur
  klargestellt per Kommentar im Code.
- **`#LBALT`-Fix erneut verifiziert**: die Integer-Zuordnung aus der ersten Runde (`LND: -2, APP: -1,
  'T&G': -3`) stimmt exakt mit der frisch erneut abgerufenen offiziellen Doku überein - unverändert
  korrekt, auch nach den UI-Änderungen an `FlightLevelPicker.jsx` in dieser Runde.

## Health Check & Refactoring: Performance, Memory Leaks, Struktur

Ganzheitlicher Cleanup-Pass nach dem ersten stabilen Stand, ausdrücklich OHNE jede UI-/CSS-/
iCAS-Design-Änderung und OHNE die Aurora-Kommandosyntax oder `AuroraClient`s Queue/Rate-Limiting
anzurühren (beides bereits korrekt, siehe die beiden Live-Test-Runden oben). Fokus auf drei Bereiche:

**1. React Performance & Re-Renders**

- **`FlightStrip` jetzt mit `React.memo`** - vorher gab es im ganzen Frontend keine einzige
  `React.memo`-Stelle: jeder Aurora-Positions-Tick (alle ~2s pro bekanntem Flieger,
  `positionIntervalMs`) rendert `App.jsx` neu, was ohne Memoization JEDEN Streifen auf dem Board neu
  gerendert hätte, nicht nur den einen, dessen Daten sich wirklich geändert haben. Funktioniert, weil
  die relevanten Props schon vorher referenzstabil waren, wenn ein ANDERER Streifen sich ändert:
  `StripStore.upsertPosition` kopiert die Map flach (jeder unveränderte Streifen behält seine alte
  Objekt-Referenz), und `actions`/`waypoints`/`sidTable`/etc. sind eigene, unabhängige State-Slices in
  `useAuroraSocket`, kein gemeinsames Objekt, das bei jedem Event komplett neu entsteht. Einzige
  bekannte Lücke: `whazzupPilots` ist bei jedem IVAO-Tracker-Poll (~30s, viel seltener als Auroras
  eigene Positions-Ticks) ein frisches Objekt und lässt dadurch weiterhin jeden Streifen neu rendern -
  bei diesem Takt nicht der Mühe wert, extra zu verfolgen.
- **`handleQdmToggle` (App.jsx) jetzt mit `useCallback`**: war die einzige tatsächlich instabile
  Callback-Prop, die bis in jeden `FlightStrip` durchgereicht wurde (`onQdmToggle`) - eine bei jedem
  App.jsx-Render neu erzeugte Funktionsreferenz hätte `React.memo` für JEDEN Streifen bei JEDEM Render
  ausgehebelt, unabhängig davon, ob für diesen Streifen überhaupt etwas Relevantes passiert ist.
- **Kein `useMemo`/`useCallback` für "teure Berechnungen" nachgerüstet, weil es das schon gab**: die
  QDM-Haversine (`App.jsx`s `qdmResult`) und der 200NM-Radius-Filter (`GlobalFallbackList.jsx`s
  `filtered`) waren bereits sauber in `useMemo` mit korrekten Deps gekapselt. `FlightStrip` selbst hat
  keine einzige echte teure Berechnung in seinem Render-Pfad (nur billige Stringoperationen/Regex) -
  das eigentliche Problem war Render-HÄUFIGKEIT, nicht Render-DAUER, weshalb `React.memo` hier der
  richtige Hebel ist, nicht zusätzliches `useMemo`.
- **Keine React-Contexts im Projekt** (weder vorher noch jetzt) - der ganze State fließt über einen
  einzigen `useAuroraSocket()`-Hook-Aufruf in `App.jsx` plus Prop-Drilling. Das eingangs vermutete
  "Context sauber trennen" greift hier architektonisch nicht; derselbe Effekt (ein eingehendes Event
  reißt nicht die ganze UI mit) wird stattdessen durch die Memoization oben erreicht.

**2. Memory Leaks & Event Listeners**

- **Backend**: geprüft, keine Änderung nötig. Alle `.on(...)`-Registrierungen (`AuroraClient`,
  `AuroraSyncService`, `WhazzupClient`, `server.js`) und alle vier `setInterval`-Aufrufe passieren
  exakt einmal beim Serverstart (`createServer()` wird nur einmal aus `index.js` aufgerufen) - keine
  Wiederholung pro Reconnect oder pro Client-Verbindung. `AuroraClient._destroySocket()` räumt vor
  jedem neuen Socket (inkl. Auto-Reconnect) bereits per `removeAllListeners()` auf.
  `AuroraSyncService.start()`s `client.on('connected', ...)`-Handler erzeugt zwar bei jedem
  (Re-)Connect zwei neue `setInterval`s, aber der zugehörige `disconnected`-Handler räumt sie
  zuverlässig ab, BEVOR der nächste `connected` feuert (TCP/Node-Garantie: kein zweites `connect` ohne
  vorheriges `close`) - keine Anhäufung möglich. `io.on('connection', ...)`s viele `socket.on(...)`
  sind korrekt auf den jeweiligen Client-Socket gescoped, den Socket.io selbst beim Trennen aufräumt.
- **Frontend**: geprüft, keine Änderung nötig. Kein einziges `setInterval` im ganzen Frontend.
  `addEventListener` kommt nur in `AirportCodeTooltip.jsx` vor (aus der letzten Runde) und war schon
  korrekt mit `removeEventListener` im `useEffect`-Return aufgeräumt. Die wenigen anderen
  `setTimeout`-Stellen (`GateField`/`LocateButton`/`SquawkButton`/`WaypointInput`) sind kurze,
  selbstauflösende Tap-Feedback-Timer (500-600ms) innerhalb von Event-Handlern, keine
  `useEffect`-Subscriptions - React 18 behandelt einen State-Update-Aufruf nach Unmount ohnehin als
  stillen No-op, kein Fehler, kein echtes Leck.

**3. Code Cleanup & Struktur**

- **Eine verwaiste Datei gelöscht**: `StripBoard.jsx` - ein Vorläufer von `InboundOutboundBoard.jsx`
  aus einer frühen Phase (noch ohne Inbound/Outbound-Trennung, ohne die meisten heutigen
  `FlightStrip`-Props), nirgends mehr importiert, nie im Vite-Bundle enthalten gewesen.
- **Eine tote lokale Variable entfernt**: `ringItems` in `FlightLevelPicker.jsx` wurde berechnet, aber
  nie gelesen (die eigentliche Fallunterscheidung passiert bereits direkt über `topLayout`/`subLayout`).
- **Kein einziger auskommentierter Alt-Code-Block gefunden** - systematisch geprüft (Muster wie
  `// const`, `// function`, `// return` etc.), null Treffer in `backend/src` und `frontend/src`.
- **Ungenutzter `React`-Default-Import in ~36 Dateien entfernt**: Vite/`@vitejs/plugin-react` nutzt hier
  den automatischen JSX-Runtime-Modus (kein `jsxRuntime`-Override in `vite.config.js`) - `React` muss
  seit React 17+ für JSX selbst nicht mehr im Scope stehen. Verifiziert, dass `React.` explizit nirgends
  außer in `main.jsx` (`React.StrictMode`, dort korrekt weiter importiert) referenziert wird.
- **`FlightStrip.jsx` (war 557 Zeilen) aufgeteilt**: Row 2 (Zuweisungs-/Tracking-Felder) und Row 3
  (Handoff/Comms) sind jetzt eigene Komponenten, `StripAssignmentRow.jsx` (175 Zeilen) und
  `StripHandoffRow.jsx` (110 Zeilen) - Markup/Klassen 1:1 übernommen, keine Verhaltensänderung.
  `FlightStrip.jsx` selbst ist jetzt 367 Zeilen.
- **`App.jsx` (war 534 Zeilen) aufgeteilt**: der komplette `<header>`-Block (Identität, Verbindungsstatus,
  ATC-Position, XFER-Filter, Sound/Theme/Runway-Config) ist jetzt `AppHeader.jsx` (152 Zeilen), inkl.
  des kleinen `StatusBadge`-Helfers, der nur dort gebraucht wird. `App.jsx` selbst ist jetzt 436 Zeilen -
  der Rest (State-Orchestrierung, die sechs `useEffect`s für Sound-Trigger/Auto-Tracking/QDM) blieb
  bewusst zusammen, da das echte, nicht sinnvoll weiter zerlegbare Business-Logik ist, keine JSX-Länge.

Verifiziert per Vite-Build (keine Fehler, keine neuen ungenutzten Imports laut Scan), Browser-Test
gegen den Mock-Server (jedes verschobene Feld/jede verschobene Aktion einzeln durchgeklickt - ASSUME,
FL-Pie-Menü, Zielflughafen-Decoder, Light/Dark-Mode-Toggle - alle unverändert funktionsfähig, keine
Konsolenfehler) und gegen die neu gebaute `.exe`.

## Professionalisierung: PWA, Radix-Primitives, Utility-Libraries

Backend/Socket-Logik bewusst nicht angefasst (wie angefragt) - reine Frontend-Runde. Sechs Pakete:

- **`@hello-pangea/dnd`**: war bereits installiert und bereits das aktive Drag&Drop in
  `InboundOutboundBoard.jsx` (siehe „Erste Live-Test-Runde" oben - genau deswegen dorthin gewechselt,
  weil das vorherige `@dnd-kit/react` auf echtem iPad unzuverlässig war). Nichts zu tun, nichts erneut
  umgestellt.
- **`vite-plugin-pwa`** (`vite.config.js`): Manifest exakt wie angefragt (Name „Aurora ATC", Short Name
  „Aurora", `standalone`, `#111827`), `registerType: 'autoUpdate'`. Icons neu erzeugt (`public/pwa-
  192x192.png`, `pwa-512x512.png`, `apple-touch-icon.png`, `icon-source.svg`) - es gab vorher gar kein
  `public/`-Verzeichnis und keine Icon-Datei im Projekt. Zusätzlich (über die reine Anfrage hinaus, aber
  direkt aus der Doku-Recherche motiviert): ein periodischer Update-Check alle 60 Minuten in
  `main.jsx` (`registerSW`s `onRegistered`) - `autoUpdate` prüft laut offizieller Doku sonst nur bei
  Navigation/Reload auf eine neue Version, ein Tab, der eine ganze Schicht lang offen bleibt (der
  realistische Fall hier, anders als bei einer gewöhnlichen Website), würde einen Fix im Backend/in der
  `.exe` sonst nie von selbst bemerken.
  - **Nicht live testbar in dieser Session**: Service-Worker-Registrierung schlägt im Browser-Pane
    dieses Tools grundsätzlich fehl („An unknown error occurred when fetching the script") - per
    Kontrolltest bestätigt, dass sogar ein triviales, komplett unabhängiges Test-Service-Worker-Skript
    denselben Fehler wirft. Das ist eine Einschränkung dieser Test-Umgebung (vermutlich CDP/Headless-
    Chromium-bedingt), kein Bug in der Konfiguration - Build-Output (`manifest.webmanifest`, `sw.js`,
    Workbox-Precache-Liste) ist korrekt erzeugt und geprüft, die App selbst läuft trotz des
    fehlschlagenden SW-Registrierungsversuchs unverändert weiter (bewusst nicht-blockierend). Bitte auf
    einem echten iPad (das eigentliche Zielgerät) verifizieren, ob „Zum Home-Bildschirm" jetzt Name/Icon
    aus dem Manifest zieht und die App offline-fähig startet.
- **`clsx` + `tailwind-merge`** (`src/lib/utils.js`s `cn()`): Standard-shadcn/ui-Merge-Funktion.
- **`@radix-ui/react-popover`**: `AirportCodeTooltip.jsx` komplett auf Radix umgestellt - das
  eigene `buttonRef`/`tooltipRef`/`document.addEventListener('pointerdown', ...)`-Konstrukt ist komplett
  weg, ersetzt durch `Popover.Root`/`Trigger`/`Portal`/`Content`. Radix übernimmt jetzt sowohl
  Klick-außerhalb/Escape (`DismissableLayer`) als auch die Positionierung inkl. Viewport-Kollisions-
  erkennung (`Popper`, die alte `getBoundingClientRect()`-Handrechnung hatte keine) - der bisherige
  3,5s-Auto-Close-Timer aus der letzten Runde sitzt als eigener `useEffect` weiterhin oben drauf
  (`Popover.Root` läuft controlled, `open`/`onOpenChange`). Visuell und im Verhalten unverändert,
  per Browser-Test bestätigt (öffnet, Inhalt korrekt, schließt bei Klick daneben, schließt nach ~3,5s).
- **`@radix-ui/react-dialog`**: installiert, aber in dieser Runde noch nirgends verwendet - der Brief
  nennt „iCAS-Modals" nur als Installationsgrund für später (Abschnitt 4 listet als konkretes
  Refactoring nur Popover, nicht Dialog). `EmergencyModal.jsx`/`SidStarPicker.jsx`/`PushbackPicker.jsx`
  wären die naheliegenden nächsten Kandidaten, falls gewünscht.
- **`lucide-react`**: Zen-Mode-Chevron in `AppHeader.jsx` (`▴`/`▾` → `ChevronUp`/`ChevronDown`) als vom
  Brief selbst genanntes Beispiel umgesetzt - der Rest der App nutzt weiterhin die bestehenden
  Unicode-Symbole (✕/⠿/🔊/☀ etc.), keine flächendeckende Icon-Migration in dieser Runde.
- **`date-fns`**: installiert, noch nicht in der Baylist verwendet - Abschnitt 4 nennt dafür ebenfalls
  keinen konkreten Refactoring-Schritt, nur die Installation.
- **`cn()` produktiv eingesetzt** (`FlightStrip.jsx`, das Brief-eigene Beispiel „Flugstreifen-Hintergrund
  für den 'Assumed'-Status"): `stripAccentClass()` baut die Klassen jetzt über `cn(...)` aus bedingten
  Teilen zusammen statt über frühe `return`-Strings. Der einzige Fall mit echtem Klassenkonflikt ist
  Notfall (`border` vs. `border-2`) - per Browser-Test bestätigt, dass `cn()` dort sauber zu
  `border-2 border-red-500` auflöst (`getComputedStyle().borderWidth` exakt `2px`, wie vorher), und dass
  der Standardfall (`border border-radar-line border-l-4 border-l-blue-500`) exakt gleich bleibt.

Alles gegen den Mock-Server **und** die neu gebaute `.exe` getestet.

## Dritte Live-Test-Runde: Socket-Backlog-Lücke, SID-Truncation, ATC-Workflows

**1. KRITISCH: Socket-Timeouts (`[baylist] fetch failed: ... #BAY`, `@ERR;#TRPOS;...`)**

- **⚠️ Nachtrag (spätere Runde, per Rohprobe gegen das echte Aurora): der eigentliche Hauptauslöser der
  `#BAY`-Timeouts war ein anderer.** Echtes Aurora antwortet auf `#BAY` bei leerer Baylist sofort mit
  `@BAY;No data in bay` (kein `#BAY;…`). `AuroraClient` ordnete diese Zeile nie dem wartenden Request zu,
  also lief **jeder** Abruf in den 8-s-Timeout und blockierte dabei die ganze Ein-Befehl-Queue (bei 10-s-
  Takt den größten Teil der Zeit) - was auch andere Befehle in Timeouts trieb. Behoben in
  `AuroraSyncService.fetchBaylist()` (`@BAY` wird als leere Liste akzeptiert); die Re-Entrancy-Guards
  unten bleiben trotzdem richtig. Werkzeug für solche Fälle: `node backend/scripts/probeAurora.js "#BAY"`
  (nur lesende Befehle, eigene Verbindung - die Doku erlaubt Multi-Client).
- **Echte Ursache gefunden** (Teilursache, siehe Nachtrag): die zweite Runde hatte `AuroraSyncService`s eigene `_syncTraffic`/
  `_syncPositions`-Sweeps gegen genau dieses Überlappungsproblem abgesichert - aber `server.js` hat
  DREI weitere, komplett separate `setInterval`-Schleifen (METAR/180s, **Baylist/10s**,
  neighborAtc/12s), die dieselbe Absicherung nie bekommen hatten. Baylists 10s-Takt ist kurz genug,
  dass ein langsamer Request (echte Latenz, oder einfach hinter einem gerade laufenden
  Positions-Sweep in der gemeinsamen `AuroraClient`-Queue wartend) den nächsten Tick schon feuern
  lässt, bevor der vorherige `#BAY`-Fetch überhaupt verschickt wurde - ein sich aufstauender,
  nie aufholender Rückstau, der exakt zum gemeldeten Log-Muster passt. Alle drei Schleifen haben jetzt
  denselben Re-Entrancy-Guard wie die zweite Runde's Fix (`AuroraSyncService.js`).
- **`#TRPOS` weiterhin nicht der Transfer-Befehl**: erneut anhand der offiziellen Doku geprüft -
  `#TRTR` (Transfer) sendet bereits korrekt nur `CALLSIGN;STATION`, keine Frequenz. Trotzdem als
  Sicherheitsnetz umgesetzt: `TransferControl.jsx` bricht jetzt clientseitig ab, wenn die Station
  fehlt (nicht die Frequenz - die ist nie Teil des eigentlichen Aurora-Befehls, siehe Code-Kommentar),
  `AuroraSyncService.transferTraffic()` hat denselben Check als Backstop.
- **TCP-Chunk-Buffering & strikte Queue**: beides erneut Zeile für Zeile gegen den aktuellen Code
  geprüft - beide bereits korrekt (siehe die entsprechenden Abschnitte der zweiten Runde oben), keine
  Änderung nötig. Das tatsächliche Problem war die Backlog-Lücke oben, nicht Framing oder
  Queue-Strenge.

**2. SID-Parsing & Initial Climb Automation**

- **Truncation-Bug gefunden und behoben**: `generateSidString()` hat bisher absichtlich den letzten
  Buchstaben des Wegpunkts abgeschnitten (`MARUN` → `MARU3W`) - nach einer früheren, expliziten
  Anweisung umgesetzt, aber schon damals als ungeprüft markiert. Diese Runde bestätigt: falsch. Das
  eigene Beispiel für die korrekte SID ("ANEKI2L") behält den vollen Namen; das genannte Beispiel für
  eine falsche/veraltete SID ("ANEK1L") ist exakt das, was die alte Truncation-Logik für ANEKI
  produziert hätte. Truncation komplett entfernt, keine SID-Zeichenkette wird mehr beschnitten.
  Intelligentes Matching (Flugplan-Route gegen bekannte Basis-Wegpunkte, z. B. "OBOKA3W OBOKA" →
  OBOKA) lief dabei schon korrekt über `resolveKnownWaypointStem()` - keine Änderung nötig.
- **Initial Climb Automation** (⚠️ überholt - die Annahme „eine Höhe pro Pistengruppe" war falsch: die
  „Initial Climb"-Zeile ist eine Farblegende, der Wert hängt an der SID-Zelle, siehe SID-Button oben):
  `QV_EDDF_AIRAC2513.pdf` direkt gelesen (nicht nur die bestehenden
  Parser-Kommentare vertraut) - die Chart hat eine eigene "Initial Climb"-Zeile, EINE Höhe pro
  Pisten-Gruppe (nicht pro SID): 25C/25L 4000ft, 07C/07R 5000ft, 18 FL070. Neue
  `initialClimbForSidString()` liest die Piste aus dem generierten SID-String selbst (immer als
  letztes Token) und `FlightStrip.jsx`s `handleSidStarSelect` setzt bei einer SID-Auswahl (nicht bei
  STAR/VFR) automatisch die Höhe mit - per Live-Test bestätigt (SID-Auswahl → Höhenfeld sofort
  `FL040`, korrekt für 25C).

**3. ATC-Workflows**

- **Taxi-Out-Stände (PUSH ausblenden)**: neue `constants/taxiOutStands.js` (`TAXI_OUT_STANDS`,
  37 Stände vom Auftraggeber eingetragen, z. B. V134–V136, V151–V178, A1, B10, C2, F232A, F233A, V701) +
  `isTaxiOutStand()`. `GroundStatusRow.jsx` blendet den PUSH-Schritt komplett aus, sobald
  `strip.gate` in dieser Liste steht.
- **RELEASE räumt jetzt auf**: löst nicht mehr nur die Zuweisung, sondern löscht Höhe/Speed/Wegpunkt
  (lokal UND in Aurora, derselbe Aufruf wie der bestehende CLR-LBL-Button) und archiviert den
  Streifen aus der aktiven Ansicht - genau wie ein abgegebener Outbound. Der Restore-Weg dafür
  ("↩ REAKTIVIEREN") existierte bereits in der Globalen Liste (aus einer früheren Runde) und
  funktioniert unverändert - kein neuer Button nötig, per Live-Test bestätigt (Release → Höhe/
  Wegpunkt zeigen "---"/"—", Streifen verschwindet vom aktiven Board, ARCHIVED-Tag + Restore-Button
  in der Globalen Liste, Restore bringt ihn zurück). Seit 16.10. als eine Server-Sequenz (Labels erst, dann Release) -
  siehe „Release und Abgabe: ein geordneter Ablauf auf dem Server".
- **XFER-Filter**: die eigene Station wird jetzt überall (Next-ATC-Dropdown, XFER-FILTER-Menü,
  COORD-Formular, Notfall-Push) herausgefiltert (`App.jsx`s neues `visibleNeighborAtc`, einmal an der
  Quelle statt an jeder einzelnen Stelle) - Aurora listet die eigene Station in `#ATC` legitim mit
  auf, das war also ein echter Fall, keine Doku-Verwechslung. Der Auto-Vorauswahl-Default ist jetzt
  auf `EDDF_`/`EDGG_`-Präfixe eingeschränkt statt "alle online". Beides per Live-Test bestätigt,
  inklusive eines gezielten Tests mit der eigenen Mock-Callsign künstlich in der Nachbarliste (um
  wirklich zu prüfen, dass sie rausgefiltert wird, nicht nur dass sie in den Testdaten fehlte).

**4. UI, Farben & Formatierung**

- **REL/CLRD-APP-Farbkollision behoben**: `ClearedForApproachButton.jsx` nutzt jetzt
  `radar-green-dim` (bereits dieses Projekts eigener gedeckter Grünton, sonst für Live-Werte
  verwendet) statt Amber - `HandoffControls`' REL-Button bleibt Amber. Per
  `getComputedStyle().color` bestätigt: `#2f6b4a` vs. `#ffb020`, eindeutig unterscheidbar.
- **Altitude-Padding**: bereits korrekt (`formatFL`/`formatAltitudeOrFL` nutzen beide schon
  `.padStart(3, '0')`, z. B. "FL050" nie "FL50") - keine unpadded Formatierungsstelle im ganzen
  Frontend gefunden. Keine Änderung nötig.
- **LAPP zurück im RWY-Menü**: eine frühere Runde hatte LAPP bewusst entfernt (kein #LBALT-Textmodus,
  siehe Protokoll-Doku) - jetzt per expliziter Anfrage wieder da, aber auf APP (-1) gemappt statt als
  Text gesendet, derselbe "nächstbester echter Code" Ansatz wie T&G→GA. Sendet garantiert nie wieder
  einen ungültigen String an Aurora.
- **BAA-Facings zurück**: `PushbackPicker.jsx` zeigt jetzt BAA1-7 UND North/South/East/West, beide
  weiterhin als große Touch-Buttons (nicht zurück zur alten flachen Liste), visuell durch einen
  Trenner getrennt.

**5. Bugfixes**

- **Missing-Outbound-Bug**: kein `isOutbound`-Filter-Bug im `#BAY`-Parsing (Baylist hat
  strukturell nichts mit inbound/outbound zu tun - das kommt aus `strip.departure`/`strip.arrival`,
  gesetzt via `#FP`). Wahrscheinlichere Ursache: die bisherigen `=== 'EDDF'`-Vergleiche wurden nie
  gegen echte Aurora-Flugpläne getestet, nur gegen den sauberen Mock - Groß-/Kleinschreibung oder
  Leerzeichen in echten Daten hätten den exakten String-Vergleich stillschweigend scheitern lassen.
  `AuroraSyncService.fetchFlightPlan()` normalisiert `departure`/`arrival` jetzt einmal bei der
  Aufnahme (trim + uppercase), statt dass jede Vergleichsstelle das selbst absichern müsste.
- **Callsign-Dekodierung aus `#BAY`**: geprüft - die offizielle Doku listet für den Baylist-Record
  exakt 7 Felder (sender/receiver/callsign/text1/text2/time/state), keinen Airline-Namen. Aurora
  liefert über `#BAY` schlicht keinen dekodierten Namen zum Priorisieren - der bestehende Fallback
  (Gateliste-Airline-Code, sonst `RMK/CS/...` aus den Bemerkungen) bleibt die einzig verfügbare
  Quelle, unverändert.

Alles gegen den Mock-Server **und** die neu gebaute `.exe` getestet, inklusive eines gezielt
kurzgetakteten Baylist-Intervalls (3s statt 10s) zum Stresstest des neuen Guards.

## Bekannte Einschränkungen

- Aurora liefert keine Liste aller Navaids/Fixe über die 3rd-Party-Schnittstelle – die
  Wegpunkt-Vorschläge speisen sich ausschließlich aus Routen von Flügen, die aktuell im
  Radarbereich sichtbar sind bzw. waren.
- Bei sehr vielem Verkehr gleichzeitig verlangsamt das serialisierte Request/Response-Protokoll
  (Aurora unterstützt keine Multiplex-IDs) das Positions-Polling zwangsläufig etwas - die Intervalle
  in `backend/.env` können bei Bedarf angepasst werden. Ein unbegrenzt wachsender Rückstau, der
  andere Befehle komplett verdrängen konnte, wurde in der „Zweiten Live-Test-Runde" für
  `AuroraSyncService`s eigene Sweeps behoben, aber `server.js`s drei separate Polling-Schleifen
  (METAR/Baylist/neighborAtc) hatten denselben Guard noch nicht - genau das lag hinter der
  „Dritten Live-Test-Runde"s `#BAY`-Timeouts, jetzt ebenfalls behoben. Übrig bleibt nur die
  inhärente, durch die fehlenden Multiplex-IDs erzwungene Serialisierung selbst.
- Geprüft gegen die öffentliche Protokoll-Dokumentation (Stand: IVAO-Wiki, Revision A). Sollte
  sich das Aurora-Protokoll in einer neueren Version ändern, ist in erster Linie
  `backend/src/aurora/protocol.js` anzupassen.
- **`#CONN` (eigene Login-Station) - inzwischen implementiert** (siehe „Erste Live-Test-Runde" oben):
  die Doku listet für „Return connected callsign“, „Zoom to navaid“ und „Zoom“ alle drei denselben
  Erfolgs-Code `#CTRL;...`, obwohl die gesendeten Befehle `#CONN`/`#CTO`/`#ZTO` heißen – sieht nach
  einem Copy-Paste-Fehler in der Doku aus, nicht nach echtem Protokollverhalten, ließ sich anfangs aber
  nicht gegen ein echtes Aurora verifizieren. Inzwischen doch verwendet: `acceptCodes` akzeptiert sowohl
  `#CONN` als auch `#CTRL` als Erfolgsantwort (gleiches Muster wie `#ZSTR`/`#ZTR` direkt darunter), damit
  keine Wette auf den „richtigen“ Code nötig ist. `HandoffControls.jsx`/`FlightStrip.jsx`s
  Assume/Release-Logik nutzt das Ergebnis (`ownCallsign`) jetzt für „ist das meine Station“, fällt aber
  bewusst offen (nicht gesperrt) zurück, solange `ownCallsign` noch unbekannt ist.
- **`#ZTR`/`#ZSTR`**: dieselbe Doku-Zeile listet `#ZTR` als Erfolgscode auch für den `#ZSTR`-Befehl.
  Hier ist das Risiko gering (rein visueller Radar-Effekt), `AuroraClient.send()` akzeptiert daher
  beide Codes als gültige Antwort (`acceptCodes`-Option).
- **Einheiten von Auroras `#TRPOS`-Höhe/-Speed (Feld 3/4)**: Die Doku nennt nur „Altitude“ und „Speed“.
  **Höhe = Fuß** ist durch einen echten Datensatz belegt (362 für einen Flieger am EDDF-Stand, Feldhöhe
  364 ft; die frühere „Hundert-Fuß-Stufen“-Annahme stammte aus erfundenen Mock-Werten). **Speed = Knoten
  (Groundspeed)** ist die plausible Lesart (FSD-Positionspaket), aber nicht bestätigt. Beide Werte sind seit
  der „zu träge“-Meldung die Hauptquelle der Live-Anzeige; das Backend loggt bei jedem Tracker-Poll
  `[live] Aurora vs. Tracker ...` (Median-Abweichung beider Quellen für fliegende Streifen) - eine falsche
  Einheit fiele dort sofort auf, und im Zweifel zeigt der Vergleich mit Auroras eigenem Radarlabel es sofort.
  Die IVAO Tracker API (`lastTrack.altitude`, bestätigt rohe Fuß per Live-Abfrage) bleibt Rückfall und Quelle
  für Position/QDM.
- **Neighbor-ATC-Liste** (`#ATC`/`#ATCT`) wird bei jedem Öffnen des Transfer-Popovers frisch
  abgefragt, nicht im Hintergrund zwischengespeichert – bei sehr vielen Online-Lotsen kann das
  Popover kurz „Lade…“ anzeigen.
- **SID/STAR-Daten sind keine AIRAC-Charts**: `eddfProcedures.js` basiert auf den öffentlichen
  VATSIM-Germany-EDDF-SOPs (gelesen 2026-09-12), die die reale AIP eng nachbilden, aber
  community-gepflegt sind. Die genaue AIRAC-Revisionsnummer eines Verfahrens (z. B. ob aktuell
  „MARUN 3M" oder „MARUN 1M" gilt) stand dort nicht und fehlt daher bewusst – vor echtem Einsatz
  gegen die aktuelle Karte prüfen. Die Nacht-only-RNP-X-STARs (G/07→R) sind bewusst nicht im
  Vorschlag enthalten, da die Quelle für beide Richtungen denselben Buchstaben verwendet
  (nur durch unterschiedliche IAFs unterscheidbar) und ein bloßes „G" sonst mehrdeutig wäre.
- **Ground-Status/Runway/Approach/VAPP/Gate/Crossing-Point sind reine Strip-Anmerkungen dieses Tools**:
  Sie werden nie an Aurora gesendet (kein passender 3rd-Party-Befehl dokumentiert) und tauchen daher
  auch nicht auf Auroras eigenem Bildschirm auf – nur auf allen mit diesem Tool verbundenen iPads.
- **`QV_EDDF_APP_AIRAC2513.pdf`s Tabellenstruktur lässt sich nicht vollständig parsen**: `pdf-parse`s
  `getTable()` wirft beim Verarbeiten dieser konkreten Datei eine interne Exception (`Cannot read
  properties of undefined (reading 'from')`, in der Library selbst, nicht in diesem Code - per
  isoliertem Reproduktionsskript bestätigt, inklusive Test, dass ein anschließendes `destroy()` nicht
  seinerseits wirft). `EddfChartData.load()` fängt das sauber ab; ein tatsächlicher Server-Absturz
  ließ sich weder über `node src/index.js` noch über `nodemon` (also exakt `npm run dev`) reproduzieren.
  `QuickviewParser.parseQuickview()` fällt bei diesem Fehler zusätzlich auf `getText()` zurück und
  gewinnt daraus **nur die Frequenzen** zurück (Stations-/Frequenzpaare bleiben in der reinen
  Textreihenfolge direkt benachbart, selbst wenn das breitere Mehrspalten-Layout drumherum durcheinander
  gerät - anders als bei SID/STAR-Zählern, siehe unten und `parseFrequenciesFromText()`s Kommentar). Für
  diese Datei aktuell also **nur SID-Daten verloren**, nicht auch Frequenzen; da beides ohnehin stark
  mit `QV_EDDF_AIRAC2513.pdf` überlappt (bei diesem AIRAC-Zyklus liefern beide Dateien für alle
  gemeinsamen Stationen identische Werte), bleibt der praktische Datenverlust gering.
- **SID-Tabelle: Layout-abhängige Extraktion** (löst die frühere "Buchstaben-Familie"-Heuristik ab):
  `getTable()` verschmilzt die schmalen Pistenspalten, deshalb liest `QuickviewParser.js` die rohen
  Textpositionen (pdfjs) und die gerenderte Seite (Zellfarben). Zeile = nächstes Wegpunkt-Label, Spalte
  = x gegen die 25C/25L/07C/07R-Kopfzellen. Das setzt das Layout der QV-Seite voraus (Titel
  „Standard Instrument Departure (SID)", Kopfzeile „Waypoint / RWY", Legendenzeile „Initial Climb");
  ändert ein neuer AIRAC-Zyklus das, liefert der Parser lieber **keine** SID-Zellen als falsche
  (`node backend/src/pdf/QuickviewParser.js` prüft das gegen die echte PDF). Farben werden über die
  Legende der Chart selbst aufgelöst, nicht fest verdrahtet; passt eine Zellfarbe zu keinem
  Legendeneintrag, bleibt `climb` leer und die Höhe wird nicht angefasst. Nicht ausgewertet: die
  Unterstreichungen einzelner SIDs (Fußnoten „1S*", „1D") - nur als Text in der Chart-Legende.
- **Gate-Zufallsziehung vereinfacht Bereiche**: Bei einem Bereich wie „A1 - A40" wird eine echte
  Zufallszahl in diesem Bereich gezogen; bei Einzel-Angaben wie „B27" oder „H"/„J" (ganzer Pier ohne
  Standnummer in der Quelle) wird der Wert unverändert übernommen. Feinere Restriktionen aus der
  Remarks-Spalte (z. B. „USA nur A, Indien nur B" bei DLH) werden nicht ausgewertet.
- **Vereinzelte Flugzeugtyp-Codes werden fälschlich als Gate-Kandidat erkannt**: Bei der
  Gate-Auto-Detection-Arbeit aufgefallen, nicht behoben (eigener, vorbestehender Bug, außerhalb des
  eigentlichen Auftrags): eine Bemerkung wie „A388 nur B46, B26" (AAR/Asiana) enthält einen
  Flugzeugtyp-Code, der rein syntaktisch wie ein Gate aussieht („A" + 3 Ziffern) und daher als echter
  Kandidat mitgezogen wird. `snapToRealStand` fängt das nicht als Fehler ab (es „funktioniert" einfach,
  liefert aber den nächstgelegenen echten Stand zu einer erfundenen Nummer, nicht notwendigerweise einen
  sinnvollen) - betrifft nur eine kleine Minderheit der 94 Airlines, deren Bemerkungsspalte einen
  eigenen Flugzeugtyp nennt.
- **Nord/Süd-Apron-Ableitung aus dem Gate ist teilweise Vermutung**: Nur H/J (Terminal 3) ist über
  „Schengen/NonSchengen" in der Gateliste UND über die VATSIM-Germany-SOP-Aussage „Terminal 3 im
  südlichen Teil des Flughafens" doppelt belegbar. Alle anderen Piers (A/B/C/D/E/Z/V/F/K) landen per
  Ausschlussverfahren im „Nord"-Topf - keine der beiden Quellen benennt das explizit.
- **Speed-Suffixe („... or greater/or less") und die Altitude-Texte `T&G`/`LAPP` sind unverifizierter
  Freitext** an `#LBSPD`/`#LBALT`, die die Aurora-Doku als reine Ganzzahl-Felder beschreibt - anders
  als beim Waypoint-Label (dort ist Freitext/„Hxxx"/SID-Namen durch Auroras eigene Doku bestätigt).
- **Live-Squawk-Interpretation unverifiziert**: `ssrSet` wird hier als „was das Flugzeug aktuell
  sendet" angezeigt (in Anlehnung an Auroras interne „SSR" vs. „SSR Assigned"-Unterscheidung), ist
  aber nicht gegen ein echtes Aurora bestätigt - im eigenen Mock-Server ursprünglich nur als
  Platzhalter-Flag genutzt, nicht als echter Squawk-Wert.
- **IVAO-Whazzup-Rate-Limit**: die öffentliche API erlaubt laut Doku maximal einen Abruf alle 15s
  (sonst IP-Sperre); das Backend pollt standardmäßig alle 30s (`WhazzupClient.js`, `pollIntervalMs`).
  Nicht unter 20s konfigurierbar (im Code hart abgesichert).
- **STAR-Zähler nicht extrahierbar**: Volle Designatoren wie „DEBHI1A" bräuchten dieselbe
  Zähler+Buchstabe-Tabelle wie bei den SIDs, aber für STARs. `QV_EDDF_AIRAC2513.pdf` enthält gar keine
  STAR-Tabelle (geprüft: alle 11 Tabellentitel dieser Datei aufgelistet, keine passt). Die
  „Wichtige Wegpunkte EDDF"-Sektion in `QV_EDDF_APP_AIRAC2513.pdf` enthält zwar Routing-Token, die wie
  Zähler+Buchstabe aussehen (z. B. „4A/B") - aber `getTable()` wirft auf genau dieser Datei die bereits
  bekannte Exception (siehe unten), und die reine `getText()`-Fließtext-Reihenfolge mischt Wörter aus
  völlig verschiedenen Bereichen des dichten Mehrspalten-Charts wahllos durcheinander. Ein Regex-Rateversuch
  hätte real riskiert, einen Zähler dem falschen Wegpunkt zuzuordnen - genau die Art von erfundener
  SID/STAR-Angabe, die die Vorgabe ausdrücklich verbietet. `suggestStar()` liefert daher weiterhin nur
  den bloßen Nord/Süd-Buchstaben ohne Zähler; `SidStarPicker.jsx` weist im STAR-Popover selbst darauf
  hin, statt die Lücke stillschweigend zu lassen. Die Liste der STAR-Transitions-Wegpunkte selbst wurde
  jedoch am 2026-09-13 direkt aus dieser Chart-Sektion ergänzt (RAMOB/ETARU/OSPUL/TABUM/UBENO/MASIR) -
  das ist reine Übernahme von Namen aus dem echten Dokument, kein erfundener Zähler.
- **IDENT/STCA/eingehende Textnachrichten ohne Datenquelle**: Für keins der drei existiert ein
  dokumentiertes 3rd-Party-Feld. IDENT und STCA (Kollisionswarnung) sind Auroras eigene, interne
  Radar-Funktionen ohne 3rd-Party-Spiegelung; eingehende Nachrichten erreichen laut Doku ohnehin nur
  Auroras eigenen nativen Client, nicht diesen Connector (das Protokoll kennt keine Push-Events - dieses
  Tool kann PMs nur *senden*, nicht empfangen). Die passenden Ton-Funktionen existieren fertig
  implementiert in `alertSounds.js`, sind aber an keiner Stelle verdrahtet - siehe „Audio-/
  Blink-Warnsystem" oben.
- **Baylist-`state`-Bedeutung angenommen**: Die Doku nennt für `#BAY`-Einträge nur „state (0-3)" ohne
  Bedeutung. Mock-Server und Frontend behandeln 0=angeboten/offen, 1=akzeptiert, 2=abgelehnt,
  3=angepasst als Arbeitsannahme - ungeprüft gegen ein echtes Aurora.
- **Baylist-Text-Trennzeichen geändert**: siehe „Baylist-Koordination" oben - `;` wird von
  `sanitizeField` aus jedem gesendeten Textargument entfernt (schützt das äußere `#MSGPM`-Paket-Framing),
  daher wird intern ` / ` statt `;` verwendet. Ob ein echtes Aurora das knapp dokumentierte
  „CallSign;Text1;Text2;"-Format wörtlich erwartet, ließ sich nicht verifizieren.
- **Standby Queue speichert keine echte Kopie**: `StripStore` ist pro Callsign eindeutig - die Queue
  hält nur `{callsign, reason}`-Referenzen und schlägt den Live-Streifen bei Bedarf nach, statt einen
  zweiten, unabhängigen Datensatz zu pflegen.
- **Deckkraft-Vereinfachung**: „Direkter Nachbar in der Handoff-Kette" (60 % Deckkraft) wird als
  „von niemandem übernommen" angenähert, da eine echte Kettenlogik die eigene Stations-Identität
  bräuchte (`#CONN`, siehe oben) - siehe „Sichtbarkeit & Priorisierung" oben für Details.
- **VAPP jetzt Aurora-synchronisiert**: Nach expliziter Rückfrage geändert - der VAPP-Marker ist kein
  eigenes lokales Flag mehr, sondern ein `" VAPP"`-Textsuffix, das direkt im echten, per `#LBSPD`
  gesendeten Speed-Label mitfährt (`vappAssigned` wird aus `speedLabel` abgeleitet, nicht mehr separat
  gespeichert). Teilt damit dieselbe Text-an-Ganzzahl-Feld-Unsicherheit wie die „or greater/or less"-
  Suffixe oben.
- **SPD-Eingabe überarbeitet (Presets, Popover-weiter +/-, ✕)**: `SpeedPicker.jsx` bekam Presets für
  die gängigen Geschwindigkeiten, ein `+`/`−`-Paar im Popover (statt nur außen), das für Presets *und*
  Ziffernblock gilt, und einen ✕-Button, der die Geschwindigkeit komplett aufhebt. Das Sync-Format
  wechselte dabei von ausgeschriebenem „... or greater/or less" auf ein direkt angehängtes Zeichen
  (`250-`, `220+`) - kürzer, aber genauso unverifizierter Freitext an das laut Doku ganzzahlige
  `#LBSPD` wie vorher.
- **Popover-Overlay per Portal gerendert (bekannter, bisher unbemerkter Bug)**: Jede Streifenzeile
  steckt (wegen des Drag-Handles in `InboundOutboundBoard.jsx`) in einem Wrapper mit `opacity-60` -
  und `opacity < 1` erzeugt einen neuen CSS-Stacking-Context. Ein `fixed`/`z-50`-Popover, das *innerhalb*
  dieses Wrappers liegt, ist dadurch auf dessen lokalen Stacking-Context beschränkt: jeder später im DOM
  gerenderte Streifen (weiter unten in der Liste) zeichnet trotz `z-50` über das Popover - betraf zuvor
  schon den alten, kürzeren Ziffernblock, fiel aber erst mit dem durch Presets/Modifikator-Zeile
  gewachsenen Popover beim Testen auf (untere Ziffernblock-Reihen ließen sich nicht mehr antippen).
  `SpeedPicker`s Popover wird daher jetzt per `createPortal` direkt an `document.body` gehängt statt
  innerhalb der Streifenzeile zu bleiben. **Derselbe Mechanismus betrifft vermutlich jedes andere
  `fixed inset-0 z-50`-Overlay in diesem Projekt** (`FlatDropdown.jsx` hinter `FlightLevelPicker`,
  `HeadingPicker`, `EmergencyModal`, `PobNumpad`, die Popover in `TransferControl`/
  `BaylistCoordControl` u. a.) - dort nicht behoben, da außerhalb dieses Auftrags.
- **SPD-Zeile jetzt mit `flex-wrap`**: Fünf Buttons (`−`/Wert/`+`/VAPP/✕) passten schon vorher knapp
  nicht in die schmale Mobile-Spalte (~155px bei 375px Breite, siehe „Mobile Darstellung" oben) und
  wurden vom Strip-Rahmen abgeschnitten, ohne Seiten-Scrollbalken auszulösen (daher bei der 375px-Prüfung
  der vorigen Runde nicht aufgefallen - die prüfte nur `scrollWidth` der ganzen Seite, nicht einzelne
  Zellen). Der neue ✕-Button hätte das weiter verschärft. `flex-wrap` auf dem Button-Container lässt die
  Reihe bei Bedarf zweizeilig umbrechen, ohne auf Desktop-Breite etwas zu ändern (dort passt weiterhin
  alles in eine Zeile).
- **Popover-Overlay-Fix auf alle übrigen Stellen ausgeweitet**: Der vorige Eintrag hatte den
  `createPortal`-Fix nur für `SpeedPicker.jsx` umgesetzt und denselben Bug bei jedem anderen
  `fixed inset-0 z-*`-Popover als bekannt, aber „außerhalb dieses Auftrags" unbehoben vermerkt -
  dieser Folgeauftrag hat das nachgeholt. Jetzt ebenfalls per `createPortal(..., document.body)`
  gerendert: `FlatDropdown.jsx` (und damit automatisch jedes Feld, das es einbindet -
  `FlightLevelPicker`, `SidStarPicker`, `ClearedForApproachButton`, `CrossingPointControl`,
  `LabeledSelect`, `PushbackPicker`, `StandbyButton`), `HeadingPicker.jsx`, `EmergencyModal.jsx` samt
  seinem verschachtelten `PobNumpad` (dort `z-[60]`, da über dem bereits offenen Modal liegend),
  `TransferControl.jsx` (Haupt-Dropdown *und* das separate, ebenfalls auf `z-[60]` liegende
  Sichtbarkeits-Filter-Popover) und `BaylistCoordControl.jsx`s `CoordForm`. Drei Stellen kamen erst
  beim Durchsuchen von `frontend/src` nach `fixed inset-0 z-` zusätzlich zur ursprünglich genannten
  Liste zum Vorschein: `SidStarPicker.jsx`s eigenes „kein Verfahren gefunden"-Popover,
  `TextMacroMenu.jsx` und `FlightPlanOverlay.jsx`. Ebenfalls neu entdeckt: `OnlineStationsMenu.jsx` -
  hängt allerdings in der App-Kopfzeile statt in einer Streifenzeile und ist vom eigentlichen
  Stacking-Context-Bug gar nicht betroffen, wurde aber aus Konsistenz mit allen anderen Overlays
  trotzdem portalliert. Jede Stelle wurde live gegen echten Aurora-/IVAO-Verkehr verifiziert: Popover
  auf einem früher im DOM stehenden Streifen geöffnet, per `document.elementsFromPoint()` bestätigt,
  dass ein Button tief im Popover sich selbst statt eines später gerenderten Streifens als oberstes
  Element trifft, plus `parentElement === document.body` als direkter Beleg für die Portal-Wirkung.
- **Starres Grid wieder verworfen zugunsten von `flex-wrap` (reale iPad-Rückmeldung)**: Das oben unter
  „Mobile Darstellung" beschriebene starre Grid mit Listen-weitem `overflow-x-auto` löste das
  Überlagern-Problem einer vorigen Runde, erzwang aber horizontales Scrollen auf einem echten iPad im
  Split-Layout - im Browser-Pane bei simulierten Breiten unauffällig, in der echten ATC-Nutzung aber
  ausdrücklich als „inakzeptabel" zurückgemeldet. Ersetzt durch drei `flex flex-wrap`-Zeilen pro
  Streifen (Details siehe „Mobile Darstellung" oben) plus durchgängig verkleinerte Controls - kein
  Breiten-Overflow mehr, dafür wächst ein voller Streifen bei Bedarf auf bis zu vier Zeilen Höhe.
- **FL-Anzeige strikt dreistellig**: `formatFL()` (`FlightLevelPicker.jsx`, jetzt exportiert statt
  lokal) hängt das „FL"-Präfix erst nach `padStart(3, '0')` an - „FL035"/„FL045", nie „FL35"/„FL45".
  Nebenbei ein echter, vorher vorhandener Bug mitkorrigiert: ein zugewiesener, nicht auf 5 gerundeter
  Wert (z. B. eine ungerade Höhe, die schon vor diesem Tool in Aurora gesetzt wurde) verlor bisher sein
  „FL"-Präfix komplett, weil die alte Formatierung nur exakt die im Dropdown angebotenen 5er-Schritte
  erkannte - jetzt formatiert jeder gültige nicht-negative Wert unabhängig vom Dropdown-Angebot korrekt.
- **Manueller Gate-Override, beide Richtungen**: `GateField.jsx` zeigt jetzt in beiden Richtungen ein
  Eingabe-Popover (Texteingabe, Großbuchstaben, Enter/Escape) zum handschriftlichen Setzen/Überschreiben
  eines Gates - vorher existierte nur die automatische Ziehung (Inbound) bzw. reine Live-Positions-
  Anzeige ohne jeden Override (Outbound). Neuer Server-Handler `strip:setGateManual` (`server.js`)
  markiert das Ergebnis wie die bestehende automatische Zuweisung als `gateSource: 'manual'` - dieselbe
  Markierung, die die Outbound-Live-Positions-Erkennung schon vorher respektierte, sodass keine
  Änderung an der Auto-Detection-Logik selbst nötig war, damit sie eine manuelle Eingabe nicht wieder
  überschreibt. Rein lokal (`patchLocal`), kein Aurora-Feld betroffen - wie jede andere Gate-Zuweisung
  auch.
- **Tower-Crossing: kein einfaches Ablehnen mehr**: `CrossingPointControl.jsx` zwingt Tower jetzt zu
  ACCEPT oder ALTERNATIVE (Dropdown, überschreibt den Punkt als modifizierte Freigabe) - der `NEIN`-
  Button und der damit erreichbare `crossingStatus: 'denied'`-Zustand sind entfernt (inkl. der dadurch
  toten Apron-seitigen „ABGELEHNT"-Anzeige), da GND laut Vorgabe hier keine echte Alternative hat.
- **SPD-Presets committen nicht mehr sofort**: ein Preset-Tipp füllt jetzt nur noch die Ziffernanzeige
  (wie drei einzeln getippte Ziffern), statt sofort zu senden und das Popover zu schließen - vorher
  zwang das den `−`/`+`-Modifikator dazu, VOR dem Preset gesetzt zu werden (das Popover war beim
  Preset-Tipp schon zu, bevor der Modifikator danach noch gesetzt werden konnte). OK ist jetzt der eine
  gemeinsame Commit-Weg für Presets und Ziffernblock gleichermaßen.
- **FL-Auswahl als radiales „Blüten"-Menü**: `FlightLevelPicker.jsx`s Popover ist kein
  `FlatDropdown` mehr, sondern ein zentraler Stempel (freie Ziffernblock-Eingabe) mit vier per
  `petalOffset()` (Trigonometrie, keine feste Pixel-Tabelle) radial angeordneten Blütenblättern -
  Visual/Low/Mid/High -, die bei Tipp in ein Raster mit den jeweiligen Werten aufklappen. Eckig statt
  rund, passend zum durchgängigen `--radius-*: initial`-Grundsatz dieses Projekts (siehe oben) - ein
  „Blütenmenü" ganz ohne runde Ecken.
- **Next ATC zeigt jetzt die Frequenz**: der vorgewählte „NEXT ATC"-Button in `TransferControl.jsx`
  zeigt Frequenz jetzt klein/gedimmt direkt unter dem Stationsnamen, statt nur den Namen - die Daten
  waren bereits Teil derselben Nachbar-ATC-Antwort, reine Anzeigeänderung.
- **XFER-Sichtbarkeitsfilter global statt pro Streifen**: siehe „Next ATC / Transfer-Dropdown" oben -
  `TransferVisibilityMenu.jsx` (neu, im Header) ersetzt das alte Zahnrad-Icon in `TransferControl.jsx`.
- **Sound Management mit drei Kategorien + Transfer-Ping**: siehe „Audio-/Blink-Warnsystem" oben -
  `SoundSettingsMenu.jsx` (neu, im Header) neben dem bestehenden Sound-On/Off-Button;
  `useAudioAlerts.js` gated jetzt Emergency/Coord/Transfer separat und persistiert die Wahl.
- **AuroraClient gehärtet gegen Flooding-Kicks (kritischer Bug-Report)**: der Lotse wurde im echten
  IVAO-Netzwerk wiederholt mit „Connection lost"/„Internal Server Error" disconnected - Verdacht auf zu
  viele Aurora-Befehle in zu kurzer Zeit. Untersuchung ergab: die Warteschlange existierte zwar bereits
  (`AuroraClient.js`, ein Befehl gleichzeitig „in flight"), aber **ohne jede Mindestpause** zwischen
  Antwort und nächstem Send - `AuroraSyncService._syncPositions()` fragt alle 2s (`positionIntervalMs`)
  `#TRPOS` für **jeden** bekannten Callsign nacheinander ab, bei viel EDDF-Verkehr ein echter Burst,
  begrenzt nur durch Auroras eigene Antwortzeit (auf einer lokalen Verbindung im Millisekundenbereich).
  Vier Korrekturen, alle direkt gegen den laufenden Mock-Server verifiziert (Skript misst reale
  Sende-Zeitstempel auf dem Socket, nicht nur Code-Review):
  - **Rate-Limiting**: neues `minSendIntervalMs` (Default 250ms → max. 4/s) in `_pump()` - eine
    verzögerte Selbst-Wiederholung statt eines sofortigen Sends, sobald die letzte Antwort jünger als
    die Mindestpause ist. Gemessen: vier reale Sends mit Lücken von 251-263ms statt praktisch 0ms.
  - **Input-Sanitization**: `send()` prüft jetzt **vor** dem Queuing (nicht erst beim Senden), ob
    irgendein Argument `undefined`/`null`/`NaN` ist, und lehnt in diesem Fall sofort mit klarer
    Fehlermeldung ab - vorher hätte `sanitizeField`s `String(value)` ein rohes `undefined` klaglos in
    den buchstäblichen Text `"undefined"` verwandelt und an die echte Aurora-Session gesendet. Bewusst
    **kein** Reject bei leerem String (`''`) - das kann ein legitimer Wert sein (z. B. ein Feld leeren).
    CRLF-Terminierung (`\r\n`) war bereits vorher korrekt, keine Änderung nötig.
  - **Socket-Singleton**: `_openSocket()` zerstört jetzt zwingend einen eventuell noch vorhandenen
    Socket (`removeAllListeners()` + `destroy()`), bevor ein neuer geöffnet wird - `connect()` räumt
    zusätzlich einen offenen Reconnect-Timer ab. Aktuell ruft nur `server.js` (einmalig beim Start)
    `connect()` auf, ein doppelter Verbindungsaufbau innerhalb eines Prozesses war also schon vorher
    nicht möglich - dies ist eine strukturelle Absicherung gegen jeden künftigen Aufrufer, nicht die
    Behebung eines aktuell beobachteten Aufrufs. Der plausiblere reale Kandidat für „Zombie"-Verbindungen
    bleibt eine verwaiste **Prozess**-Instanz (z. B. nodemons sehr breiter `*.*`-Watch, der bei jeder
    Dateiänderung neu startet) - das lässt sich nicht aus dem Code heraus lösen, nur durch sauberes
    Beenden alter Prozesse vor jedem Neustart.
  - **QDM-Isolation**: geprüft, kein Fix nötig - eine Suche nach jedem Aurora-Send-Aufruf im Backend
    ergab keinerlei Bezug zum QDM-Werkzeug. Distanz/Peilung sind seit „QDM/Anker-Werkzeug" oben reine
    Client-Mathematik über bereits ohnehin gesendete Live-Positionsdaten - das Feature erzeugt für sich
    genommen null zusätzlichen Aurora-Traffic.
- **Next ATC/COORD-Dropdowns: Background Polling statt Live-Abruf**: siehe „Next ATC / Transfer-Dropdown"
  oben für die Details - Öffnen von XFER/COORD/XFER-FILTER wartete vorher spürbar auf einen echten
  Aurora-Roundtrip; `server.js` pollt `#ATC`/`#ATCT` jetzt selbst alle `neighborAtcIntervalMs` (12s) im
  Hintergrund und pusht das Ergebnis per Socket.io (`neighborAtc:update`) an alle Clients, die es rein
  synchron aus `useAuroraSocket.js`s State lesen - kein `fetch()`/Ack-Callback mehr auf dem Klick-Pfad.
- **Next-ATC-Frequenzen strikt als `XXX.XXX` formatiert**: siehe „Next ATC / Transfer-Dropdown" oben -
  neuer `utils/frequency.formatFrequency()`, rein positionell (erste 3 Ziffern MHz, bis zu 3 weitere kHz,
  rechts mit Nullen aufgefüllt), da weder Aurora noch die Whazzup-API einen Dezimalpunkt im Rohwert
  garantieren. `WhazzupClient.js`s `atcSession.frequency`-Feld selbst gegen die offizielle Whazzup-v2-Doku
  gegengeprüft - bereits korrekt, der Bug lag im ungeprüften Rohdurchreichen (vor allem Auroras eigenem
  `#ATC`/`#ATCT`), nicht im Feldnamen.
- **Abgegebene Outbounds werden archiviert (Clean-Screen-Prinzip)**: siehe „Global Fallback List" oben -
  bei einem Outbound-XFER archiviert der Server (vorher patchte `FlightStrip.jsx`s `handleTransfer` das
  selbst); `InboundOutboundBoard.jsx` blendet archivierte Streifen aus beiden Spalten aus, die Global Fallback
  List zeigt sie weiterhin (mit „ARCHIVED"-Tag) samt „↩ REAKTIVIEREN"-Button zum Zurückholen. Stand dieser
  Runde waren Inbounds ausgenommen (interne Übergaben APP→TWR→GND sollten sichtbar bleiben) - seit 17.10. nicht
  mehr: XFER und RELEASE blenden jeden Streifen aus, siehe „Global Fallback List" oben.
- **Emergency-Push an XFER-Filter gekoppelt**: siehe „Notfall-Management" oben - „Notify Adjacent
  Sectors" ging vorher blind an den gesamten `neighborAtc`-Cache; `server.js`s
  `emergency:notifyAdjacent`-Handler schneidet die Empfängerliste jetzt mit der Stationsauswahl aus dem
  „⚙ XFER-FILTER"-Menü des sendenden Clients - eine dort ausgeblendete Station bekommt auch keinen
  Notfall-Push mehr.
- **Standalone .exe Release**: siehe „Standalone .exe Release" oben für die volle Geschichte - `npm run
  build:exe` baut eine einzelne `release/AuroraConnector.exe` (Doppelklick, kein Node.js/Terminal nötig)
  über `@yao-pkg/pkg` (die gepflegte Fortführung des archivierten `pkg`-Pakets). Backend serviert das
  Vite-Production-Build jetzt selbst (ein Port statt zwei), zeigt beim Start jede gefundene LAN-IP groß
  im Terminal. Größte Hürde: `pdf-parse`s ESM-only `pdfjs-dist`-Abhängigkeit lässt sich in keiner Form
  in pkgs Ausführungsumgebung laden (weder `require()` noch `import()` - direkt verifiziert) - gelöst,
  indem die vier EDDF-PDFs einmalig beim Release-Bau (nicht beim App-Start) geparst und als
  `chart-data.json` mitgeliefert werden, sodass `pdf-parse` zur Laufzeit der `.exe` nie geladen wird.

## Abgleich zwischen Lotsen (23.10.)

Aurora kennt außer dem Gate kein Label für Bodenstatus, und jeder Lotse hat sein eigenes Aurora und seinen eigenen Connector - ein
TAXI am einen Connector kam bei den anderen nie an (`strip:patchLocal` erreicht nur die iPads am **selben** Connector). Jetzt gibt es
einen Hub im Relay-Server (`backend/src/relay/hub.js`, WebSocket `/hub`), dem sich jeder Connector mit einem gemeinsamen Teamschlüssel
anschließt (`backend/src/sync.js`, Selbsttest `node backend/src/sync.js`).

- **Was abgeglichen wird** (feste Liste `SHARED_FIELDS`): `clearance`, `startup`, `pushback`, `pushbackDetail`, `taxi`, `taxiIntersection`,
  `lineup`, `takeoff`, `crossingPoint`, `crossingStatus`. Alles andere (Runway, Frequenz, Archiv, ...) bleibt lokal; der Hub verwirft jedes andere oder falsch typisierte Feld.
- **Wie**: Raum je Flughafen (`SYNC_AIRPORT`, Standard EDDF). Wer einen Knopf drückt, schickt das Feld an den Hub, der gibt es an alle anderen weiter
  (letzter Schreiber gewinnt, nach Ankunft im Hub). Wer später dazukommt oder die Verbindung verliert, bekommt beim Verbinden den ganzen Stand
  und schickt, was er offline geändert hat, danach nach. Ein empfangenes Feld wird nicht zurückgeschickt. Kennt der Connector das Flugzeug noch nicht
  (sein Aurora sieht es später), wartet der Wert und wird beim ersten Update des Streifens gesetzt.
- **Sitzungen auf dem Relay-Server** nutzen den Hub automatisch, sobald `HUB_KEY` (mindestens 16 Zeichen) in der `.env` des Servers steht.
- **Connector als exe** (Lotse mit eigenem Aurora ohne Relay): eine `.env` im Arbeitsordner der exe mit `SYNC_URL=wss://<domain>/hub` und
  `SYNC_KEY=<derselbe Schlüssel>` (optional `SYNC_AIRPORT`). Ohne diese Einträge ist der Abgleich aus - dann bleibt alles wie bisher.
- **Anzeige**: Einstellungen → Diagnose → „Abgleich mit anderen Lotsen" (aus / verbunden mit n weiteren / NICHT verbunden).
- **Grenzen**: Der Hub hält den Stand nur im Speicher (nach Neustart des Servers schickt jeder Connector seine nächsten Änderungen neu; bis dahin zeigen
  frische Verbindungen den alten Stand nicht), vergisst ein Rufzeichen nach 6 Stunden ohne Änderung und höchstens 3000 je Flughafen. Ein Teamschlüssel
  schützt nur vor Fremden, nicht vor Teammitgliedern. Mit zwei echten Connectors über den Relay-Container getestet gegen den Mock-Aurora, nicht gegen ein echtes Aurora.
