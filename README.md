# Investition · Neubau 1.0.0

Ein neu aufgebautes Dashboard mit drei Hauptbereichen: **Depot, Beobachtung und Suche**. Wertpapiere besitzen eine gemeinsame Detailansicht für Überblick, Analyse/Gespräch und Verlauf. Schwarze, responsive Oberfläche; Versionsnummer auf der Anmeldeseite.

**Start:** [Installationsanleitung](docs/INSTALLATION.md). [Anforderungen](docs/ANFORDERUNGEN.md) und [Testprotokoll](docs/TESTPROTOKOLL.md) dokumentieren Umfang und Grenzen.

Das Paket ersetzt die bisherigen Dashboard-Dateien. Es enthält eine Datenbankbasis, eine neue API und einen GitHub-Workflow. Bestehende Daten werden nicht gelöscht. Die acht enthaltenen Newsbot-Quelldateien sind unverändert; der neue Workflow veröffentlicht ausschließlich die neue API.

## Lokal prüfen

Node.js 24 installieren, dann im entpackten Ordner:

```sh
npm ci
npm run check
npm test
npm run build
npm run dev
```

Die im Terminal genannte Adresse öffnen. Auf der Anmeldung „Demo“ wählen. Die Demo verwendet fiktive Daten und führt keine echten Orders aus. Zugangsdaten werden dafür nicht benötigt.

Externe Börsencharts sind eine getrennte Anzeige. Sie liefern dem Depot keine exportierbaren Bewertungs- oder Analysedaten. Der kostenlose Kern arbeitet mit gespeicherten Daten und CSV; optionale Anbieter und Gemini haben eigene Kontingente. Eine dauerhafte kostenlose externe Kursversorgung wird nicht versprochen.
