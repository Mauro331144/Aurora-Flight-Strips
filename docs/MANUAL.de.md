# Aurora Flight Strips - Handbuch (Deutsch)

Digitale Flugstreifen für IVAO-Lotsen auf dem iPad (oder in jedem Browser). Das Tool liest Verkehr, Flugpläne und Labels
aus deinem IVAO-Aurora-Client und lässt dich die Streifen per Touch bedienen: Flug übernehmen, Höhe, Geschwindigkeit,
Kurs und Wegpunkt setzen, an den nächsten Lotsen übergeben. Es ist ein inoffizielles Tool eines Dritten und steht in
keiner Verbindung zur IVAO. Nur für die Flugsimulation.

> Kontakt: Probleme `support@lineupandwait.de` - Wünsche für neue Funktionen `featurerequest@lineupandwait.de`
> Startseite (Download, Status): <https://aurora-flight-strips.duckdns.org> (mit `?lang=de` auf Deutsch)

**Hinweis zur Sprache:** Die Oberfläche startet auf Englisch. Umstellen: **MENU → VIEW → Language → Deutsch**; die Seite
lädt neu. Die Beschriftungen in diesem Handbuch sind die deutschen. Einzelne Knöpfe heißen in beiden Sprachen gleich
(`ASSUME`, `NEXT ATC`, `XFER`, `CLR LBL`, `EMERG`).

## 1. Was du brauchst

- Einen Windows-PC mit **IVAO Aurora** (dem ATC-Client).
- Ein iPad (Safari) oder einen aktuellen Browser mit Internet. Es muss nicht im selben Netz wie der PC sein.
- Beim ersten Mal etwa fünf Minuten.

## 2. Einrichten (Relay, empfohlen)

1. In Aurora **3rd Party Software Access** auf **YES** stellen (Aurora-Einstellungen, `F7 → Other`).
2. Auf dem PC <https://aurora-flight-strips.duckdns.org> öffnen, **AuroraAgent.exe herunterladen** wählen und starten.
3. Windows meldet evtl. „Der Computer wurde durch Windows geschützt“, weil die Datei nicht signiert ist. Wähle
   **Weitere Informationen → Trotzdem ausführen**. Wenn du sichergehen willst, dass es die richtige Datei ist, öffne auf
   der Startseite **Download prüfen** und vergleiche den SHA-256-Wert mit dem Ergebnis von `Get-FileHash .\AuroraAgent.exe`
   in der PowerShell.
4. Der Agent öffnet eine Seite mit einem **QR-Code**. Scanne ihn mit der iPad-Kamera und öffne den Link in Safari.
5. In Safari **Teilen → Zum Home-Bildschirm** wählen. Danach startet das Tool wie eine App.
6. Das Agent-Fenster offen lassen, solange du lotst.

**Der Link ist dein Zugang.** Wer ihn hat, steuert dein Aurora über das Tool. Gib ihn nicht weiter. Ist er bekannt
geworden, lösche die Datei, die im Agent-Fenster genannt wird, und starte den Agent neu: Du bekommst eine neue Adresse.

## 3. Das Board

- **Kopfzeile (immer sichtbar):** Uhrzeit, ATIS, Wind mit Gegen-/Seitenwind je Bahn, QNH, VMC/IMC (bzw. LVO) und die
  beiden Statuslichter **Server verbunden** und **Aurora verbunden**. Ist Aurora nicht verbunden, ist nichts auf dem
  Board live.
- **Position:** `Delivery`, `Apron`, `Tower`, `Approach` und darunter die Sitze deines Flughafens. Die Wahl gilt nur für
  dieses Gerät und bestimmt, welche Bedienelemente du nutzen darfst.
- **Betriebsrichtung:** Die Knöpfe (z. B. `RWY 26 / RWY 08`) gelten für alle am Flughafen. Schlägt die ATIS eine andere
  Richtung vor, bietet ein Knopf sie an. Umgeschaltet wird nie automatisch.
- **Listen:** `INBOUND` und `OUTBOUND` deines Flughafens sowie die `STANDBY QUEUE`. Mit dem Griff am Streifen
  umsortieren; die Reihenfolge sehen auch die anderen Lotsen.
- **Knöpfe:** `ONLINE STATIONS` (wer ist online), `XFER-FILTER` (an wen du übergeben darfst), `SOUNDS`, `DARK MODE`,
  `GLOBALE LISTE` (aller Verkehr in Reichweite), `NUR MEINE` (nur deine Flüge), `MENU` (Einstellungen).

## 4. Einen Streifen bedienen

- **ASSUME** übernimmt den Flug; erst danach sind die übrigen Felder bedienbar.
- **FL** öffnet eine runde Auswahl: Die Mitte nimmt eine Höhe per Ziffernblock, die sechs Segmente sind `Runway`, `Low`,
  `Mid`, `High 1`, `High 2` und `Top`. Die Höhe wird in das Label des Flugs in Aurora geschrieben.
- **SPD**: Voreinstellungen oder Ziffernblock, dann `OK`, oder mit `-` / `+` abschließen. **HDG**, **WPT** (mit
  Vorschlägen aus den Routen des Verkehrs in Reichweite) und **SQK** (fordert einen neuen Squawk an) funktionieren
  genauso.
- **NEXT ATC / XFER** übergibt den Flug, **→ QUEUE** legt ihn in die Standby-Queue, **CLR LBL** löscht die Labels, die das
  Tool geschrieben hat.
- **EMERG** markiert einen Notfall für alle.
- Flüge, die nicht deine sind, erscheinen abgeblendet. Warnungen und Töne: **MENU → WARNUNGEN & TON**.

Frankfurt (EDDF) hat zusätzliche Felder (Gate, Vorfeldbereich, Querungspunkte). Andere Flughäfen bekommen, was ihr
Profil enthält.

## 5. Einstellungen

**MENU** öffnet sieben Reiter: `ANSICHT`, `KOPFZEILE & FARBEN`, `SCHNELLWAHL`, `WARNUNGEN & TON`, `BEDIENUNG & TEAM`,
`FLUGHAFEN`, `DIAGNOSE`. Einstellungen gelten pro Gerät. Die **Sprache** stellst du unter `ANSICHT` um.

## 6. Ein anderer Flughafen

Frankfurt (EDDF) ist eingebaut. Für jeden anderen Flughafen:

1. **MENU → FLUGHAFEN**, ICAO-Code eintippen und **SUCHEN** wählen.
2. Das Tool sucht in dieser Reihenfolge: ein mitgeliefertes Profil, ein Profil, das schon jemand in der **gemeinsamen
   Bibliothek** geteilt hat, öffentliche Flughafendaten. Danach öffnet sich der Einrichtungsassistent.
3. Im Assistenten steht bei jedem Wert, woher er kommt: **AUTO** (aus öffentlichen Daten geholt) oder **PRÜFEN** (geholt
   oder geschätzt, bitte ansehen). Alles lässt sich ändern.
4. Schritte: **Flughafen**, **Bahnen**, **Stationen**, **Sitze** (diese vier sind Pflicht), dann **Bahn-Details**,
   **Durchstart**, **VFR**, **Rollen & Pushback**, **SID & STAR**, **Stände**. Die übrigen Schritte darfst du
   überspringen; das Profil gilt dann als unvollständig.
5. Die **Stände** lassen sich mit einem Klick aus OpenStreetMap holen (gesendet wird nur die Position des Flughafens).
   SID/STAR-Tabellen und Stände kannst du auch aus einer CSV- oder JSON-Datei einlesen.
6. **TEILEN, SPEICHERN UND NUTZEN** teilt den Flughafen mit allen (ein freiwilliger Name oder deine IVAO-VID wird als
   Urheber angezeigt); **SPEICHERN UND NUTZEN** behält ihn nur auf diesem Connector.

**Regeln der gemeinsamen Bibliothek.** Ein neuer Flughafen ist sofort live, als „Community, ungeprüft“ gekennzeichnet.
Einzelne Werte (ein SID-Name, ein Stand, eine Station) kann jeder ändern. Alles, was löscht oder umbaut (Bahnen,
Konfigurationen, Sitze, eine andere Position, mehr als 30 % geändert), und jede Änderung an einem geprüften Profil wartet
auf den Betreiber. Bis er entscheidet, siehst du deine eigene Fassung und alle anderen die bisherige. Frühere Fassungen
bleiben erhalten (20 Revisionen).

**Flughafen-Datei:** `ALS DATEI SPEICHERN` und `DATEI LADEN` geben einen Flughafen als Datei weiter. `ZURÜCK ZU EDDF`
kehrt zum eingebauten Frankfurt-Profil zurück.

## 7. Grenzen, die du kennen solltest

- Profile anderer Flughäfen sind **Community-Daten**, nicht geprüft. Kontrolliere Bahnen, Kurse und Stationen.
- Der Agent ist nicht signiert (Windows warnt beim ersten Start).
- Alles, was du auf dem Board tust, läuft über Aurora; lehnt Aurora einen Befehl ab, siehst du eine Fehlermeldung.
- Das Relay ist ein kleiner privater Server mit begrenzter Zahl gleichzeitiger Nutzer. Es gibt keinen Login: Der Link ist
  der Zugang.
- Kein offizielles IVAO-Produkt und nur für die Flugsimulation. Nie für echte Navigation verwenden.

## 8. Datenschutz in Kürze

Das Relay sieht deine IP-Adresse und die Aurora-Daten, die es weiterreicht (nur im Arbeitsspeicher, nicht gespeichert).
Einstellungs-Profile liegen unter einer zufälligen Sitzungs-Kennung auf dem Server. Der freiwillige Urheber-Name eines
geteilten Flughafens ist öffentlich. Einzelheiten: **Datenschutz** auf der Startseite (deutsch und englisch).

## 9. Wenn etwas nicht klappt

| Problem | Was du versuchen kannst |
|---|---|
| „Kein Aurora-Agent verbunden“ | AuroraAgent.exe auf dem PC starten; die Seite lädt sich alle 5 Sekunden neu. |
| Kopfzeile zeigt „Aurora nicht verbunden“ | In Aurora 3rd Party Software Access auf YES stellen; den Agent neu starten. |
| QR-Seite verloren | Im Agent-Fenster ENTER drücken, dann öffnet sie sich erneut. |
| Windows-Warnung | **Weitere Informationen → Trotzdem ausführen** (die Datei ist nicht signiert). |
| Falscher Flughafen nach dem Wechsel | **MENU → FLUGHAFEN → ZURÜCK ZU EDDF**, dann erneut suchen. |
