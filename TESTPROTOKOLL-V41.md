# V41.0.0 – Prüfnachweis

Stand: 21.11.2026. Grundlage: vollständiges V40.0.0-Paket einschließlich CI-Korrektur.

## Ergebnis

| Prüfung | Ergebnis |
|---|---|
| Anwendungstests | **628 bestanden, 0 fehlgeschlagen** |
| SQL-Prüfungen in PostgreSQL/PGlite | **214 bestanden** |
| Zusätzliche V41-Anwendungstests | 14 Tests für manuelle Analyse, Newsmonitor, Chartzuordnung, EOD-Zeiträume, offene Berichte, sichtbare Quellenwahl und Deploymentprüfung |
| Zusätzliche V41-SQL-Prüfungen | 15 Prüfungen für idempotente Migration, Bestandserhalt, getrennte Felder, RLS und unveränderte News-/Telegram-Zeitpläne |
| Release-Synchronisation | Anmeldeseite, Frontend und Review-Server auf **41.0.0** geprüft |
| Kombinierte SQL-Updates | Generierten Stand mit `--check` geprüft |
| Statische Website | Neu erzeugt; transitive lokale Modulimporte werden in den Anwendungstests geprüft |
| Bestehender Newsbot / Telegram | Drei Function-Quellen und die bisherige Multisource-Implementierung bytegleich zu V40 |
| Historische SQL-Dateien | Sämtliche aus dem V40-Paket übernommenen SQL-Dateien unverändert |

## Fachliche Prüffälle

1. Der tatsächliche Review-Handler wurde für Hintergrundläufe mit gespeicherter EODHD-, Alpha-Vantage- und öffentlicher Kursquelle ausgeführt. Auch mit vorhandenen simulierten Schlüsseln startet der neue Depotmonitor **keinen Kursabruf, kein KI-Modell und keine neue Chartanalyse oder Simulation**. Neue Nachrichtensuche wird separat ausgeführt.
2. Gespeicherte Kurse, Kursdatum, Analysedatum, letzter manueller Bericht und Handlungsoption bleiben bei der separaten Newsprüfung erhalten. Die Newsprüfung erhält eigene Zeitangaben.
3. Eine manuell gestartete Analyse lädt weiterhin die ausdrücklich gewählte Quelle und erzeugt ihre Szenarien. Derselbe Analyseaufruf ohne `manual_start` wird abgewiesen.
4. Eine bestätigte TradingView-Zuordnung wird je eigenem Wertpapier gespeichert. Fremde Wertpapier-IDs, unbestätigte Zuordnungen, falsche Börsenplätze und Script-Eingaben werden abgewiesen.
5. Ein gespeicherter Chart wird beim erneuten Öffnen automatisch eingebunden. Normales Neuzeichnen erzeugt keine zweite Einbettung. Ein bewusster Chart-Neuladevorgang benötigt keine erneute Zuordnungsspeicherung.
6. Für Xetra und andere laut Anbieter nur mit Tageskursen verfügbare Widgetmärkte werden keine Minutenintervalle angeboten. Die US-Börse wird nicht aus einer Sammelkennung geraten.
7. Ein verspätetes Speicherergebnis darf den inzwischen ausgewählten anderen Wert nicht überschreiben. Konto-/Sitzungswechsel entfernen die alte Einbettung und ignorieren verspätete Statusmeldungen.
8. Neue Nachrichten werden als separater Prüfhinweis angezeigt. Ein News-Hinweis erzeugt keine neue Kauf-/Verkaufsempfehlung und wird nicht als frisch berechneter Gesamtbericht ausgegeben.
9. Ein fehlgeschlagener Newsabruf erhält bereits vorhandene echte Quellen, soweit verfügbar. Fehler werden markiert, ohne Kurs- oder Analysedaten neu zu datieren.
10. Externe Meldungstexte werden HTML-escaped; Script-URLs werden nicht als ausführbare Links dargestellt.
11. Das Datenbankupdate ergänzt zwei getrennte JSON-Felder, ist wiederholbar und erzeugt weder fiktive Bestandsvorgänge noch neue Analyseberichte oder geänderte Newsbot-Cron-Kommandos.
12. Die V41-Deploymentprüfung erkennt fehlende neue Datenbankspalten und stoppt, bevor eine vollständige Einrichtung behauptet wird.
13. Treffen beim geöffneten Bericht neue Nachrichten ein, zeigt bereits dieser Bericht den Prüfhinweis und keine weiterhin als aktuell dargestellten Schwellen. Es wird kein neuer Bericht gerechnet.
14. Die Quellenwahl aus dem Überblick wechselt tatsächlich zum sichtbaren Analyseformular und öffnet keine Eingabemaske in einem ausgeblendeten Bereich.

## Aussagegrenzen

Die HTTP-Provider, Telegram-Zustellung und Cron-/Netzwerkaufrufe in den Tests sind simuliert. Die Tests verwenden ausschließlich synthetische Depot- und Kursdaten. Es wurden keine persönlichen Provider-Schlüssel verwendet und keine echten Telegram-Nachrichten versendet.

**Ein gerenderter Browser-/Mobiltest konnte in dieser Arbeitsumgebung nicht abgeschlossen werden.** Der installierte Chromium-Browser startet hier wegen einer Betriebssystembeschränkung beim Socket-Aufbau nicht. Die geplanten Breiten 320/375/430/1024 px sind deshalb für V41 nicht als im echten Browser abgenommen ausgewiesen. Die bestehenden DOM-Controller- und HTML-Prüfungen bestehen; sie ersetzen keinen gerenderten Mobiltest oder ein physisches iPhone.

Die offizielle TradingView-Seite bestätigt die Kennung **XETR:SDF** für K+S. Die offizielle Widget-Marktübersicht nennt für Xetra/Frankfurt **EOD Stocks & Indices**. Das belegt weder einen unbegrenzten Live-Datenzugang noch die individuelle Verfügbarkeit jeder eingebetteten Notierung. Die tatsächliche Widgetanzeige nach dem Deployment muss am jeweiligen Wert geprüft werden.

Produktives Supabase-/GitHub-Deployment, reale Kontingente, tatsächliche Cron-Ausführung und ein mehrtägiger Dauerlauf wurden nicht über private Konten durchgeführt.

## Nach dem Aktivieren prüfen

- Anmeldeseite und Server melden **41.0.0**.
- K+S öffnen, **XETR:SDF** bestätigen, Chart anzeigen und erneut öffnen.
- Datum/Verzögerung im Widget beachten; Xetra wird als Tageskursquelle gekennzeichnet.
- Eine Analyse ausdrücklich manuell starten; Datenquelle und Kursdatum im Bericht prüfen.
- Eine spätere Newsprüfung darf diesen Bericht und seine Kursdaten nicht überschreiben.
- Vorhandene Telegram-Meldungen und Newsbot-Ausführung im bisherigen Zeitplan prüfen.
- Smartphone: Chart, Bestand ändern, Analyse und Zurück-Navigation prüfen.

## Reproduzierbare lokale Prüfungen

Mit Node.js 24 und den festgelegten Abhängigkeiten:

```bash
npm ci --ignore-scripts --no-audit --no-fund
node scripts/set-version.mjs --check
node scripts/build-update-sql.mjs --check
npm test
npm run check:sql
npm run build:static
```

Die neue GitHub-Action führt diese Prüfungen vor dem Update aus.
