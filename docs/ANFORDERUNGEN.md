# Anforderungen und Umsetzung

| Anforderung | Neubau |
|---|---|
| Kompakte schwarze mobile Bedienung | Depot, Beobachtung, Suche; gemeinsame Wertpapierdetails; sichtbare Minicharts |
| Bestände ohne KI/API anlegen | Mehrere Posten, Bruchstücke, Dezimalkomma, Einstand, optionales Datum; Mengenänderung und Einzel-Ausbuchung |
| Beobachtung unabhängig vom Depot | Entfernen aus Beobachtung erhält echten Bestand; Archiv gesondert mit Bestätigung |
| Alte Daten erhalten | Idempotenter Import mit Eigentümerprüfung; echte Positionen getrennt von Plänen; manuelle Reparatur unklarer Identitäten |
| Charts nachvollziehbar | Einheitliche Zeitfenster; ausschließlich gespeicherte Daten; leer/ein Punkt/flach/veraltet unterscheidbar |
| Kurs- und Analysealter erkennen | Kursdatum, Abrufversuch, Nachrichten- und Berichtdatum getrennt; fehlgeschlagener Abruf erhält letzten Kurs |
| Kostenloser Kern | CSV, gespeicherte Daten und deterministische technische Analyse ohne KI-Schlüssel |
| Externer aktueller Börsenchart | Bestätigte TradingView-Zuordnung; Anzeige strikt getrennt von eigenen Kursdaten |
| Technische Analyse | SMA, RSI, MACD, ATR, Unterstützungen/Widerstände und Bollinger-Bänder erklärbar sichtbar |
| Einschätzung mit Schwellen | Bedingte Handlungseinschätzung und Einstieg/Stop/Ziel; bei unzureichenden oder veralteten Daten keine aktuellen Schwellen |
| Deep Analyse | Manuell, wählbarer Datenhorizont und Prognosezeitraum, 400/1000 Bootstrap-Pfade, Quantile und Stressszenario |
| Recherche und eigene URLs | Kostenlose RSS-Recherche; maximal zehn zusätzliche HTTPS-Quellen; echte Abrufstatus, sichere begrenzte Netzwerkzugriffe |
| Expertenwissen | Kostenlose Recherche-Einstiegspunkte; ohne tatsächlichen Abruf kein behauptetes Expertenurteil |
| Analysehistorie/Gespräch | Datierte Berichte, gespeicherte Notizen; optional manuelles Gemini-Gespräch; vorherige Berichte als datierter Kontext |
| Kontinuierliche Prüfung | Separater begrenzter Newsmonitor; manuelle Kurs-/KI-Analysen; alte Telegram-Newsbot-Dateien unverändert |
| TRIGGER KI | Bestehende Links öffnen den eigenen Wert/Analysekontext; kein automatischer Modellaufruf |
| KO/Hebel | Näherungsweise Sensitivität mit sichtbaren Modellgrenzen, keine Produktbewertung |
| Fiktives Benchmarkdepot | Eigenes Modellkonto, Kosten, chronologische Liquidität, frühestens nächste vorhandene Kerze, Verlauf und Referenz |
| Ein sauberer Stand | Version 1.0.0, eine neue API, eine Datenbankbasis und ein Workflow; keine Kette alter Updatepakete |

## Bewusste Grenzen

Es gibt keine garantierte unbegrenzte kostenlose externe Kurs-API. Ein eingebetteter Chart ist kein Kursdatenexport. Ohne gespeicherte/gelieferte Daten entstehen weder ein erfundener Kurs noch eine erfundene Depothistorie. Unterschiedliche Währungen werden nicht ohne FX-Daten aufsummiert. Statistische Szenarien sind Modellpfade und keine gemessenen Eintrittswahrscheinlichkeiten. Das Benchmarkkonto ist keine echte Ausführung. Wiederherstellen eines archivierten Werts ist keine Wiedereröffnung ausgebuchter Käufe.

## Quellenhinweise (geprüft im Entwicklungsstand November 2026)

- TradingView Märkte: https://www.tradingview.com/widget-docs/markets/europe/
- Grenzen von Widget-Daten: https://en.tradingview.com/widget-docs/faq/data/
- Google Gemini Preise: https://ai.google.dev/gemini-api/docs/pricing
- Google Gemini Kontingente: https://ai.google.dev/gemini-api/docs/rate-limits

Tarife, Notierungsverfügbarkeit und Limits sind externe Bedingungen und müssen vor Nutzung im eigenen Konto geprüft werden.
