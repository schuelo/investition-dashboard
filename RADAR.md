# Chancenradar · Investition 1.3.0

**Depot · Beobachtung · Suche · Radar.** Öffne den vierten Bereich auf dem Smartphone unten, am Computer links. Der Radar sucht auch dann nach Kandidaten, wenn das Depot leer ist. Er benötigt keine neue Registrierung, keinen KI-Schlüssel und keine CSV. Vorhandene Newsbot-Treffer und die eigenen gespeicherten Meldungen ergänzen die öffentlichen Quellen.

## Drei Ansichten

- **Daytrading:** Montag bis Freitag, Berliner Datum, höchstens sechs Stunden alte Meldungen mit einem konkreten Anlass. Einzelne Analystenurteile sind ausgeschlossen. Wochenenden sind absichtlich leer. Kein Börsenkalender für jeden Handelsplatz, keine Orderfreigabe. Öffnungszeiten, Feiertage, Spreads und Volumen am tatsächlichen Handelsplatz prüfen. Die Kurse können nachlaufen.
- **Swingtrading:** Meldungen aus den letzten sieben Kalendertagen. Die Idee ist, die Reaktion über etwa zwei bis zehn Handelstage zu verfolgen. Der Zeitraum der manuellen Simulation wird separat gewählt. Liegen keine Tagestreffer vor, öffnet der Radar zunächst diese Ansicht.
- **Termine:** Auswahl an geldpolitischen Sitzungen, US-Inflations- und Arbeitsmarktdaten sowie Unternehmensveröffentlichungen von K+S und Volkswagen. Kein vollständiger Markt- oder Quartalskalender. Die Uhrzeit wird nur für die hier eingelesenen US-Termine aus der US-Ostküstenzeit nach Berlin umgerechnet. Termine ohne Uhrzeit bleiben am Veranstaltungstag angezeigt; ein bereits veröffentlichtes Ergebnis wird daraus nicht abgeleitet.

**Alle / Positiv / Risiken / Eigene / Entdecken** filtern die Nachrichten. „Eigene“ bezieht sich auf aktive gespeicherte Werte. „Entdecken“ zeigt unter anderem bisher nicht gespeicherte Werte aus den Feeds. Bei „Zuordnung offen“ ist nur ein Name aus der Überschrift ableitbar. Eine vorgeschlagene Aktiengattung, ISIN, Notierung und Währung vor der Aufnahme in die Beobachtung kontrollieren.

## Vom Anlass zur Prüfung

1. Überschrift öffnet den verlinkten Artikel in einem neuen Tab. **Einordnen** zeigt den Anlass, Gegenargumente, den zeitlichen Kursbezug und maximal sechs ausgewählte Meldungen je Gruppe. Die Formulierungen sind regelbasiert und stützen sich auf Überschriften, keine Volltextanalyse. „Positiver Impuls“ ist eine Prüfthese, keine erwartete Rendite oder Kaufaufforderung.
2. Enthalten Überschriften etwa eine Prognoseanhebung oder einen neuen Großauftrag, prüft der Radar auch gegenteilige Meldungen. Bei einer Warnung heute bleibt das Risiko sichtbar, selbst wenn es ältere gute Nachrichten gab. Steht ein erfasster Unternehmenstermin in den nächsten 14 Kalendertagen an, erscheint er am Treffer.
3. **Zum Wert** öffnet die bekannte Chartansicht. **Analyse vorbereiten** öffnet die manuelle Tagesanalyse und übernimmt den Nachrichtenbezug. Erst **Analyse manuell starten** erzeugt einen Bericht. Bei einer verknüpften Risikomeldung blockiert die Analyse handlungsrelevante Kursmarken. Ohne ausreichend aktuelle Tagesdaten werden ebenfalls keine aktuellen Marken erzeugt. „Ohne Radar-Bezug“ löst die Verknüpfung vor dem Start.
4. Übernommene Fundstellen bleiben im Bericht unter **Radar zum Analysezeitpunkt** nachvollziehbar. Kein automatischer KI-Aufruf, keine automatische Order und keine zusätzliche Telegram-Nachricht.
5. Neue Werte zunächst **per ISIN suchen** oder über einen geprüften Vorschlag beobachten. Wenn keine eindeutige Notierung feststeht, führt der Weg zur Suche. Mehrdeutige Meldungen ordnet der Radar keinem Depotbestand automatisch zu.

## Betrieb und Datenstand

Der Installationsworkflow richtet in Supabase einen eigenen Job **investition-radar** ein (Minuten 04, 19, 34, 49 jeder Stunde). Der Job nutzt pg_cron, pg_net und ein separates, vom Installer in Vault angelegtes zufälliges Geheimnis. Der vorhandene Newsbot und dessen Zugangsdaten bleiben getrennt. Auch ohne den alten Newsmonitor-Schlüssel kann der Radar laufen, wenn die drei Erweiterungen vorhanden sind. Der Abruf erfolgt serverseitig, auch bei geschlossener Seite. Der Takt ist ein Prüfintervall und keine Zusicherung über das Alter von Nachrichten oder Kursen.

Unter **Radar → Quellen** siehst du die letzte Prüfung, den Hintergrundaufruf sowie den Zustand jeder Quelle. Nach der Installation bis zum ersten Takt warten. „Zeitplan aktiv“ setzt einen aktiven Job und einen bestätigten Aufruf innerhalb der letzten 36 Minuten voraus. Das bedeutet noch nicht, dass alle Quellen geliefert haben. Bei fehlendem Zeitplan prüft die geöffnete Ansicht automatisch, ob ein Abruf fällig ist. Die Seite aktualisiert die Ergebnisse jede Minute, solange der Radar sichtbar und kein Dialog geöffnet ist.

Bei fehlendem Lauf: in Supabase unter Cron den Job **investition-radar** und unter Edge Functions die Protokolle von **investition** prüfen. Fehlt Vault, Erweiterung bereitstellen und denselben Installer erneut starten. Weder Schlüssel noch Depotdaten in den Chat kopieren.

Der Radar nutzt einen begrenzten gemeinsamen Zwischenspeicher ausschließlich für öffentliche Metadaten: bis zu 140 Nachrichten pro Feed und maximal sieben Tage im Auswahlfenster, kein Textarchiv. Begrenzung auf 110 gebündelte Abrufe pro UTC-Datenbanktag, typischerweise 96. Fehler einzelner Feeds verhindern die anderen Abrufe nicht. Bei HTTP 429 pausiert der betroffene Nachrichtenfeed mindestens eine Stunde. Kalender werden alle sechs Stunden geprüft, bei Fehlern bis höchstens 36 Stunden nach dem letzten Erfolg als alter Stand weiterverwendet. Der darauffolgende erfolgreiche Abruf ersetzt die jeweilige Terminliste. Identische Überschriften oder URLs werden dedupliziert. Nachrichten können trotzdem auf derselben ursprünglichen Veröffentlichung basieren.

Die Priorisierung berücksichtigt Alter, Anlass, Risiken oder positive Formulierungen und den Bezug zum eigenen Bestand. Sie ist keine Wahrscheinlichkeit. Es erscheinen maximal 100 Gruppen je Horizont. Namen und ISINs helfen bei der Zuordnung, stellen aber keine Prüfung der berichteten Fakten dar. Bei allgemeinen Marktartikeln kann die ISIN auf ein anderes erwähntes Unternehmen verweisen. Die Liste ist eine Auswahl und keine vollständige Echtzeiterfassung.

## Quellen

- [FinanzNachrichten.de](https://www.finanznachrichten.de/service/rss.htm): Ad-hoc, Aktiennachrichten und Analystenmeldungen.
- [finanzen.net](https://www.finanzen.net/dienste/rss): Nachrichten.
- [AD HOC NEWS](https://www.ad-hoc-news.de/rss): Unternehmensnachrichten.
- [Europäische Zentralbank](https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html) und [US Bureau of Labor Statistics](https://www.bls.gov/schedule/news_release/): ausgewählte Makrotermine.
- [K+S](https://www.kpluss.com/de-de/investor-relations/veranstaltungen/finanzkalender/index.html) und [Volkswagen](https://www.volkswagen-group.com/de/publikationen-und-finanzkalender-16121): ausgewählte Termine der Emittenten.
- [Supabase: zeitgesteuerte Funktionen](https://supabase.com/docs/guides/functions/schedule-functions) und [Vault](https://supabase.com/docs/guides/database/vault).

Öffentliche Feeds können ausfallen, verspätet sein oder ihr Format ändern. Auch Kalenderseiten können sich ändern. Die Quellen erfordern in diesem Stand keine neuen kostenpflichtigen Datenzugänge; die Nutzung des eigenen Supabase-Projekts unterliegt dessen Tarif und Kontingenten.
