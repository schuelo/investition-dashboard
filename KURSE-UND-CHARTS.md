# Kurse und Charts · 1.3.0

Kursversorgung wie in 1.2.0. Hinweise zum neuen vierten Bereich stehen in RADAR.md.

## Umsetzung

Aktienkurse und Langzeitcharts in Depot, Beobachtung und Wertpapierdetails kommen direkt aus TradingView. Ein fehlender eigener Bewertungskurs blockiert diese Anzeige nicht. In den Details sind 1 Tag, 5 Tage, 1 Monat, 3 Monate, 1 Jahr, 5 Jahre und Alle wählbar. Die tatsächlich verfügbare Historie hängt von Notierung und Anbieter ab. Die Übersicht verwendet einen kompakten Monatschart. Auswahl und Interaktion werden durch die stille automatische Bewertung nicht neu initialisiert.

Die externe Anzeige wird nicht als Datenquelle ausgelesen. Kurszeit, Verzögerung und Handelsplatz des Widgets beachten. Für K+S und VW Vorzüge werden gettex-Zuordnungen ausschließlich bei passender ISIN/EUR benutzt; andere Werte nutzen bestätigte Zuordnungen oder ihre ursprüngliche Notierung. Xetra-Widgets können nur Tagesenddaten enthalten. Externe Dienste können ausfallen oder einzelne Symbole nicht zur Einbettung freigeben. Ein direkter Link im Widget bleibt als Alternative verfügbar. Es wird keine dauerhafte Verfügbarkeit garantiert.

Bestände und Bewertungen der Demo sind synthetisch; externe Widgets können echte öffentliche Marktdaten anzeigen. Diese werden nicht in die Demo-Depotbewertung übernommen.

## Eigene Depotbewertung

Für EUR-Werte mit gültiger ISIN wird automatisch der offizielle gettex-Dateidienst angesprochen. Bei fehlender ISIN gibt es nur eine feste Zuordnung für exakt passende Katalognotierung/Währung, keine Namensschätzung. Download erfolgt serverseitig über HTTPS-Port 8000, begrenzt auf zwei Marktsegmente je neu zu prüfendem Benutzer. Der Cache gehört ausschließlich dem jeweiligen Benutzer. Im Hintergrund mit mehreren Benutzern wird höchstens ein fälliger Benutzer pro Aufruf neu geladen; ältere Cache-Stände werden priorisiert. Der vorhandene Newszeitplan und die geöffnete Übersicht lösen die Prüfung aus. Ohne funktionierenden Cron läuft sie nur bei geöffneter Anwendung.

Der Abrufzeitpunkt wird auf das letzte vollständige 15-Minuten-Dateifenster abzüglich der Veröffentlichungsverzögerung berechnet. Deshalb kann der jüngste enthaltene Preis älter als 15 Minuten sein. Bei seltenem Handel ist ein Preis zusätzlich älter. Wochenende, Feiertag, fehlende Datei und ausgefallene Quelle erzeugen keine erfundenen neuen Kurse. Vorhandene gültige Kurse bleiben erhalten. Die einfache Datumsfrische der Depotbewertung ist kein Nachweis einer maximalen Intraday-Verzögerung.

Die gettex-Dateien haben fünf Spalten ohne Kopfzeile. Der Leser filtert streng nach ISIN, EUR, plausiblem Fenster, positivem Preis und positiver fünfter Mengenangabe. Nullmengen werden wegen der nicht abschließend dokumentierten Semantik nicht zur Bewertung übernommen. Datensätze mit gleichem Zeitpunkt und verschiedenen Preisen werden abgelehnt. Vollständige Handelskennzeichen für Korrekturen fehlen in diesem kompakten Format; eine perfekte Rekonstruktion des Trade-Tapes wird nicht behauptet. In der geprüften Stichprobe gab es für Schneider/Akzo nur Nullmengen; diese Werte können daher trotz angezeigtem externem Chart weiterhin ohne gettex-Bewertung bleiben.

gettex ist ein anderer Handelsplatz als Xetra. Originalnotierung bleibt erhalten, die Bewertungsquelle nennt gettex/MUNC bzw. MUND. USD-Positionen werden nicht mit EUR-Preisen bewertet. Die Quelle ist für persönliche/private Nutzung vorgesehen; Rohdaten werden nicht öffentlich weitergegeben.

Yahoo bleibt ein begrenzter automatischer Ausweichversuch für nicht bewertete Werte. Bei Sperre bleibt diese Quelle pausiert. Das beseitigt keine Yahoo-Sperren. Bereits vorhandene manuelle Bewertungskurse behalten ihren ausdrücklich gesetzten Vorrang.

## Speicherung

- Kein Archiv der extern angezeigten Aktiencharts.
- Keine Speicherung vollständiger gettex-Rohdateien; nur passender letzter Bewertungskurs, Quellen-/Zeitangaben und kurzlebiger Cache.
- Automatische Yahoo-Bewertung speichert ebenfalls keine Kursgeschichte mehr.
- Transaktionen, Bestände, Berichte/Gespräche bleiben erhalten.
- Tägliche Depotwert-Snapshots bleiben für den persönlichen Depotverlauf erhalten. Sie sind vom Aktienchart getrennt.
- Vorhandene Analysedaten werden nicht gelöscht. Beim manuellen Analysestart wird bei fehlender Mindesthistorie ein automatischer Abruf über vorhandenes EODHD oder Yahoo versucht. Kann keine ausreichende Historie geladen werden, gibt es keine erfundenen aktuellen Schwellen. Gelesene Analysedaten und Bericht bleiben zur Nachvollziehbarkeit speicherbar.

## Installation

Äußeres ZIP entpacken; `.github` und `investition-paket.zip` gemeinsam ins Hauptverzeichnis des bestehenden Repositorys hochladen; Commit; Actions → Investition einfach installieren → Run workflow. Website/API müssen danach 1.2.0 anzeigen. Kein Löschen der Bestände oder erneuter Import nötig.

Bestehendes SUPABASE_ACCESS_TOKEN sowie Pages → GitHub Actions werden weiterverwendet. Für Abrufe bei geschlossener Anwendung muss der vorhandene Newszeitplan mit Cron/Vault tatsächlich aktiv sein. Die Einrichtung meldet fehlende Konfiguration.

## Validierung und offene Grenzen

Live-Dateidownload mit Python und JavaScript erfolgreich; VW, K+S, NVIDIA, Schneider und Akzo nach ISIN gefunden. Lokaler Streamingtest der großen Datei: etwa 0,21 s Wanduhrzeit, 0,32 s CPU, rund 53 MB Node-Prozessspeicher. Das ist kein Supabase-Laufzeitnachweis.

Browser: Live-K+S-Widget geladen, Fünfjahresdaten und Allzeitgrafik sichtbar. Mobile Chrome-Container geprüft; kein physisches iPhone/Safari. Die tatsächliche Anzeige aller anderen Werte und ihrer gesamten Historie ist nicht vollständig abgenommen. Tests zur Identitätsprüfung, getrennten Bewertung, Streamingfilterung, privatem Cache und ausbleibender Rohhistorienarchivierung sind Bestandteil der Gesamtsuite.

Keine authentifizierte Veröffentlichung in deinem GitHub/Supabase-Projekt durchgeführt. Der HTTPS-Abruf von Port 8000 und die echten Edge-Limits müssen nach Installation dort bestätigt werden. Damit ist die Architektur umgesetzt, aber kein vollständig verifizierter Dauerbetrieb zugesagt.

Referenzen: https://www.tradingview.com/widget-docs/widgets/charts/symbol-overview/ · https://www.tradingview.com/widget-docs/faq/data/ · https://www.tradingview.com/widget-docs/markets/europe/ · https://www.gettex.de/handel/delayed-data/ · https://supabase.com/docs/guides/functions/limits
