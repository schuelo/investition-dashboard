# V42.0.0 installieren und Kursquellen prüfen

Stand: 22.11.2026. Vollständiges Update der bestehenden Installation auf Basis V41.0.0. Das Paket enthält Website, Functions, SQL, Workflows, Tests und bisherige Module. Bestehende Bestände, Einstandspreise, Berichte und Gespräche werden beibehalten.

## 1. Vollständige Dateien nach GitHub übernehmen

1. ZIP entpacken und seinen gesamten Inhalt in das bisherige lokale Repository kopieren; bestehende Dateien ersetzen.
2. Alle Unterordner übernehmen, insbesondere `.github/workflows`, `supabase/functions`, `scripts` und `tests`. Das ZIP selbst ist keine veröffentlichte Website.
3. Mit GitHub Desktop die Änderungen committen und **Push origin** wählen. Git legt Unterordner automatisch an. Alternativ:

```bash
git add -A
git commit -m "V42 gettex und getrennte Depotbewertung"
git push
```

Die neue Datei `.github/workflows/deploy-v42-quotes.yml` muss auf dem Standardbranch liegen. Wenn die Action fehlt, diese Datei direkt auf GitHub prüfen.

## 2. V42 bereitstellen

1. **Settings → Pages → Source: GitHub Actions** prüfen.
2. **Actions → V42 gettex und offizielle Depotkurse veröffentlichen → Run workflow** öffnen.
3. `update_database`, `configure_monitor` und `publish_website` aktiviert lassen, wenn Datenbank, Zeitpläne und Website eingerichtet werden sollen.
4. Optional `live_quote_probe` aktivieren: Nach Prüfung der privaten Quellenbedingungen wird ein echter, begrenzter Download samt Dateischema geprüft. Diese Prüfung läuft vor Datenbank- und Deploymentänderungen. Bei einem Fehler stoppt die Action; es wird keine funktionierende Kursversorgung behauptet. Sie schreibt keine Depotdaten.

Verwendet werden das bestehende GitHub-Secret **SUPABASE_ACCESS_TOKEN** und die bisherige Projektkennung beziehungsweise die Repository-Variable **SUPABASE_PROJECT_ID**. Keine neuen bezahlten Kursabos oder KI-Aufrufe werden eingerichtet. Die private Nutzung der Börsendaten muss den verlinkten Quellenbedingungen entsprechen.

Die Action führt Anwendungstests und SQL-Prüfungen aus, ergänzt die Datenbank, deployt ausschließlich **review-investments** und veröffentlicht die statische Website. Der bisherige News-Prüfzeitplan wird mit dem vorhandenen geschützten Vault-Secret eingerichtet; zusätzlich entsteht der getrennte Kursjob **investition-v42-quotes** alle 30 Minuten. Ohne vorhandenes Cron-Secret wird dieser Einrichtungsfehler angezeigt. Es wird kein Secret erfunden oder in einem Cronbefehl offen gespeichert.

Die Functions **sync-news**, **send-news-alerts** und **send-digest** sowie ihre bestehenden Newsbot-/Telegram-Zeitpläne bleiben unverändert. Analyse, Deep, Simulation und KI werden weiterhin manuell gestartet.

Nach der Action die Website neu laden. Anmeldung und Serverstatus müssen **42.0.0** zeigen. Bei altem Stand Browser/PWA schließen und neu öffnen beziehungsweise am PC **Strg+F5** verwenden.

## 3. gettex-Kursanzeige zuordnen

1. **Depot / Beobachtung → Wertpapier → Überblick → Kurs · TradingView → Chartzuordnung** öffnen.
2. Als **Anzeigebörse** die Option **gettex · separate Kursanzeige in EUR** wählen.
3. Die ISIN und TradingView-Kennung des gleichen Wertpapiers prüfen. Beispiel K+S: **ISIN DE000KSAG888**, **GETTEX:SDF**. Der Vorschlag allein bestätigt keine richtige Aktie/Aktiengattung.
4. Kennung, gleiche ISIN/Aktiengattung, Handelsplatz und Währung bestätigen und **Chart anzeigen / neu laden** wählen.

Die ursprüngliche Depotnotierung, beispielsweise **SDF.XETRA**, wird dadurch nicht geändert. gettex ist ein anderer Handelsplatz; Preise können von Xetra abweichen. Bestehende bestätigte Chartzuordnungen bleiben erhalten, bis sie ausdrücklich geändert werden.

Die Anzeige nutzt die öffentliche TradingView-Einbettung, ohne eigenen TradingView-API-Schlüssel. Die aktuelle Widget-Marktübersicht führt gettex als Echtzeitquelle; Xetra und Frankfurt sind dort EOD. Maßgeblich bleiben Kurszeit, Freigabe und Verzögerung im eingebetteten Chart. Bei fehlender Einbettung steht der Direktlink zum Anbieter bereit. Es werden keine Widgetwerte ausgelesen oder in die eigenen Berechnungen exportiert.

## 4. Offizielle Depotbewertung separat testen und aktivieren

Unter **Wertpapier → Überblick → Offizielle Depotkurse · verzögert**:

1. **Xetra · XETR** oder **Frankfurt · XFRA** sowie die gleiche ISIN und EUR prüfen.
2. Wertpapier/Handelsplatz bestätigen und die verlinkten Quellenbedingungen für die eigene private Nutzung prüfen und bestätigen.
3. **Quelle testen · noch keine Depotbewertung** wählen. Der Test verändert weder eine bestehende aktive Bewertungsquelle noch ihren Kurs. Ein Fehler bleibt sichtbar, der letzte gültige Wert bleibt erhalten.
4. Nur nach erfolgreichem Test **Nach erfolgreichem Test automatisch für die Depotbewertung verwenden** aktivieren und **Bewertungsquelle speichern** wählen.
5. Den Hinweis auf den getrennten Kurszeitplan und den tatsächlichen Handelszeitpunkt prüfen. Ein Datum ist kein neuer Abrufzeitpunkt.

Erst das ausdrückliche Speichern übernimmt einen passenden getesteten Kurs. Der separate Job berücksichtigt nur ausdrücklich aktivierte, nicht archivierte Werte. Er arbeitet werktags, begrenzt auf einen Eigentümer und maximal 40 Werte pro Lauf. Pro Quelle/Eigentümer gelten mindestens zehn Minuten Abstand und maximal 96 Prüfungen pro UTC-Tag. Anbieterpausen werden beachtet.

Ein manuell festgelegter Bewertungskurs hat weiterhin Vorrang. Um offizielle Kurse zur Depotbewertung zu verwenden, in der Bestandsverwaltung eine gegebenenfalls gesetzte manuelle Bewertung ausschalten. Stückzahl und Einstand bleiben davon unberührt. Zum Abschalten der Automatik das Aktivierungshäkchen entfernen und speichern; der gespeicherte letzte Kurs wird nicht gelöscht.

Die Daten kommen aus dem offiziellen verzögerten Dateidienst der Deutschen Börse, mindestens 15 Minuten verzögert. Je Prüfung werden höchstens sechs jüngste Minutendateien und ein begrenztes Datenvolumen gelesen. Es gibt keine vollständige Handelsabdeckung, keine Echtzeitgarantie und daraus kein mehrjähriges OHLCV-Archiv. Kein Treffer bedeutet nicht, dass das Wertpapier nicht gehandelt wurde. Stille Werte können in diesem begrenzten Fenster fehlen.

Fehlende oder fehlerhafte Abrufe überschreiben keinen gültigen Kurs und datieren ihn nicht neu. Neue Bewertungen rechnen keinen alten Analysebericht oder alte Einstiegs-/Stop-Schwellen automatisch um. Bei neuerem Bewertungsstand weist das Tool auf die notwendige manuelle Prüfung hin.

## 5. Ergebnis der hier möglichen Live-Prüfung

Das offizielle Dateiverzeichnis war erreichbar. Der eigentliche Download leitete auf sehr kurz gültige signierte Dateien weiter; diese waren in der Prüfungsumgebung beim Abruf bereits abgelaufen. Daher konnte hier kein echter Kursdatensatz vom neuen Dateidienst bis zur Depotbewertung abgenommen werden. Der Adapter bleibt bis zum erfolgreichen eigenen Test gesperrt. `live_quote_probe` dient zur zusätzlichen Transport-/Schemaprüfung auf dem GitHub-Runner und garantiert ebenfalls keinen Dauerbetrieb.

Der direkte gettex-CSV-Aufruf antwortete hier mit HTTP 403; er wird nicht als automatische Rohdatenquelle eingebaut. gettex wird als Anzeige verwendet, die optionale eigene Bewertung nutzt den offiziellen Deutsche-Börse-Dienst. Quellenbeschränkungen werden nicht umgangen.

## Manuelle Installation als Alternative

- Bei vollständigem V41: **setup-v42-delayed-quotes.sql** im Supabase SQL Editor ausführen.
- Bei älterer vorhandener Depotbasis: **setup-v42-depotupdate.sql**; für die bisherigen zusätzlichen Deep-/Benchmark-/WKN-Module **setup-v42-gesamtupdate.sql**. Diese Dateien sind Updates einer vorhandenen Basis, kein Bootstrap einer leeren Datenbank.
- **review-investments** mit der bestehenden Projektkennung deployen:

```bash
supabase functions deploy review-investments --project-ref DEINE_PROJEKTKENNUNG --no-verify-jwt
```

Die Function prüft Benutzer und Cron-Berechtigung selbst. Für den getrennten Kurszeitplan **setup-v42-monitoring.sql** ausführen, dann mit eigener Projektkennung:

```sql
select public.ensure_investition_quotes('https://DEINE_PROJEKTKENNUNG.supabase.co');
```

Benötigt werden die bisher verwendeten Einrichtungen pg_cron, pg_net und Vault mit vorhandenem Cron-Secret. Website aus dem vollständigen V42-Paket veröffentlichen. Alte Newsbot-Functions nicht neu einrichten.

## Lokale Prüfung

```bash
npm ci --ignore-scripts --no-audit --no-fund
node scripts/set-version.mjs --check
node scripts/build-update-sql.mjs --check
npm test
npm run check:sql
npm run build:static
```

Nach eigenständiger Quellenprüfung optional: `node scripts/check-delayed-live.mjs`. Details zur tatsächlichen Testabdeckung und den offenen Live-/Browserprüfungen stehen in **TESTPROTOKOLL-V42.md**.

## Offizielle Quellen

- TradingView-Widgetmärkte: https://en.tradingview.com/widget-docs/markets/europe/
- K+S bei gettex/TradingView: https://www.tradingview.com/symbols/GETTEX-SDF/
- Deutsche-Börse-Dateidienst und Bedingungen: https://mfs.deutsche-boerse.com/DETR-posttrade
- gettex-Daten und Bedingungen: https://www.gettex.de/en/trading/delayed-data/
