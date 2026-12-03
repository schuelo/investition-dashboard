# Automatische Kursversorgung · 1.1.0

Für den normalen Betrieb sind kein CSV-Import und keine manuelle Kurseingabe erforderlich. Beim Öffnen und bei der regelmäßigen Aktualisierung der Depot-/Beobachtungsübersicht werden fällige Kurse automatisch angefragt. Der vorhandene 15-Minuten-Newszeitplan prüft zusätzlich Kursdaten, wenn er eingerichtet ist. KI und Analysen bleiben manuell.

## Tatsächliche Funktionsweise

- Gemeinsamer Cache pro Notierung und Währung, 15 Minuten Abrufpause, atomare Abrufsperre gegen parallele Anfragen. Mehrere Benutzer desselben Werts teilen den öffentlichen Kursabruf, nicht ihre Bestände.
- Maximal zwei neue Netzwerkabrufe je Übersichtsanfrage, sechs je Cronlauf; weitere Werte folgen in späteren Aktualisierungen. Damit ist 15 Minuten ein Zielintervall und keine garantierte maximale Datenalterung.
- Abruf des neuesten datierten regulären Börsenkurses aus der öffentlichen Yahoo-Chartantwort; Prüfung von Symbol, Handelsplatz, Währung, Zeitstempel und Preis. Nur abgeschlossene Tageskerzen ergänzen die Analysehistorie.
- Originaler Kurszeitpunkt, Abrufzeit und gegebenenfalls vom Anbieter genannte Verzögerung bleiben getrennt. Es wird keine pauschale Verzögerung von 15 Minuten behauptet. Außerhalb des Handels ist der letzte Börsenkurs älter.
- Bei HTTP 429/403 wird die gesamte öffentliche Quelle eine Stunde pausiert. Keine Wiederholungsschleife, kein Umgehen einer Anbietersperre, kein automatisches kostenpflichtiges Upgrade. Ein gültiger letzter Kurs wird bei Fehlern nicht gelöscht. Andere Fehler erhalten ebenfalls eine begrenzte Wartezeit.
- Bereits ausdrücklich gespeicherte manuelle Bewertungskurse behalten ihren Vorrang. Dieser kann in den erweiterten Bewertungsoptionen ausgeschaltet werden. Die Automatik löscht keine Nutzereingaben.
- TradingView wird beim Öffnen eines Werts automatisch als Börsenchart ausgewählt. Eine vorhandene bestätigte Zuordnung oder nachvollziehbare ursprüngliche Notierung wird verwendet; gettex-Zuordnung für VW Vorzüge und K+S nur bei passender ISIN und EUR. Unklare Identitäten werden nicht geraten.
- TradingView bleibt eine getrennte Anzeige. Widgetpreise werden nicht ausgelesen und fließen nicht in die Depotbewertung ein. Die Übersicht basiert auf der gespeicherten Quelle.

## Wichtige Grenze

Die bisher beobachtete Yahoo-Sperre kann auch automatische Abrufe verhindern. Das Update automatisiert den Ablauf, beseitigt aber keine externen Anbieterlimits. Es gibt hiermit **keine garantierte kostenlose und durchgehend verfügbare 15-Minuten-Kursversorgung** für Xetra. Wenn Yahoo dauerhaft sperrt, kann ein Wert weiterhin ohne Bewertung bleiben. Das ist eine offene Einschränkung gegenüber dem vollständigen Nutzerziel, kein behobenes Datenproblem.

TradingView weist in seiner Markttabelle Xetra als EOD und gettex als Echtzeit aus. Die kostenlose Einbettung stellt keinen Datenexport zur Verfügung. Ein anderer Handelsplatz kann abweichende Kurse haben.

Referenzen, geprüft am 03.12.2026:
https://www.tradingview.com/widget-docs/markets/europe/
https://www.tradingview.com/widget-docs/faq/data/

## Installation

Äußeres ZIP entpacken; `.github` und `investition-paket.zip` gemeinsam ins bestehende GitHub-Repository hochladen; Commit; Actions → Investition einfach installieren → Run workflow. Keine Depotdaten löschen und keinen erneuten Import als Reparatur ausführen. API und Datenbank werden aktualisiert, vorhandene Daten bleiben erhalten.

Der automatische Kursabruf ist standardmäßig aktiv. Optional kann ein Administrator ihn mit dem Supabase-Secret `INV_AUTO_QUOTES=false` abschalten. Der Nachrichtenzeitplan benötigt weiterhin das vorhandene CRON_SECRET/Vault-Paar. Bei deaktiviertem/falsch konfiguriertem Zeitplan laufen Abrufe nur bei geöffneter Anwendung.

## Validierung

Automatisierte PostgreSQL-Tests prüfen Speicherung des Intraday-Zeitstempels, historische Tageskerzen, benutzerübergreifenden Kurscache, 429-Pause, Erhalt letzter Preise und Schutz vor älteren gleichentägigen Kursen. Netzwerkantworten sind simuliert. Kein Produktiv-Supabase, keine echte iPhone-Prüfung und kein erfolgreicher Live-Yahoo-Abruf werden behauptet.
