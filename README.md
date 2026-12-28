<p align="center"><img src="bilder/logo.png" alt="Scala 40" width="720"></p>

# Scala 40

Das italienische Kartenspiel Scala 40 fürs Handy. Zwei bis fünf Leute spielen über das Internet am gleichen Tisch, jeder auf dem eigenen Gerät. Auf Wunsch setzt ihr Computergegner dazu, zu zweit geht es auch ganz ohne.

Es braucht keine App aus dem Store: Seite öffnen, Tisch eröffnen, Link teilen. Nach dem ersten Besuch läuft das Spiel gegen den Computer auch ohne Internet.

Direkt spielen: <https://mozilla0.github.io/game-scala-40/>

## So sieht es aus

| Startseite | Spieltisch | Ende der Runde |
| :---: | :---: | :---: |
| <img src="bilder/start.png" alt="Startseite mit Logo, Namensfeld und Tischcode" width="250"> | <img src="bilder/spieltisch.png" alt="Spieltisch mit Handkarten, ausgelegten Kombinationen und Kommentar von Gino" width="250"> | <img src="bilder/rundenende.png" alt="Ende der Runde mit dem Angebot, eine Balle zu nehmen" width="250"> |

Am Computer liegen alle Karten in einer Reihe:

<img src="bilder/computer.png" alt="Spieltisch in Computergrösse" width="800">

## Als App

**Im Browser installieren.** Chrome zeigt auf der Startseite den Knopf «Als App installieren». Auf iPhone und iPad geht es in Safari über Teilen, «Zum Home-Bildschirm». Diese Fassung bleibt von selbst aktuell.

**Android-App.** Veröffentlichte Fassungen (`Scala40-….apk`) stehen unter [Releases](https://github.com/mozilla0/game-scala-40/releases). Fehlt dort eine, lässt sie sich selber bauen. Beim ersten Mal fragt Android, ob Apps aus dieser Quelle erlaubt sind. Es braucht Android 8 oder neuer. App und Website spielen am gleichen Tisch, solange beide auf dem gleichen Stand sind.

Selber bauen, unter Ubuntu und ohne Android Studio:

    SCHLUESSEL=scala40.jks PASSWORT=… android/bauen.sh Scala40.apk

Die nötigen Pakete stehen am Anfang des Skripts. Für ein Update braucht es den gleichen Schlüssel und eine höhere `versionCode` in `android/AndroidManifest.xml`. Schlüssel und Passwort gehören nicht ins Repo.

**Apple TV.** Eine App dafür gibt es nicht: xtool baut nur für iPhone und iPad, und tvOS kann keine Webseiten anzeigen. Über AirPlay lässt sich das Spiel vom iPhone oder iPad auf den Fernseher spiegeln. Dann sehen aber alle deine Karten.

## Zwei Betriebsarten

**GitHub Pages, ohne eigenen Server.** Der Tisch läuft im Browser der Person, die ihn eröffnet. Sie muss die Seite während der Partie offen und im Vordergrund lassen. Lädt sie die Seite neu, geht es am gleichen Stand weiter. Zwei öffentliche MQTT-Broker (HiveMQ und EMQX) leiten die Nachrichten weiter. Der Inhalt ist verschlüsselt, mit einem eigenen Schlüssel pro Person. Wer den Tisch führt, könnte mit technischem Aufwand alle Karten sehen.

Einschalten: Settings, Pages, «Deploy from a branch», Branch `main`, Ordner `/ (root)`. Die `index.html` im Hauptordner leitet zum Spiel in `docs/` weiter. Andere Broker lassen sich in `docs/net.js` eintragen.

**Eigener Server.** Der Tisch läuft auf dem Server. Er hält die Karten vor allen geheim und spielt auch weiter, wenn die Person weg ist, die den Tisch eröffnet hat.

## Eigenen Server starten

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

Grundlage ist der [Wikipedia-Artikel zu Scala 40](https://de.wikipedia.org/wiki/Scala_40). Dazu kommen Hausregeln. Wählbar sind der Wiedereinstieg mit einer Balle und eine Zeitbegrenzung. Fehlt jemand mitten in der Partie, spielt je nach Einstellung der Computer weiter oder ihr wartet.

Hausregeln:

- Ab 151 Punkten ist man draussen.
- Mit einer Balle kommt man nach der Runde wieder rein, so oft man will. Man macht mit der höchsten Punktzahl der anderen weiter, die noch dabei sind und keine Balle haben. Jedes Mal kommt eine Balle dazu.
- Ist niemand ohne Balle mehr dabei, ist das Spiel zu Ende. Es gewinnt, wer am wenigsten Ballen hat, bei Gleichstand wer weniger Punkte hat. Geben alle anderen auf, gewinnt, wer übrig bleibt.
- Von der Ablage darf man immer nehmen, auch vor dem Rauskommen, und die Karte gleich ausspielen. Die erste Auslage braucht trotzdem 40 Punkte in einem Zug.
- Bis zu zwei Joker pro Kombination, niemals drei.
- Wer in einem einzigen Zug rauskommt und Schluss macht, erhält dafür keine Extrapunkte.

Wo der Artikel nichts festlegt, gilt hier:

- Zwei Kartensätze mit vier Jokern, also 108 Karten.
- Scalen bestehen aus einer einzigen Farbe, Sätze aus verschiedenen Farben.
- Ein Ass auf der Hand zählt 11 Punkte, als einzige Karte nur 1.
- Eine von der Ablage genommene Karte darf nicht im gleichen Zug wieder abgeworfen werden.
- Das Recht zu beginnen wandert jede Runde weiter.

Nicht umgesetzt sind das Spiel in Paaren, Machiavelli und die Variante mit 14 Karten für den Geber.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `docs/` | Oberfläche ohne Build-Schritt, zugleich die Seite für GitHub Pages |
| `docs/rules.js` | Kartenlogik |
| `docs/game.js` | Spielablauf, prüft jeden Zug |
| `docs/bilder.js`, `docs/bewegung.js` | Gezeichnete Figuren, fliegende Karten |
| `docs/klang.js`, `docs/klang/` | Klänge und Barmusik |
| `werkzeug/musik.py` | Rechnet Musik und Jingles aus Instrumentenaufnahmen |
| `docs/bot.js` | Computergegner |
| `docs/sprueche.js` | Kommentare, Zurufe und Sprüche |
| `docs/tables.js` | Tische und Plätze, auf dem Server oder beim Gastgeber |
| `docs/net.js`, `docs/mqtt.js` | Verbindung ohne eigenen Server |
| `docs/sw.js` | Offline-Modus. Neue Dateien in `docs` dort eintragen |
| `android/` | Android-App und Skript zum Bauen |
| `src/server.js` | Webserver für den eigenen Betrieb |

Jedes Gerät erhält nur die eigenen Karten.

Tests: `npm test`

## Klänge und Musik

Beim Mischen, Ziehen, Auslegen und Abwerfen klingen echte Karten, beim Sieg gibt es Applaus. Am Tisch läuft leise Barmusik: Santa Lucia (Teodoro Cottrau), eine traditionelle Tarantella und Funiculì funiculà (Luigi Denza). Die Melodien sind gemeinfrei, das Arrangement ist eigens für das Spiel gemacht. Klänge und Musik lassen sich auf der Startseite, am Tisch und im Menü einzeln ausschalten.

Alle Aufnahmen stehen unter [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.de) und wurden zugeschnitten und angepasst:

| Klang | Quelle |
| --- | --- |
| Karten, Joker, Balle | [Casino Audio](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips) von Kenney |
| Applaus | [Applause in a large hall or church](https://opengameart.org/content/applause-in-a-large-hall-or-church) von eXpl0it3r |
| Jubelruf | [Cheers](https://opengameart.org/content/cheers-0) von Nocturnal_Vanguard |
| Akkordeon | [Button Accordion HN](https://github.com/freepats/button-accordion-HN) von FreePats, gespielt von Jeff Stauffer |
| Mandolinenstimme, Signal «Du bist dran» | [Hungarian Zither](https://github.com/sfzinstruments/hungarian_zither) |
| Gitarre | [Black And Green Guitars](https://github.com/sfzinstruments/karoryfer.black-and-green-guitars) von Karoryfer Samples |
| Kontrabass, Tamburin | [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) von Versilian Studios |

Schriften: Shrikhand und Instrument Sans, beide unter der SIL Open Font License (Lizenzen in `docs/fonts`).
