# Installation · Neubau 1.0.0

## 1. Vollständiges Paket vorbereiten

ZIP vollständig entpacken. Den Neubau-Ordner zunächst **außerhalb** des bisherigen Git-Repositorys ablegen. Node.js 24 und GitHub Desktop verwenden. Das bisherige Repository vor dem Austausch synchronisieren und eigene Änderungen committen.

Im entpackten Neubau-Ordner ein Terminal öffnen:

```sh
node scripts/replace-repository.mjs --target "C:/Users/DEINNAME/Documents/GitHub/investition-dashboard"
```

Den Zielpfad durch den tatsächlichen Ordner des bestehenden Repositorys ersetzen. Auf macOS/Linux beispielsweise `/Users/DEINNAME/GitHub/investition-dashboard` verwenden. Der Zielordner muss ein Git-Repository mit `.git` sein und getrennt vom entpackten Neubau liegen.

Der Austausch erstellt zuerst eine Sicherung neben dem Zielordner. Er entfernt ausschließlich die bekannten alten Projektdateien und kopiert den vollständigen Neubau einschließlich Unterordnern. `.git`, `.env` und unbekannte eigene Dateien bleiben erhalten. Es erfolgt kein automatischer Commit oder Push. Zusätzliche, selbst angelegte alte Workflows vor dem Commit prüfen: Im Neubau gibt es nur `.github/workflows/investition.yml`.

In GitHub Desktop das bestehende Repository auswählen, Änderungen prüfen, **Commit to main** und **Push origin** wählen. Ordner müssen nicht einzeln auf GitHub angelegt werden. Die Git-Historie und die externe Sicherung bleiben als Rückweg erhalten. Ein reines Überkopieren im Explorer würde alte Dateien nicht entfernen.

## 2. GitHub und Supabase

Im Repository unter **Settings → Secrets and variables → Actions**:

| Eintrag | Art | Zweck |
|---|---|---|
| SUPABASE_ACCESS_TOKEN | Secret | Bestehender persönlicher Supabase-Management-Token für Datenbankeinrichtung und Funktionsdeployment |
| SUPABASE_PROJECT_ID | Variable, optional | Vorbelegt mit dem bisherigen Projekt `pzhfybtoyfttftgcrcxk` |
| SUPABASE_PUBLIC_KEY | Variable | Öffentlicher Publishable-/Anon-Schlüssel; für das bisherige Projekt bereits vorbelegt. Bei Projektwechsel zwingend setzen. Niemals Service-Role-Key verwenden. |

GitHub **Settings → Pages → Source: GitHub Actions** auswählen. Anschließend **Actions → Investition Neubau prüfen und veröffentlichen → Run workflow**. Ein normaler Push führt nur die Prüfungen aus; Veröffentlichung erfolgt durch diesen manuellen Start. Die Website-Adresse steht anschließend im erfolgreichen Pages-Schritt. Der genaue Link hängt vom vorhandenen Repository ab.

Der Workflow prüft und baut den Stand, richtet `supabase/setup.sql` ein, veröffentlicht die Funktion `investition` und die Website. Bei unbekannten Pflichtfeldern im alten Newsbot-Schema stoppt die Veröffentlichung mit einer konkreten Fehlermeldung. Die bestehenden Telegram-/Newsbot-Funktionen werden nicht neu veröffentlicht.

### Automatische Newsprüfung

Die Workflow-Option `configure_monitor` richtet den separaten Newszeitplan ein. In Supabase unter **Database → Extensions** müssen `pg_cron`, `pg_net` und Vault verfügbar sein. Der Einrichter verwendet ein vorhandenes Vault-Secret `investition_review_cron_secret` oder `investition_news_cron_secret`. Dessen Inhalt muss zum bestehenden Edge-Function-Secret **CRON_SECRET** passen. Fehlt es, wird kein Secret erfunden; der Workflow meldet die fehlende Konfiguration. Geheimwerte nie in GitHub-Code oder SQL-Ausgaben veröffentlichen.

Der neue Zeitplan `investition-neubau-news` läuft alle 15 Minuten, verarbeitet begrenzt Werte und nutzt zwischengespeicherte Nachrichten. Dies bedeutet keine individuelle neue Online-Recherche für jeden Wert alle 15 Minuten. Kernanalyse, Deep Analyse und Gemini werden dadurch nicht automatisch gestartet. Vorhandene RSS-, Telegram- und Digest-Jobs bleiben erhalten. Nur zwei exakt erkannte alte Dashboard-Zeitpläne werden abgelöst. Im Dashboard **Systemstatus** den aktiven Newszeitplan kontrollieren.

## 3. Daten übernehmen und abnehmen

Mit dem bisherigen Supabase-Benutzer anmelden. Im Menü **Bisherige Daten übernehmen** ausführen. Eigene echte Bestände, Beobachtungen, Berichte, Gespräche, Kursdaten und historische Depotmessungen werden zugeordnet. Wiederholungen erzeugen keine Doppelbestände. Ein nicht ausgeführter Analyseplan wird nicht als echter Kauf behandelt. Alte Tabellen bleiben bestehen.

Unklare Notierungen/Währungen oder fehlende Einstandswerte müssen ausdrücklich geprüft und zugeordnet werden. WKN/ISIN allein garantieren keinen eindeutigen Handelsplatz. Besonders VW-Aktiengattung, K+S und Schneider Electric prüfen. Der Neubau darf bei unbekanntem Kurs keinen Depotwert 0 vortäuschen.

Nach dem Import zuerst mit einem Testposten prüfen: Bruchstück anlegen, Menge ändern, Zusatzkauf anlegen, einzelnen Posten ausbuchen, Beobachtung entfernen. Ein Ausbuchen ist eine Dokumentation und keine Brokerorder. Archivieren schließt alle offenen Posten dieses Werts; „Wieder beobachten“ öffnet sie nicht erneut.

## 4. Kurse und Analyse verwenden

- **Depotwert:** eigener bestätigter Bewertungskurs mit Datum oder gespeicherte Tagesdaten. Fehlend/veraltet/fehlgeschlagener Abruf werden getrennt angezeigt. Ein erfolgloser Abruf überschreibt keinen gültigen Kurs.
- **Börsenchart:** TradingView separat öffnen bzw. einbetten; gleiche ISIN, Handelsplatz und Währung bestätigen. K+S und VW Vorzüge besitzen kuratierte gettex-Zuordnungen. Diese Anzeige aktualisiert weder den Depotwert noch die Analysehistorie.
- **Kursdaten & Historie:** CSV ohne Schlüssel; Yahoo experimentell und begrenzt; EODHD/Alpha Vantage nur mit optionalem eigenem Zugang. Keine automatische kostenpflichtige Ausweichquelle.
- CSV: `date,open,high,low,close,volume`, ISO-Datum, abgeschlossene Tageskerzen. Komma/Dezimalpunkt oder Semikolon/Dezimalkomma verwenden. Beispiel: `2026-11-20;14,1;14,8;13,9;14,5;1000`. Vor dem Import die richtige Notierung bestätigen. Für technische Analyse mindestens 60 gültige Kerzen bereitstellen.
- Analyse direkt am Wert manuell starten. Zeitraum, Horizont, Simulation und optionale Quellen wählen. Bis zu zehn zusätzliche HTTPS-URLs sind möglich. Abruffehler und nicht gelesene Quellen bleiben sichtbar. Die Schaltfläche zeigt Bearbeitung und verhindert parallele Doppelstarts.
- Eigene Notizen funktionieren ohne KI. Berichte/Gespräch bleiben gespeichert. Neue Nachrichten, Kurse oder Bestandsänderungen können eine frühere Handlungseinschätzung als prüfbedürftig markieren.

## 5. Gemini optional

Unter Supabase **Edge Functions → Secrets** bei Bedarf `GEMINI_API_KEY`, `INV_GEMINI_FREE_CONFIRMED=true` und `INV_GEMINI_MODEL` setzen. Freigegeben sind `gemini-3.1-flash-lite` und `gemini-3.5-flash-lite`. Ohne diese Freigabe bleiben Kernanalyse und Notizen nutzbar. EODHD verwendet `EODHD_API_TOKEN`, Alpha Vantage `ALPHAVANTAGE_API_KEY`.

Vor dem Freischalten im eigenen Google-Projekt Tarif, Billing und Modellzugriff prüfen. Das Bestätigungsflag prüft keine Google-Abrechnung und garantiert keine kostenlose Ausführung. Die Anwendung verwendet keine bezahlte Such-Grounding-Funktion und setzt gemeinsame Anwendungslimits; tatsächliche Anbieterlimits können enger sein.

## 6. Abnahme im echten Konto

Systemstatus Website/API 1.0.0, Importanzahl, Bestände und Einstand mit dem bisherigen Depot abgleichen. Einen CSV-Verlauf und manuelle Analyse prüfen, neu anmelden und Historie/Notiz kontrollieren. Bestehenden Telegram-Newsbot separat prüfen. Erst danach den alten Stand außer Betrieb nehmen. Es wurden hier keine echten Zugangsdaten, Providerkontingente oder Telegram-Zustellungen getestet.
