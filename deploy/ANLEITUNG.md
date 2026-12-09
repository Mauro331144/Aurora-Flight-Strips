# Aurora Relay – Server einrichten

Dieser Ordner ist alles, was der Server braucht. Er enthält das fertige Programm als Docker-Image
(`aurora-relay.tar.gz`), den Bauplan (`docker-compose.yml`), die HTTPS-Einstellung (`deploy/Caddyfile`),
Vorlagen für Impressum und Datenschutz (`legal/`) und den Ordner für die Agent-Exe (`download/`).
Quelltext, PDFs und Node.js braucht der Server nicht.

## Voraussetzungen

- Ein Linux-Server (Ubuntu 24.04 oder Debian 12), **x86_64**, mindestens 2 GB RAM (40 Sitzungen: 4 GB),
  Standort Deutschland.
- Eine Domain oder Subdomain, z. B. `strips.example.de`, mit einem DNS-Eintrag (A, bei IPv6 auch AAAA)
  auf die IP des Servers.
- Ports **80 und 443** sind am Server offen (Firewall des Anbieters). Port 80 braucht Caddy für das Zertifikat.

## Erstes Einrichten

1. **Docker installieren** – Anleitung des Herstellers: https://docs.docker.com/engine/install/ubuntu/
   (Debian: …/install/debian/). Prüfen: `docker compose version`.
2. **Ordner hochladen**, z. B. mit WinSCP oder in PowerShell:
   `scp -r relay-deploy root@SERVER-IP:/opt/aurora-relay`
3. **Auf dem Server** (per SSH):
   ```
   cd /opt/aurora-relay
   docker load -i aurora-relay.tar.gz
   cp .env.example .env
   nano .env                        # DOMAIN=strips.example.de eintragen, HUB_KEY=<openssl rand -hex 16>
   cp legal/impressum.html.example legal/impressum.html        # ausfüllen
   cp legal/datenschutz.html.example legal/datenschutz.html    # ausfüllen
   docker compose up -d
   ```
4. **Prüfen**: `https://DOMAIN` zeigt die Startseite mit Impressum und Datenschutz unten.
   `docker compose ps` zeigt `relay` als `healthy`. Das Zertifikat holt Caddy beim ersten Aufruf selbst
   (dauert ein paar Sekunden).
5. **Agent bereitstellen**: auf dem Windows-PC im Projekt `npm run build:agent -- https://DOMAIN`, dann
   `release/AuroraAgent.exe` auf den Server nach `/opt/aurora-relay/download/` kopieren. Kein Neustart nötig –
   die Startseite bietet ihn sofort zum Download an.
6. **Selbst testen**: Agent auf deinem Aurora-PC starten, QR-Code mit dem iPad scannen, ein paar Aktionen.

## Automatische Updates über GitHub (empfohlen)

Bei jedem Push auf `main` baut GitHub das Image (`.github/workflows/docker.yml`) und legt es privat unter
`ghcr.io/mauro331144/aurora-flight-strips:latest` ab. Der Server holt es sich nachts selbst.

1. Auf GitHub ein Token anlegen: Settings → Developer settings → Personal access tokens → Tokens (classic),
   nur Recht **`read:packages`**.
2. Auf dem Server einmal anmelden: `docker login ghcr.io -u Mauro331144` (als Passwort das Token).
3. Statt `docker load …` beim Einrichten: `docker compose pull && docker compose up -d`.
4. Nächtliches Update um 5 Uhr: `chmod +x deploy/update.sh`, dann `crontab -e` und diese Zeile eintragen:
   `0 5 * * * /opt/aurora-relay/deploy/update.sh >> /opt/aurora-relay/update.log 2>&1`
   Nur wenn es ein neues Image gibt, wird neu gestartet (laufende Sitzungen starten dabei neu).
   Sofort aktualisieren: `deploy/update.sh` von Hand ausführen.

Die Image-Datei (`aurora-relay.tar.gz`, `npm run pack:relay`) bleibt der Weg ohne GitHub.

## Alltag

| Aufgabe | Befehl (im Ordner `/opt/aurora-relay`) |
|---|---|
| Läuft alles? | `docker compose ps` – oder `https://DOMAIN/healthz` (zeigt die Zahl der Sitzungen) |
| Protokoll ansehen | `docker compose logs -f relay` (Strg+C beendet das Ansehen, nicht den Dienst) |
| Neu starten | `docker compose restart relay` – Agents und iPads verbinden sich selbst wieder |
| Anhalten / starten | `docker compose down` / `docker compose up -d` |
| Server-Updates | `sudo apt update && sudo apt upgrade`, einmalig `sudo apt install unattended-upgrades` für automatische Sicherheitsupdates |

## Update des Tools (neue Version, neue AIRAC-Daten)

1. Auf dem Windows-PC: `npm run pack:relay` (baut das Image neu und legt es nach `release/relay-deploy/`).
2. Nur `aurora-relay.tar.gz` auf den Server kopieren, dort:
   ```
   docker load -i aurora-relay.tar.gz
   docker compose up -d
   ```
3. Laufende Sitzungen starten dabei neu: Betriebsrichtung, Reihenfolge und Standby-Queue gehen verloren,
   die Profile bleiben. **Nicht während eines Events.**

Die Agents der Lotsen bleiben, wie sie sind – außer das Tool braucht einen neuen Aurora-Befehl.
Dann den Agent neu bauen und die Lotsen um einen neuen Download bitten (ein zu alter Agent meldet sich).

## Freigabe-Mails (Flughafen-Bibliothek)

Lotsen können einen Flughafen einrichten und für alle anderen veröffentlichen. Einzelne Werte (ein Stand mehr,
eine neue SID-Bezeichnung, eine Meldestelle) gelten sofort. **Alles, was etwas löscht oder umbaut** (ein Stand,
eine SID, ein Sitz oder eine Bahn weniger, andere Betriebsrichtungen, ein verschobener Flughafen, mehr als 30 %
auf einmal – und jede Änderung am geprüften Frankfurt-Profil) wartet auf dein OK. Bis du entscheidest, sehen alle
anderen die bisherige Fassung. Du bekommst dazu eine Mail mit einem Link zu einer Seite mit **Freigeben** und
**Ablehnen**. Die Mail verschickt der Server über dein Gmail-Konto – dafür braucht er ein **App-Passwort**
(nicht dein Google-Passwort; es gilt nur für diesen Zweck und lässt sich jederzeit widerrufen):

1. Bei Google anmelden → `myaccount.google.com` → **Sicherheit**. Dort muss **Bestätigung in zwei Schritten** an sein
   (ohne sie gibt es keine App-Passwörter).
2. Die Seite `myaccount.google.com/apppasswords` öffnen, als Name z. B. `Aurora Relay` eintragen, **Erstellen**.
   Google zeigt einmal ein Passwort aus 16 Buchstaben (in 4er-Gruppen) – ohne Leerzeichen abschreiben.
3. Auf dem Server in der `.env` (im Ordner `/opt/aurora-relay`) zwei Zeilen eintragen – das Passwort **nur dort**,
   nie in einen Chat oder eine Mail:
   ```
   SMTP_USER=deine.adresse@gmail.com
   SMTP_PASS=abcdefghijklmnop
   ```
   (`nano .env`, speichern mit Strg+O, Enter, beenden mit Strg+X.) `NOTIFY_TO=` nur setzen, wenn die Mail an eine
   andere Adresse gehen soll.
4. Neu starten und prüfen: `docker compose up -d`, dann
   `docker compose exec relay node src/relay/mailer.js --send-test` – danach liegt eine Testmail im Posteingang
   (auch im Spam-Ordner nachsehen). Klappt es nicht, steht der Grund in der Ausgabe (meist ein Tippfehler im
   App-Passwort oder die Bestätigung in zwei Schritten fehlt).

Ohne diese Einrichtung funktioniert die Bibliothek trotzdem; wartende Änderungen stehen dann nur im Protokoll:
`docker compose logs relay | grep Freigabe`.

**Eine freie Änderung rückgängig machen** (z. B. Unfug): Jede Fassung wird aufgehoben, die letzten 20 pro Flughafen.
Ansehen: `docker compose exec relay ls /data/library/history`. Zurückholen (Beispiel München, Fassung 3):
`docker compose exec relay cp /data/library/history/EDDM.3.json /data/library/EDDM.json`.
Einen Flughafen ganz entfernen: `docker compose exec relay rm /data/library/EDDM.json`.

## Sicherung

Gesichert werden müssen nur die Einstellungs-Profile und die Flughafen-Bibliothek (beides liegt im Volume
`relay-data`), die `.env` und der Ordner `legal/`:
```
docker run --rm -v aurora-relay_relay-data:/data -v "$PWD":/backup busybox tar czf /backup/profile-backup.tgz -C /data .
```

## Wenn etwas nicht geht

- **Startseite lädt nicht**: Zeigt der DNS-Eintrag auf den Server? Sind 80/443 offen? `docker compose logs caddy`.
- **Zertifikatsfehler**: `docker compose logs caddy` – meist DNS noch nicht verbreitet oder Port 80 zu.
- **Agent zeigt „Relay getrennt"**: Wurde er für diese Domain gebaut? Hat der PC Internet?
- **Agent zeigt „Zu viele Agents von dieser Internet-Adresse"**: mehr als 5 Agents hinter einem
  Anschluss – in der `.env` `MAX_PER_IP` erhöhen, `docker compose up -d`.
- **Agent zeigt „Das Relay ist gerade voll"**: `MAX_SESSIONS` erhöhen (RAM beachten).
- **iPad zeigt „Kein Aurora-Agent verbunden"**: Agent am PC starten; in Aurora muss
  „3rd Party Software Access" auf YES stehen.
