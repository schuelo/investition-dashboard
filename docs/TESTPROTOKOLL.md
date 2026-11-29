# Testprotokoll · Neubau 1.0.0

Abschlusslauf: 23.11.2026. **94 Tests bestanden, 0 fehlgeschlagen, 0 übersprungen.** Zusätzlich Versions-/Importprüfung und Produktionsbuild erfolgreich. Reproduzierbar mit `npm ci`, `npm run check`, `npm test`, `npm run build`.

## Automatisierte Prüfung

- Fachlogik: Identitäten, Dezimalmengen, Datums- und Währungsgrenzen, fehlende/veraltete Kurse, Depotbewertung, Empfehlungen bei geänderter Datenlage.
- Technische Analyse: OHLCV-/CSV-Validierung, Indikatoren, Mindesthistorie, reproduzierbare Szenarien und Grenzen.
- Tatsächliches PostgreSQL über PGlite: Schema, Wiederholung, Eigentümertrennung, Berechtigungen, atomare Bestands-/Legacy-Spiegelung, Rückabwicklung bei Fehlern und konkurrierende Modellkonto-Änderungen.
- API gegen PostgreSQL über den produktiven Store mit Query-Adapter: Import, Berichte, Notizen, Trigger-Zuordnung, Warnungen, Bestandsänderungen und manuelle Aktionen.
- Import: echte und geschlossene Positionen, reine Beobachtungen, fehlende Metadaten, Historie, wiederholter Import, Kurscache-Priorität.
- Provider-/Netzwerklogik mit simulierten HTTP-Antworten: Limits, Währung/Identität, Fehler, keine versteckten Ausweichabrufe, sichere Zusatzquellen.
- Installation: wiederholbares Setup, Newszeitplan, sichere Repository-Ersetzung und Erhalt fremder Dateien.

## Tatsächliche Browserprüfung der Demo

In Chrome mit fiktiven lokalen Daten beobachtet: Anmeldung/Demo, Depot und sichtbare SVG-Verläufe, K+S-Details, Änderung von 120 auf 100,125 Anteile, zusätzlicher Kauf von 0,875 Anteilen und dessen einzelne Ausbuchung. Der ursprüngliche Posten blieb erhalten. Eine Bestandsänderung markierte den alten Analyseplan als prüfbedürftig.

Deep Analyse mit 1.000 Pfaden und 60 Tagen wurde manuell gestartet; Bearbeitungsstatus und deaktivierter Startknopf waren sichtbar. Anschließend wurden Bericht, Szenariografik und Historienvergleich angezeigt. Eine Notiz wurde gespeichert. Dabei gefundene Probleme mit Demo-Posten-IDs, Formularzustand und gesperrtem Startknopf wurden korrigiert.

Responsive Ansichten mit 320, 375 und 430 Pixel breiten Containern geprüft: keine horizontale Dokumentüberbreite; Minicharts bleiben sichtbar. Dies ist eine Chrome-Prüfung und kein Test auf physischem iPhone/Safari. Gemeinsames Zeitraumverhalten und fehlende Kurszustände sind zusätzlich fachlich getestet.

## Noch erforderliche Abnahme nach Installation

Kein Zugriff auf authentifiziertes Produktiv-Supabase oder GitHub-Deployment. Keine echten Gemini-/Kursanbieteraufrufe und keine Telegram-Sendungen. HTTP-Providerantworten in Tests sind simuliert. Supabase-spezifische Laufzeit, echte Importdaten, Schedulerberechtigungen, Anbieterzugang/Billing und iOS-Safari müssen nach Installation mit dem eigenen Konto abgenommen werden. Alle Anforderungen sind implementiert; nicht jede Kombination wurde manuell im Browser durchgespielt. Die obigen Testergebnisse sind keine Garantie für dauerhafte externe Datenverfügbarkeit.

Zusätzliche Abschlussprüfung: BASF über WKN BASF11 gesucht und bestätigt; ohne Kurs oder Analyse 2,5 Anteile zu 40,50 EUR angelegt. Positionswert blieb ausdrücklich unbekannt. Entfernen aus Beobachtung erhielt den Depotbestand; Übersicht zeigte korrekt einen bekannten Teilwert. Dabei wurde eine verlorene Identitätsbestätigung zwischen Formular und API korrigiert und im Regressionstest abgesichert.
