# Scala 40

Das italienische Kartenspiel Scala 40 fürs Handy. Zwei bis fünf Leute spielen über das Internet am gleichen Tisch, jeder auf dem eigenen Gerät. Freie Plätze kann der Computer übernehmen.

Es braucht keine App aus dem Store: Seite öffnen, Tisch eröffnen, Link teilen. Über «Zum Home-Bildschirm» startet das Spiel wie eine App.

## Starten

Mit Docker:

    docker compose up -d --build

Ohne Docker (Node.js 22 oder neuer):

    npm ci
    npm start

Das Spiel läuft danach auf <http://localhost:8040>.

### Über das Internet

Der Server braucht einen Reverse Proxy mit HTTPS, der WebSockets durchlässt (Pfad `/ws`), zum Beispiel Pangolin/Traefik.

- Ziel ist `http://127.0.0.1:8040`, wenn der Proxy direkt auf dem Host läuft.
- Läuft der Proxy als Container, hänge `scala40` in dasselbe Docker-Netz und verwende `http://scala40:8040`.
- Die Seite muss ohne vorgeschaltete Anmeldung erreichbar sein, sonst kommen Mitspielende nicht an den Tisch.

### Einstellungen

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `PORT` | `8040` | Port des Servers |
| `DATA_DIR` | `./data` | Ordner für die gesicherten Tische |
| `OFFLINE_MS` | `45000` | Frist, bis der Server für Abwesende zieht und abwirft |
| `BOT_MS` | `1100` | Tempo der Computergegner |

Laufende Partien überstehen einen Neustart. Tische ohne Verbindung werden nach 48 Stunden gelöscht.

## Regeln

Grundlage ist der [Wikipedia-Artikel zu Scala 40](https://de.wikipedia.org/wiki/Scala_40). Wählbar sind das Maximum (101, 201 oder 501), die Wertung beim Schluss in einem Zug (doppelte Punkte oder 25 Abzug), der Wiedereinstieg (Rientro) und eine Zeitbegrenzung.

Wo der Artikel nichts festlegt, gilt hier:

- Zwei Kartensätze mit vier Jokern, also 108 Karten.
- Scalen bestehen aus einer einzigen Farbe, Sätze aus verschiedenen Farben.
- Höchstens ein Joker pro Kombination.
- Ein Ass auf der Hand zählt 11 Punkte.
- Eine von der Ablage genommene Karte darf nicht im gleichen Zug wieder abgeworfen werden.
- Das Recht zu beginnen wandert jede Runde weiter.

Nicht umgesetzt sind das Spiel in Paaren, Machiavelli und die Variante mit 14 Karten für den Geber.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `public/rules.js` | Kartenlogik, von Server und Browser gemeinsam verwendet |
| `src/game.js` | Spielablauf, prüft jeden Zug |
| `src/bot.js` | Computergegner |
| `src/server.js` | Webserver, Tische, Verbindungen |
| `public/` | Oberfläche ohne Build-Schritt |

Der Server schickt jedem Gerät nur die eigenen Karten.

Tests: `npm test`

Schriften: Shrikhand und Instrument Sans, beide unter der SIL Open Font License (Lizenzen in `public/fonts`).
