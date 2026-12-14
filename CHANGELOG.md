# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Frankfurt ist ein normales Flughafenprofil: Stände, SID-Tabelle, Frequenzen und die Gate-Vorlieben der Airlines stehen in `airports/EDDF.json` (neue optionale Profilfelder `gates`, `frequencies`, `procedures.sidTable[].flag/tier`). Die vier EDDF-PDFs, ihre Parser (`backend/src/pdf/`), `pdf-parse` und der Bauschritt `prebuild:chart-data` entfallen; die Gate-Ziehung (`backend/src/gates.js`) ist für alle Flughäfen dieselbe.
- Einrichtungsassistent: neue freiwillige Seite „Gates je Airline".
- Das Projekt ist Open Source (MIT).
- Neue Flughäfen: Die Standard-Sitzregeln erkennen IVAOs Rufzeichen für die Approach-Teile, `<ICAO>_A_APP` als Arrival und `<ICAO>_D_APP` als Departure (vorher nur `_ARR`/`_DEP`, die bleiben als Ausweichregel).

### Added
- Flughäfen weltweit: Was bisher fest für Frankfurt eingebaut war (Pisten und Betriebsrichtungen, Sitze, Stationspräfixe, Go-Around, VFR-Meldepunkte, Rollweg-Buchstaben, Pushback-Richtungen, Übergangshöhe, Missweisung, Seiten-/Rückenwind-Grenze) steht jetzt in einem **Flughafenprofil** (JSON, `schema: 1`; `airports/EDDF.json` ist das mitgelieferte). Der Connector liefert es unter `/airport.json`, die Oberfläche lädt es vor dem Start; `AIRPORT_FILE`, `AIRPORT_ICAO` und `AIRPORTS_DIR` steuern, welches gilt. Frankfurt verhält sich wie vorher (Regressionstest gegen Mock-Aurora: Pier-Auswahl, Gate-Ziehung aus den Charts, SID-Tabelle, Text-Makros mit Frequenzen).
- Neuer Reiter **FLUGHAFEN** und **Einrichtungsassistent** für jeden anderen Flughafen: ICAO eingeben → mitgelieferter Flughafen, sonst einer aus der gemeinsamen Bibliothek, sonst Autofill aus öffentlichen Daten (`ICAO_Runways.json`, OurAirports, `npm run fetch:runways`; Pistenrichtungen magnetisch). Zehn Seiten, vier davon Pflicht (Flughafen, Bahnen, Stationen, Sitze), der Rest überspringbar - das Profil gilt dann als „unvollständig“. Jeder Wert zeigt AUTO / CHECK / EDITED und ist überschreibbar; Entwurf im Browser, Import/Export als Datei, Banner beim ersten Start („Dieser Connector arbeitet für …“).
- Standplätze und Verfahren für andere Flughäfen: Standplätze aus **OpenStreetMap** holen (Overpass; drei öffentliche Server nacheinander mit je 8 s, `OVERPASS_URL` für einen eigenen; gesendet wird nur die Flughafenposition; Daten © OpenStreetMap-Mitwirkende, ODbL) oder als CSV/JSON importieren; SID-/STAR-Tabellen per Eingabe oder Datei. Gate-Ziehung und Stand-Erkennung arbeiten mit den Standplätzen des Profils, das Gate-Feld passt sich der Form der Standnamen an (Pier-Buchstabe in Frankfurt, sonst Nummer mit optionalem Buchstaben). Ohne SID-Tabelle gibt es keinen Vorschlag.
- **Gemeinsame Flughafen-Bibliothek** im Relay: Wer einen Flughafen eingerichtet hat, kann ihn mit allen teilen (optional mit Namen oder IVAO-VID); wer als Nächster denselben Flughafen braucht, übernimmt ihn. Neue Flughäfen sind sofort als „Community, ungeprüft“ da. Einzelne Werte zu ändern oder Standplätze hinzuzufügen gilt sofort; **Löschen, ein anderer Aufbau der Pisten/Konfigurationen/Sitze, ein anderer Ort, mehr als 30 % auf einmal und jede Änderung an mitgelieferten Profilen warten auf die Freigabe des Betreibers** - per E-Mail (Gmail mit App-Passwort, `SMTP_USER`/`SMTP_PASS`/`NOTIFY_TO`/`PUBLIC_URL`) mit Link auf eine Prüfseite (Freigeben/Ablehnen, 30 Tage). Bis zur Entscheidung sieht der Einreicher seine Fassung, alle anderen die bisherige. Verlauf: 20 Revisionen je Flughafen; Grenzen je Internet-Adresse 20 Änderungen/Stunde und 5 neue Flughäfen/Tag (`LIBRARY_MAX_PER_HOUR`), höchstens 2000 Flughäfen. Mit Ende-zu-Ende-Test geprüft (echte Prozesse: Relay mit Bibliothek und einem Test-Mailserver, dazu ein Connector); die E-Mail über das echte Gmail und der neue Relay-Stand auf dem Server noch nicht.
- **Sprache der Oberfläche**: Englisch ist die Voreinstellung, Deutsch wählbar (ANSICHT → Sprache, die Seite lädt neu). Die englischen Texte stehen im Code (`t('…')`), das Wörterbuch `frontend/src/i18n/de.js` hat die deutschen; `i18n.check.mjs` stellt sicher, dass jeder Text eine deutsche Fassung hat. Datums- und Zahlenformate folgen der gewählten Sprache. Relay-Seiten, Impressum, Datenschutz und die Freigabe-Mail bleiben deutsch.
- Relay-Startseite: Kontaktadressen für Probleme (`support@lineupandwait.de`) und Feature-Wünsche (`featurerequest@lineupandwait.de`).
- Relay-Startseite: Hinweis, was bei der Windows-Warnung „Der Computer wurde durch Windows geschützt“ zu tun ist (die Exe ist nicht signiert), und - eingeklappt unter „Für Fortgeschrittene“ - die SHA-256-Prüfsumme der angebotenen AuroraAgent.exe samt PowerShell-Hinweis (`Get-FileHash`). Die Prüfsumme wird beim Ersetzen der Datei neu berechnet, nicht bei jedem Aufruf.
- Abgleich zwischen Lotsen: IFR CLR, STARTUP, PUSH (mit Detail), TAXI (mit Intersection), LINEUP und TO werden zwischen den Connectors verschiedener Lotsen abgeglichen (vorher nur zwischen iPads am selben Connector). Hub im Relay-Server (`HUB_KEY`), Connector als exe schließt sich mit `SYNC_URL`/`SYNC_KEY` an; Anzeige in der Diagnose. Mit zwei Connectors gegen Mock-Aurora getestet.
- Intersection für den Start: Ein zweiter Tipp auf ein erteiltes TAXI öffnet eine Auswahl mit den Rollwegbuchstaben M, R, L, S, W und bis zu zwei Ziffern (z. B. S2, W10). Der Knopf zeigt dann „TAXI S2". Die Angabe geht an alle iPads am selben Connector; zwischen getrennten Connectors (Lotsen mit je eigenem Aurora) wird sie noch nicht übertragen - das gilt für alle Bodenstatus-Knöpfe. „Taxi zurück" in der Auswahl nimmt die Freigabe zurück (vorher tat das der zweite Tipp).
- VMC/IMC-Anzeige in der Kopfzeile: VMC bei Sicht ab 5000 m und ohne BKN/OVC unter 015, sonst IMC (CAVOK = VMC).
- LVO-Hinweis „Low Visibility Operations anwenden" bei BKN001/OVC001, RVR bis einschließlich 600 m, VV/// oder CAT II/III im METAR (der bisherige LVP-Streifen). Nur das aktuelle Wetter zählt, ein TEMPO/BECMG-Trend schaltet ihn nicht ein.
- Relay: das Tool als Webseite für mehrere Lotsen. Jeder startet nur die `AuroraAgent.exe` am PC mit seinem Aurora, scannt den angezeigten QR-Code mit dem iPad und hat seine eigene, feste Adresse - ohne Router-Einstellung, IP oder Firewall-Frage, auch wenn das iPad in einem anderen Netz ist. Auf dem Server läuft für jeden Agent ein eigener Prozess des Connectors. Der Agent gibt an Aurora nur die Befehle weiter, die das Tool braucht, und behält seine Adresse auch bei einer neuen Version (Schlüssel in `%APPDATA%AuroraAgent`). Höchstens 5 Agents je Internet-Adresse, Impressum und Datenschutz über eigene Seiten, Logs rotieren. Betrieb per Docker mit HTTPS (Caddy); `npm run pack:relay` packt ein Server-Paket (Image als Datei, Compose, Anleitung `deploy/ANLEITUNG.md`), `npm run build:agent -- https://<domain>` baut den Agent, auf Wunsch signiert. Mit Docker getestet (Container, Caddy auf `https://localhost`, Neustart, Server-Paket) gegen den Mock-Aurora; die echte Domain, ein echtes Aurora und das iPad noch nicht.
- Die AIRAC-Dateinamen stehen nur noch in `backend/src/config.js` (vorher an drei Stellen).
- Der Connector beendet sich bei SIGTERM sofort und lässt sich per `SERVER_HOST` auf eine Adresse binden.

### Fixed
- VFR-Meldepunkt in der SID-Auswahl: Lässt das Flughafenprofil die VFR-Obergrenze offen (`vfr.clearedAltitude` leer), wird nur der Punkt gesetzt und kein Höhenbefehl mit leerem Wert an Aurora geschickt.
- Die Beschriftung des Flugflächen-Kreises „FL400–660 · 20er“ war deutsch und ist jetzt übersetzbar („step 20“ / „Schritt 20“).
- Go-Around-Nachricht: Reihenfolge Sektor der Piste (N/S) → Arrival (`EDDF_A_APP`, neues Profilfeld `goAround.arrival`) → Gesamt-Approach → Center. Wer selbst an dieser Stelle sitzt, bekommt und sendet nichts weiter (vorher ging die Nachricht von EDDF_APP an EDGG_N_CTR). Ein Nord- oder Süd-Approach meldet nie an Center. `EDDF_A_APP` wird beim Anmelden als Arrival erkannt (vorher als Approach Gesamt).
- REQ CROSS und Querungspunkt sind auch bedienbar, wenn der Apron den Flieger nicht assumed hat (der Tower hat ihn ja noch); beide Felder gehen mit dem Abgleich zwischen Lotsen auch an andere Connectors.
- Go Around: Wurde die Anflugfreigabe über CLRD APP erteilt, ohne das RWY-Feld zu füllen, trug der Knopf keinen Wegpunkt ein (der Anflug-Text, z. B. „ILSY25R", blieb im Feld stehen). Jetzt gilt die Piste aus diesem Text, wenn das RWY-Feld leer ist. Das gilt auch für den Sektor, der benachrichtigt wird.
- Die Nachricht des Go-Around-Knopfs lautet „DLH123 going around" statt in Großbuchstaben.
- Wer einen Flieger gerade hat, wird zuverlässiger erkannt: Das eigene Rufzeichen (`#CONN`) wird so lange erfragt, bis Aurora antwortet (vorher gab es nur einen Versuch pro Verbindung, ein Timeout beim Start ließ es bis zum nächsten Neustart unbekannt), danach jede Minute geprüft. Stationsnamen werden einheitlich in Großbuchstaben verglichen.
- Rückübergaben kommen schneller und zuverlässiger zurück auf die Liste: Flieger, die an diese Station übergeben werden, fragt der Connector in jedem Durchlauf ab (vorher nur in der Rotation der „ruhenden" Flieger), die Rotation wächst mit der Zahl ruhender Flieger (bis 15 je Durchlauf), ein mit dem ✕ ausgeblendeter Streifen wird wie ein abgegebener beobachtet, und die Beobachtungszeit nach dem Abgeben beträgt eine Stunde statt zehn Minuten.
- Windkomponenten (Gegen-/Rückenwind, Seitenwind): Die Pistenrichtungen im Profil sind magnetisch (Bahn 25 = 246°), der METAR-Wind ist wahr - beides wurde ohne Umrechnung verglichen und lag um die Missweisung (Frankfurt 3,6°) daneben. Jetzt wird die Bahn mit der Missweisung des Profils auf wahr umgerechnet, die Anzeige bleibt bei 246°. Beispiele: 16 kt aus 360 sind auf Bahn 18 15,97 kt Rückenwind und 1,0 kt Seitenwind von rechts (vorher 16,0 und 0); 8 kt aus 270 haben auf Bahn 18 0,5 kt Gegenwind (vorher 0). Der Autofill für neue Flughäfen liefert ebenfalls magnetische Pistenrichtungen.

### Changed
- Alle Oberflächentexte haben jetzt eine englische Quelle und eine deutsche Fassung im Wörterbuch (rund 690 Texte). Dazu gehören die Namen der Zielflughäfen im Tooltip („Munich“, deutsch „München“; Ländernamen in der gewählten Sprache), die Fehlermeldungen des Connectors (Profile, Gate-Ziehung, Labels) und das Start-Banner des Connectors (englisch). Die Namen der Piloten-Absichten und der Standby-Gründe („Other“) stehen jetzt englisch im Code und deutsch im Wörterbuch.
- Die Standard-Text-Makros tragen die Frankfurter Frequenzen (`CONTACT TOWER 119.900` …) nur noch, wenn der Connector für EDDF läuft; an anderen Flughäfen starten sie ohne Frequenzen, damit kein Pilot eine falsche bekommt. Schon gespeicherte Makros bleiben, wie sie sind (STANDARD im Reiter SCHNELLWAHL setzt sie zurück).
- Der LVP-Streifen heißt „LVO“ und löst jetzt auch bei RVR genau 600 m und bei BKN/OVC001 aus (vorher nur unter 600 m). Behoben: `VV///` löste vor einem Leerzeichen nie aus, RVR-Angaben mit Vorsatz (`M0050`) wurden nicht gelesen.
- Die Oberfläche benutzt relative Pfade, damit sie unter `/` (Exe) und unter `/s/<sitzung>/` (Relay) gleich läuft. Für den Betrieb mit der Exe ändert sich nichts.
- Light Mode mit neuem Farbkonzept nach Radix Colors (MIT): graue Seite, weiße Streifen, helle Schaltflächen, vollfarbige Auswahlfelder (gewählter Reiter, BR 25) mit schwarzem Text, Texte und Linien der Akzentfarben so dunkel, dass sie die Kontrastempfehlung WCAG AA (4,5:1) erreichen. Vorher fielen im Light Mode 95 von 189 geprüften Textstellen darunter (graue Flächen aus durchscheinendem Schwarz machten Cyan, Amber und Rot matt), jetzt 6, übrig sind bewusst blasse Texte wie das deaktivierte XFER. Notfall, Warnungen und Squawk-Abweichung sind hell blasse Tönungen mit dunklem Text statt dunkler Kästen. „Hoher Kontrast“ und „Farbenblind-sicher“ sind für den Light Mode neu abgestimmt. Der Dark Mode ist unverändert (19 Ansichten Element für Element verglichen).

## [0.0.7] - 2026-10-20

### Added
- Profil auf dem PC (Bedienung & Team): Die Einstellungen eines iPads werden unter einem Namen auf dem Connector-PC gesichert (`aurora-connector-profiles.json` neben der Exe, bleibt beim Exe-Tausch erhalten) und zwei Sekunden nach jeder Änderung automatisch nachgezogen. Auf einem neuen iPad oder nach dem Löschen der Web-App reicht ein Tipp auf „LADEN“. Ein bloß eingetippter Name sichert nichts, eine frisch installierte App überschreibt das gespeicherte Profil also nicht. Das Speichern als Datei bleibt daneben möglich.
- Höhenwarnung: 1000 ft bevor ein Flieger seine freigegebene Höhe erreicht (steigend oder sinkend), blinkt das Altitude-Feld fünfmal gelb. Nur bei Fliegern, die du übernommen hast, und einmal je Annäherung.
- Gelandete Inbounds räumen ihre Labels selbst: Ist ein von dir übernommener Inbound am Boden und langsamer als 50 kt, werden Speed-, Altitude- und Waypoint-Feld automatisch gelöscht - einmal pro Landung.
- Gate-Sync über Aurora: Gezogene und manuell gesetzte Gates werden per `#LBGTE` an Aurora gesendet. Ein von Aurora gemeldetes Gate (anderer Controller, Aurora selbst, Neustart des Connectors) wird übernommen, ein dort gelöschtes Gate wird auch im Tool gelöscht. Verweigert Aurora das Label, bleibt das Gate lokal und eine Meldung erscheint. Das Gate-Feld ist damit nicht mehr nur eine lokale Notiz; ein aus Aurora übernommenes Gate zeigt „Aus Aurora übernommen“ als Tooltip. Gegen ein echtes Aurora noch nicht geprüft.
- Approach- und Departure-Sitze sehen die TO-Freigabe des Towers read-only, sobald sie erteilt ist (LINEUP erscheint dort nicht). Bei unbesetztem Tower übernehmen sie die Knöpfe selbst.
- Windkomponenten in der Kopfzeile: Gegen-/Rückenwind und Seitenwind aus dem METAR für die aktive Betriebsrichtung (Pisten 25: 246°, Pisten 07: 066°) und für Bahn 18 (180°), Böen in Klammern. Rückenwind auf Bahn 18 ist ab 10,0 kt gelb und ab 15,0 kt rot. Ab 15,0 kt warnt die Titelleiste, und der SID-Vorschlag stellt die SIDs von Bahn 18 hinter die Alternative der Centerbahn (25C/07C). Der Schalter „Windkomponenten“ (Kopfzeile & Farben) blendet die Werte aus; die Warnung bleibt immer.

### Changed
- Der ATIS-Hinweis „ATIS meldet BR07 – übernehmen?“ steht jetzt als Knopf „ATIS: BR 07 ▸“ in der immer sichtbaren Kopfzeile (vorher nur im aufgeklappten Menü). Die Windkomponenten folgen dem Knopf BR 25/BR 07; nach einem Neustart steht der Connector wieder auf BR 25, die ATIS-Abweichung ist jetzt sofort zu sehen.
- Der Titel „AURORA · EDDF“ ist aus der Kopfzeile entfernt: Wetter, Windkomponenten und die Server-/Aurora-Anzeigen stehen auf einer 13"-iPad-Breite in einer Zeile. Bei starken Böen oder der Rückenwind-Warnung für Bahn 18 bricht die Leiste weiterhin um.
- Bei Inbounds am Boden verschwinden die Felder RWY und APP (die Vorauswahl für CLRD APP); in der Luft sind sie wieder da.
- Übergebene (XFER) und released Inbounds verschwinden wie Outbounds sofort aus der Liste. Zurück kommen sie durch Rückübergabe an diese Station oder über REAKTIVIEREN in der Globalen Liste.
- Die SID-Auswahl trägt die Piste automatisch ins RWY-Feld ein: die Centerbahn (25C/07C), wenn die SID für zwei Pisten gilt, sonst die Piste ihrer Chart-Spalte, 18 für SIDs der Bahn 18. Steht der Streifen schon auf 18, bleiben die Centerbahn-SIDs in der Liste.
- Sobald ein Abflug in der Luft ist (Höhe über Feldhöhe 361 ft plus 100 ft), verschwinden IFR CLR, STARTUP, PUSH, TAXI und LINEUP/TO.

### Fixed
- Zielflughafen-Decoder bei Outbounds: Codes, die die kleine deutsche Liste nicht kennt, zeigen nicht mehr „Unknown Airport“, sondern Ort und Land aus der OurAirports-Datenbank (~19.800 Flughäfen, `ICAO_Airports.json`, erneuerbar mit `npm run fetch:airports`), z. B. „GCLP - Gran Canaria Island (Spanien)“. Die deutschen Namen („EDDM - München“) haben weiter Vorrang; „Unknown Airport“ bleibt nur für Codes, die auch dort fehlen.
- SID-Vorschlag: Beginnt die Route mit „DCT“, gilt der erste echte Wegpunkt danach (auch bei mehreren DCT oder einer vorangestellten Geschwindigkeits-/Höhengruppe).
- Die Titelleiste verschwand als Web-App auf dem iPad teilweise hinter der Statusleiste (Uhrzeit, Akku). Der Abstand oben beträgt jetzt mindestens 48 px (die durchscheinende Leiste des iPads deckt etwa 40-48 px ab, obwohl iOS 32 px meldet), wird als fertiger Pixelwert gesetzt und gilt auch für QDM-Banner und Einstellungs-Menü; die App wird auch über die Display-Mode-Abfrage erkannt. Neu dafür: die Einstellung „Mindestabstand oben“ (Ansicht, bis 96 px, in der iPad-App als erster Abschnitt) und die Diagnose-Zeile „Anzeige“; die Maße des Geräts lassen sich am Connector abrufen (`/api/displays`). Auf einem echten iPad noch nicht bestätigt.

## [0.0.6] - 2026-10-17

### Added
- Go-Around-Makro im Inbound-Streifen: setzt die Höhe 050 und den pistenabhängigen Wegpunkt (25L `CHA`, 25R `MEFTO`, 07R `FKS`, 07L `TAU`, 25C/07C `RWY TRACK`) in Tool und Aurora und meldet „GOING AROUND“ an den zuständigen Sektor (N-/S-APP, sonst EDDF_APP, sonst EDGG-Fallback).
- Standalone-Windows-Build über `npm run build:exe` (`@yao-pkg/pkg`): `release/AuroraConnector.exe` läuft ohne Node.js-Installation.
- Einstellungs-Menü mit den Reitern Ansicht, Kopfzeile & Farben, Schnellwahl, Warnungen & Ton, Bedienung, Team und Diagnose. Die Einstellungen gelten pro Gerät; Profile lassen sich exportieren und importieren.
- Squawk-Warnung vor PUSH, TAXI, LINEUP und TO, wenn der Squawk nicht dem zugewiesenen entspricht. Der Squawk wird vorher frisch aus Aurora gelesen.
- TO-Freigabe (Take-off) im bestehenden LINEUP-Schalter, mit Bestätigung.
- ATIS-Kennbuchstabe links neben dem Wind in der Kopfzeile.
- Funkrufzeichen aus der FAA-Liste, ergänzt um 12 Codes aus der Wikipedia-Liste.
- Taxi-Out-Stände (37 Stände, z. B. V134–V136, V151–V178, A1, B10, C2, F232A, F233A, V701): der PUSH-Schritt entfällt dort.
- Abflugzeit (EOBT) im Flugplan.
- Heading-Auswahl „PRESENT HEADING“ schreibt „PH“ ins Wegpunkt-Feld.
- Gate-Zusatzbuchstabe A oder B bei der manuellen Gate-Eingabe (z. B. A66A).
- Wiederholton bis zur Quittierung für Notfall, Koordination und Baylist (einstellbar).
- Diagnose-Reiter mit dem Alter der letzten Antwort je Quelle und dem Build-Zeitpunkt der Oberfläche.
- Streifen kehren von selbst aufs Board zurück, wenn sie an diese Station zurückgegeben oder erneut übernommen werden.

### Changed
- Drag & Drop der Streifen ist durch vier Sortier-Pfeile je Streifen ersetzt (ganz nach oben, eine Position nach oben, eine nach unten, ganz nach unten).
- Backend in Themenordner gegliedert: `aurora/`, `ivao/`, `pdf/`, `strips/`.
- Höhe und Geschwindigkeit kommen bevorzugt aus Aurora; der IVAO-Tracker ist nur noch Rückfall.
- METAR-Abfrage alle 60 Sekunden (vorher 180 Sekunden).
- Globale Liste: REAKTIVIEREN für jeden Streifen, den das Board nicht zeigt (z. B. Inbound außerhalb des Zeitfensters, Flugplan ohne EDDF-Bezug).
- Abgabe und Release laufen als geordnete Abfolge auf dem Server: Der Streifen verschwindet sofort, die Labels werden gelöscht, dann folgt der Release. Verweigert Aurora den Release, kommt der Streifen mit Fehlermeldung zurück.
- Fehlermeldungen bleiben 12 Sekunden sichtbar und lassen sich antippen.
- Das Gate-Feld bleibt bei nicht übernommenen Streifen bedienbar (lokale Notiz, nichts davon geht an Aurora).
- Apron-Sitze (Gesamt, East, West) sehen alle Flüge; nichts wird nach Stand oder Apron-Bereich gefiltert oder gruppiert.
- Der PUSH-Schalter zeigt die gewählte BAA mit Facing direkt an (z. B. „BAA3 S“).
- LAPP steht wieder im RUNWAY-Menü und wird als APP (-1) gesendet.
- Die eigene Station wird nicht mehr als Transfer-Ziel angeboten.
- Der CLRD-APP-Schalter hat einen dezenteren Glow.

### Removed
- `@hello-pangea/dnd` (Drag & Drop).
- `SquawkWarningModal.jsx`; die Warnung läuft über den gemeinsamen Dialog `ClearanceGuardModal`.
- Separates BAA-Textfeld im Flugstreifen.
- Sortieroption „Apron-Bereich“ (Gruppierung nach Stand).

### Fixed
- Abfragen (`#TR`, METAR, Baylist, `#ATC`) stapeln sich nicht mehr hinter dem Positions-Sweep: Eine Schleife überspringt ihren Takt, solange die vorige Anfrage läuft. `isBusy()` meint jetzt einen echten Rückstau.
- Leere Baylist (`@BAY;No data in bay`) wird als leere Liste beantwortet, statt in den 8-Sekunden-Timeout zu laufen und die Befehlsqueue zu blockieren.
- Flug taucht nicht automatisch auf: unvollständige Flugpläne werden nachgeladen (alle 20 Sekunden, bis sie vollständig sind; danach alle 5 Minuten).
- Release: Der Streifen bleibt nach dem Release ausgeblendet und kommt nicht mehr unassumed zurück.
- Gate ziehen und manuell setzen: Fehler erscheinen als Meldung, statt stillschweigend zu scheitern.
- Funkrufzeichen: TUI wird als „TUI JET“ statt „TUI fly“ dekodiert.
- Flugflächen-Auswahl: Die Obermenüs nennen die Stufen, die sie tatsächlich enthalten (TOP mit Schrittweite 20).

## [0.0.5] - 2026-10-07

### Added
- AIRAC 2610: SID-, STAR- und Initial-Climb-Daten stammen aus `QV_EDDF_AIRAC2610.pdf`. Gateliste (AIRAC 2606) und APP-Quickview (AIRAC 2513) bleiben unverändert.
- Initial Climb wird aus der Farbe der SID-Zelle übernommen (weiß 4000 ft, blau 5000 ft, gelb FL070) und beim Wählen der SID in das Höhenfeld eingetragen.
- Super-Heavy-Gate-Priorisierung: A380 und andere Flugzeuge der Wirbelschleppen-Kategorie J bekommen bevorzugt einen Stand, der für Super Heavies vorgesehen ist.
- VFR-Meldepunkte N, L, R1 und S ersetzen SID/STAR bei VFR-Streifen; ein VFR-Intentionsfeld hält die Absicht des Piloten fest.
- Nordwestbahn (07L/25R): Landungen von VFR-Verkehr sowie der Typen A388, B74x, DC10, MD11 und L101 sind gesperrt; Abflüge dürfen 07L/25R nicht nutzen.

### Changed
- SID-Vorschläge kommen aus den Chart-Zellen der gewählten Piste plus Piste 18 und sind nach der Chart-Legende sortiert (reservierte Designatoren zuletzt).

### Removed
- Handgepflegte SID-Fallback-Tabelle mit Platzhalter-Zählern.
- Annahme „eine Initial-Climb-Höhe je Pistengruppe“; die Höhe hängt an der SID-Zelle.

### Fixed
- Die Flugregel wird aus dem ersten Buchstaben von Feld 8 gelesen und ist nur I, V, Y oder Z; die Flugart wird nicht mehr als Flugregel angezeigt.
- SID-Designatoren wurden gekürzt (MARUN → MARU3W); jetzt vollständig (z. B. ANEKI2L).

## [0.0.4] - 2026-09-24

### Added
- SID- und STAR-Logik: Vorschläge je Piste, Piste 18 immer zusätzlich, STAR-Einstiegspunkte.
- Gate-Zuweisung aus der Gateliste (`GL_EDDF_AIRAC2606.pdf`), passend zu Airline und Schengen-Status; manuelles Gate-Overlay ohne Bildschirmtastatur.
- Drag & Drop der Streifen mit `@hello-pangea/dnd`.
- PWA: Manifest „Aurora ATC“, Icons und Service Worker mit automatischer Aktualisierung.
- Zielflughafen-Decoder: antippbarer ICAO-Code im Outbound-Streifen mit Hinweis zum Ziel.
- Geschwindigkeitseingabe mit Presets (300, 280, 250, 220, 200, 180, 170), Zusatz „+“ bzw. „−“ (z. B. `250-`) und VAPP-Markierung.
- Befehlsqueue zu Aurora: genau ein Befehl in Flug, Mindestabstand 250 ms (höchstens vier Befehle pro Sekunde).
- REAKTIVIEREN in der Globalen Liste für abgegebene Streifen.
- Einklappbare Streifen mit ✕ zum Ausblenden; CLR LBL löscht Höhe, Geschwindigkeit und Wegpunkt, auch in Aurora.
- XFER-Filter zur Auswahl der sichtbaren Nachbarstationen.
- Eigener Arbeitsplatz wird über `#CONN` erkannt; Callsigns unbekannter Airlines werden aus den Bemerkungen (`CS/NAME`) gelesen.
- BAA-Auswahl als große Schalter (BAA1–BAA7) und VFR-Sprachumschalter am Streifen.

### Changed
- Oberfläche nach dem Vorbild von iCAS: minimalistisch, touch-optimiert, als iOS-Standalone-App nutzbar (20.09.).
- Streifen als kompaktes, zweizeiliges Layout ohne horizontales Scrollen.
- Route erscheint nur noch im Flugplan-Overlay; Ground Speed steht im Geschwindigkeitsfeld.
- Transfer-Timeout 8 Sekunden (Aurora-Latenz).
- Gate-Gewichtung: Terminal-Gates vor Vorfeld-Positionen; ein reiner Pier-Buchstabe wird zu einem echten Stand aufgelöst.
- Streifen werden nur neu gezeichnet, wenn sich ihre Daten ändern (`React.memo`); große Dateien aufgeteilt.

### Removed
- `@dnd-kit/react` (ersetzt durch `@hello-pangea/dnd`).
- Route im Streifen.
- Gate-Anzeige im Outbound-Streifen.
- FL010 im LOW-Menü; LAPP als #LBALT-Textwert.
- Ungenutzte Datei `StripBoard.jsx`.

### Fixed
- Positions-Sweeps überlappen sich nicht mehr.
- Aurora-Fehler für einen abgemeldeten Flieger (`@ERR`) entfernen den Streifen nur lokal.
- `#LBALT` sendet nur gültige Werte (Höhe, −1 APP, −2 LND, −3 GA); T&G wird als GA gesendet.
- SID-Endziffern: „ANEKI2L“ wird als „ANEKI“ erkannt.
- Nachbarstationen: Frequenz aus `#ATC` statt aus der Transferliste, im Format XXX.XXX.
- Popover erscheinen über anderen Streifen (Portal).
- Kopfzeile im iPad-Standalone-Modus bleibt unter der Statusleiste (Safe Area, 19.09.).

## [0.0.3] - 2026-09-13

### Added
- Baylist-Koordination (Rolle Approach) über `#BAY`: Anfragen, Antworten und Ping-Ton.
- LVP-Modus aus dem METAR (RVR unter 600 m, VV///, CAT II/III).
- Audio-Warnungen für Notfall, Koordination (REQ CROSS), Baylist und Transfer.
- Notfall-Management mit Alarmbox und Benachrichtigung benachbarter Stationen.
- QDM-Werkzeug: Distanz in NM und magnetischer Kurs zwischen zwei Flugzeugen, live aktualisiert.
- Betriebsrichtungs-Vorschlag aus dem ATIS (IVAO-Tracker); er wird nicht automatisch übernommen.
- Standby Queue für Streifen.
- Mock-Aurora-Simulator (`npm run mock:aurora`) zum Testen ohne laufendes Aurora.

### Fixed
- Backend-Absturz beim Einlesen der APP-Quickview (`QV_EDDF_APP_AIRAC2513.pdf`); die Datei wird jetzt als Text gelesen.

## [0.0.2] - 2026-09-12

### Added
- Aurora-Befehle für die Flugstreifen: Verkehrsliste (`#TR`), Flugplan (`#FP`), Position (`#TRPOS`), Squawk-Anforderung (`#TRSQK`), Übernahme, Abgabe und Transfer (`#TRAS`, `#TRRE`, `#TRTR`).
- Getrennte Inbound- und Outbound-Liste.
- Streifenfelder: Flugflächen-Auswahl, Geschwindigkeit, Wegpunkt mit Vorschlägen aus den Aurora-Routen, Squawk-Anforderung, Transfer-Dropdown für die nächste Station.
- Flugplan-Quick-View als Overlay.
- Kopfzeile mit ATC-Position und Betriebsrichtung (25/07).
- Rollenbasierte Freigaben nach Arbeitsplatz (Delivery, Apron, Tower, Approach).
- Querungspunkte der Centerbahn je Betriebsrichtung.
- Pushback mit Brake-Away-Areas.
- Anbindung an die IVAO-Tracker-API (Whazzup) für die Nachbarstationen.

## [0.0.1] - 2026-09-11

### Added
- Projektgerüst: Backend mit Node.js, Express und Socket.io; Frontend mit React, Vite und Tailwind CSS für die Bedienung am iPad im Querformat.
- TCP-Anbindung an Aurora (Port 1130) mit CRLF-Zeilenende; jede Antwort wird dem auslösenden Befehl zugeordnet.
- Erste Flugstreifen-Oberfläche (Grundlayout, noch ohne iCAS-Design).
- Streifen-Datenhaltung im Backend und Übertragung an alle verbundenen Geräte per Socket.io.
