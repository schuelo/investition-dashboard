# Prüfnachweis V42.0.0

Stand: 22.11.2026. Basis: unverändertes vollständiges V41.0.0-Archiv, SHA-256 `8dbd5c885dc4f233919ddba263c6d4dc176951b10236246faadbed77988defc3`.

## Ergebnis

**651 Anwendungstests und 269 SQL-Prüfungen bestanden, keine ausgelassenen Anwendungstests.** Releaseangaben und generierte Update-SQL sind synchron. Das vollständige Update enthält Website, SQL, Functions, Workflows, Tests und Installationsanleitung. Keine produktive Website-, Supabase- oder GitHub-Veröffentlichung wurde ausgeführt.

Die neue offizielle Kursautomatik ist als abgesicherte, zunächst gesperrte Erweiterung implementiert. Ein erfolgreicher echter Quellen-/ISIN-Test muss vor ihrer Aktivierung erfolgen. Ein dauerhafter echter Kursbetrieb ist hier nicht abgenommen.

## Ausgeführte Prüfungen

| Bereich | Ergebnis und Umfang |
| --- | --- |
| Anwendung gesamt | `npm test`: 651 bestanden. Bestehende Bestandsverwaltung, Archive, Berichte, Chats, Historien, Quellenbudgets, Charts und manuelle Analysen weiter geprüft. |
| SQL gesamt | V38: 72; V39: 12; V39.1: 35; V39.2: 50; V40: 30; V41: 15; V42: 55. Summe 269, ausgeführt mit PostgreSQL/PGlite. |
| Neue Quellenfälle | 22 zusätzliche spezialisierte Anwendungstests: gleiche ISIN/Währung, Originalnotierung erhalten, Handelsplatzprüfung, Datenformat, Zeitstempel, verzögerte Trades, alte/fehlende Kurse, Mengenbewertung, Konflikte, Fremdzugriff und Aktivierung. |
| Echter Handler mit echter Datenbank | UI/API-Handlungen bis zur PostgreSQL-Transaktion und Depotwertberechnung; ausschließlich synthetische Kursantworten. Stückzahl, Einstand, ursprüngliches Symbol und Analysezustand bleiben erhalten. |
| Isolierter Quellentest | Erfolgreicher und fehlgeschlagener alternativer Test ändern keine aktive Bewertung. Erst ausdrückliches Speichern übernimmt eine passende bestätigte Quelle. Zukunftsdaten oder ein anderer Kandidat beeinflussen den aktiven Kurs nicht. |
| Race-/Fehlerbehandlung | Gesperrte Operationen, falscher Eigentümer, geänderte Zuordnung, verspätete Antworten, ältere Trades und widersprüchliche gleiche Handelszeitpunkte geprüft. Fehler erhalten letzte gültige Werte. Aktivierung erfolgt unter Datenbank-Zeilensperre. |
| HTTP-Dateipfad | Simuliertes offizielles Listing → Download → HTTPS-Weiterleitung → gzip → JSON-Zeilen → geprüfter Trade → atomare Speicherung. Nur offizielle Hosts; Pfadmanipulation, fremde Hosts, Zugangsdaten im URL und andere Protokolle abgewiesen. |
| Quellengrenzen | HTTP 403/429/500, Retry-After, leere Treffer, unbekannte Schemata, Korrekturen/Stornierungen, ungültiges JSON, Zeitlimits, Downloadgrenzen und gzip-Expansion geprüft. Kein anderer Anbieter wird still gewählt. |
| Automatik getrennt | Eigene Quoten, separate Zeitplanung und servicegeschützte RPCs. Kein neuer Analyse-, Modell- oder EODHD-Aufruf aus dem offiziellen Bewertungsabruf. Keine automatischen neuen Einstiegsschwellen. |
| SQL-Zeitplan | Wiederholte Installation erzeugt genau einen eigenen Quotejob. Vorhandene News-/Telegram-Jobs und Kommandos bleiben unverändert. Fehlendes Vault-Secret führt zu unvollständiger Einrichtung. cron/net/Vault-Schnittstellen hierfür simuliert; SQL selbst in PostgreSQL ausgeführt. |
| Oberfläche | Tatsächlicher Controller und DOM-Testumgebung: neues Formular, Status, Quellentest ohne Analyse, gespeicherte Metadaten und bestehende Bedienwege. Kein gerenderter V42-Browser-/iPhone-Nachweis. |
| Veröffentlichungswerkzeuge | V42-Migrationsfolge, SQL-Bereitschaft, statischer Build und vollständige lokale Modulabhängigkeiten geprüft. Optionaler Live-Test liegt vor den mutierenden Schritten der neuen GitHub-Action. |

## Tatsächliche Online-Prüfung und Grenzen

Die offiziellen TradingView-Seiten führen gettex als Echtzeit-Widgetmarkt und Xetra/Frankfurt als EOD. K+S `GETTEX:SDF` und ISIN `DE000KSAG888` sind anhand der offiziellen TradingView-Seite verifiziert. Ein Symbolvorschlag wird trotzdem nicht ohne Bestätigung gespeichert. Die Einbettung stellt keine exportierbare Kurs-API bereit.

Am offiziellen Deutsche-Börse-Dateidienst wurde das echte Dateiverzeichnis erfolgreich gelesen. Es führte Dateien vom letzten Handelstag, 20.11.2026. Die Download-API leitete auf signierte Google-Storage-Dateien weiter; deren Gültigkeitsdauer betrug in der beobachteten Antwort nur zwei Sekunden. Der anschließende Dateiaufruf schlug hier mit abgelaufenem Token fehl. **Kein echter Dateiinhalt wurde erfolgreich geparst und kein echter Marktpreis daraus in eine produktive Depotbewertung übernommen.** Die Parserprüfung verwendet synthetische Datensätze in dem aus offiziellen Quellen abgeleiteten Schema.

Die neue optionale GitHub-Action-Prüfung `live_quote_probe` kann diesen Download im Zielrunner zusätzlich testen. Unbekanntes Schema, fehlende Datensätze oder fehlgeschlagener Download stoppen diese Prüfung vor Datenbank-/Deploymentänderungen. Auch ein erfolgreicher Transporttest bestätigt weder alle Depotwerte noch einen permanent verfügbaren Gratisdienst.

Der direkte gettex-CSV-Abruf lieferte HTTP 403. Deshalb ist kein gettex-Rohdatenabruf eingebaut. Quellenbeschränkungen und die Zustimmung zu Quellenbedingungen wurden nicht umgangen; eine fremde Zustimmung wurde nicht erteilt.

Ein lokaler gerenderter Browsertest konnte wegen der Browser-/Sandboxbeschränkungen dieser Umgebung nicht ausgeführt werden. Es gibt daher keinen neuen Screenshotnachweis, keinen echten iPhone-Test und keine visuelle Abnahme von V42. Die automatisierten DOM- und Controllerprüfungen sind davon getrennt zu beurteilen.

## Schutz des bestehenden Stands

Die ursprünglichen Newsbot-/Telegram-Functions werden durch die neue V42-Action nicht deployt. Die zentralen bestehenden Module `app.js`, `sync-news/index.ts`, `send-news-alerts/index.ts`, `send-digest/index.ts` und die V29.4-Quellenlogik werden gegen die V41-Basis byteweise abgeglichen. Alle 352 Basisdateien sind weiterhin enthalten; alle 37 historischen SQL-Dateien und vorhandenen Update-Bündel sind byteweise unverändert. Nur neue Bewertungsfelder, servicegeschützte Funktionen und ein eigener Kursjob kommen hinzu.

Die V42-Bewertung überschreibt keine historischen Analysen. Depotmessungen entstehen wie bisher beim Lesen der Übersicht; aus wenigen verzögerten Einzelkursen wird keine vollständige historische OHLCV-Reihe oder vollständige Performancehistorie erfunden. Ein eigenes manuelles Bewertungs-Override behält Vorrang. Die kostenlose Nutzung bleibt von tatsächlicher Quellenabdeckung, Bedingungen und den bestehenden Hosting-/Anbieterkontingenten abhängig.

## Abnahme nach Installation

1. Anmeldung und Server: 42.0.0; Datenbank bereit.
2. K+S öffnen, gettex-Zuordnung/ISIN bestätigen, Kurszeit im Widget prüfen.
3. Offizielle Quelle separat testen. Nur bei echtem passenden Treffer aktivieren und danach tatsächlichen Handelszeitpunkt/Depotwert prüfen.
4. Bestandsmenge ändern, Verlauf und gespeicherten Bericht prüfen; ohne manuellen Analysestart entsteht kein neuer Bericht.
5. Später den getrennten Kurszeitplan und einen weiteren echten erfolgreichen Abruf prüfen. Einen erkennbaren Fehler-/Altstand nicht als Livekurs behandeln.
6. Newsbot und Telegram anhand des eigenen bisherigen Betriebs prüfen. Hier wurden keine Telegram-Nachrichten versendet.
