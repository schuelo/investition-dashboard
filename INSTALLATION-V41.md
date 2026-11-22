# V41.0.0 installieren

Dieses vollständige Paket setzt auf deinem bisherigen Investition-Dashboard auf. Bestände, Einstandspreise, gespeicherte Berichte und Gespräche bleiben erhalten.

## 1. Dateien übernehmen

1. ZIP vollständig entpacken.
2. Den gesamten Inhalt in das bisherige lokale Repository kopieren und bestehende Dateien ersetzen. Alle Unterordner übernehmen, insbesondere **.github/workflows**, **supabase/functions**, **scripts** und **tests**. Nicht das ZIP selbst als Website hochladen.
3. Änderungen mit GitHub Desktop committen und **Push origin** wählen. Git legt die enthaltenen Unterordner automatisch an. Alternativ im Repository ausführen:

```bash
git add -A
git commit -m "V41 TradingView und manuelle Analysen"
git push
```

Die neue Datei `.github/workflows/deploy-v41-manual.yml` muss auf dem Standardbranch liegen, damit der neue Workflow angezeigt wird. Das Paket enthält weder persönliche Depotdaten noch Anbieter-Secrets.

## 2. Update starten

1. Im GitHub-Repository einmal **Settings → Pages → Build and deployment → Source: GitHub Actions** prüfen.
2. **Actions → V41 TradingView und manuelle Analysen veröffentlichen** öffnen.
3. **Run workflow** auf dem Standardbranch starten. Die drei voreingestellten Optionen normalerweise aktiviert lassen.

Die Action verwendet das vorhandene GitHub-Secret **SUPABASE_ACCESS_TOKEN**. Die bestehende Projektkennung wird übernommen; eine abweichende Kennung kann wie bisher über die Repository-Variable **SUPABASE_PROJECT_ID** gesetzt werden.

Die Action führt aus:

- vollständige Anwendungstests und SQL-Prüfungen;
- idempotentes V40-Grundupdate, soweit benötigt, und `setup-v41-manual-analysis.sql`;
- Bereitschaftsprüfung der neuen Chart-/Newsfelder;
- Deployment von **review-investments**;
- optional Einrichtung des bereits bekannten Depotmonitors mit vorhandenem geschütztem Cron-Secret;
- Build und Veröffentlichung der Website über GitHub Pages.

**sync-news**, **send-news-alerts** und **send-digest** werden durch diese Action nicht neu deployt. Ihre bisherigen RSS-/Marktkontext-, Trigger- und Telegram-Abläufe bleiben unverändert. Der separate Depotmonitor verwendet seinen bisherigen Zeitplan, führt mit V41 aber ausschließlich Newsprüfungen aus.

## 3. Website öffnen

Nach erfolgreicher Action die Website neu laden. Falls noch V40 angezeigt wird: auf dem PC **Strg+F5**, auf dem iPhone Website/PWA schließen und erneut öffnen. Die Anmeldeseite muss **41.0.0** zeigen. Der Serverstatus muss ebenfalls **41.0.0** und eine vollständige Datenbankeinrichtung melden.

Wenn der neue Workflow fehlt, zuerst prüfen, ob die neue `.github/workflows/deploy-v41-manual.yml` tatsächlich auf GitHub im Standardbranch liegt. Eine Datei nur auf deinem PC oder auf einem anderen Branch genügt nicht.

## 4. Kursansicht einmal zuordnen

1. **Depot** oder **Beobachtung → Wertpapier → Überblick** öffnen.
2. Unter **Kurs · TradingView → Chartzuordnung** den Vorschlag prüfen, zum Beispiel **XETR:SDF** für die Xetra-Notierung von K+S.
3. Kennung, Handelsplatz und Notierungswährung bestätigen.
4. **Chart anzeigen / neu laden** wählen.

Die Zuordnung wird je gespeichertem Wertpapier im eigenen Konto hinterlegt. Beim nächsten Öffnen lädt der Chart automatisch. Bei US-Sammelkennungen wird keine Börse geraten: beispielsweise **NASDAQ:MSFT** selbst prüfen und eingeben. Ein noch nicht gespeicherter Wert kann einen Chart für die aktuelle Ansicht anzeigen; dauerhaft gespeichert wird die Zuordnung nach dem Beobachten bzw. Anlegen im Depot.

TradingView benötigt hierfür keinen eigenen API-Schlüssel. **Xetra und Frankfurt werden laut aktueller kostenloser Widget-Freigabe mit Tageskursen (EOD) angezeigt, nicht in Echtzeit.** Dafür werden keine nicht unterstützten Minuten-Zeiträume angeboten. Bei anderen Handelsplätzen die Kurszeit und Verzögerung direkt im Widget beachten. [Offizielle Marktübersicht](https://en.tradingview.com/widget-docs/markets/europe/).

Wenn die Einbettung scheitert oder ein Handelsplatz im Widget nicht freigeschaltet ist, ist der Direktlink zum TradingView-Chart verfügbar. Die Software umgeht keine Anbieterbeschränkungen. Die Zuordnung **XETR:SDF** ist auf der [offiziellen K+S-Seite bei TradingView](https://www.tradingview.com/symbols/XETR-SDF/) nachvollziehbar.

## 5. Analyse und Bewertung manuell aktualisieren

Die TradingView-Kursanzeige ist von eigenen Berechnungen getrennt. Das Widget stellt seine Kurswerte nicht für Depotbewertung oder Chartberechnung bereit.

- **Wertpapier → Analyse:** Datenquelle/Historie wählen und **Analyse manuell aktualisieren** starten. Gespeicherte Kurse bzw. CSV benötigen keinen neuen Anbieterabruf. Neue Tageskurse von EODHD/Alpha Vantage/öffentlicher Quelle nur bei ausdrücklicher Auswahl und vorhandenem Zugang.
- **Überblick → Gespeicherte Analysedaten und Bewertungsstand:** eigener historischer Verlauf und manueller Datenabruf.
- **Bewertungs- und Analysedaten:** Quelle konfigurieren und bei Bedarf Bewertungsdaten ohne neue Gesamtanalyse laden.
- **Deep, Szenarien & Hebel** sowie **Gespräch:** wie bisher ausdrücklich manuell starten.

Ein kostenloser Anbieter kann einen manuellen Abruf begrenzen. Vorhandene Daten und Berichte behalten dann ihren wirklichen Stand; es wird kein anderer Anbieter stillschweigend gewählt. Der TradingView-Chart kann davon unabhängig weiter angezeigt werden.

**Depotwert, Ergebnis und Miniverläufe beruhen auf den zuletzt gespeicherten Bewertungsdaten. Sie werden nicht mit Widgetkursen als live ausgegeben.** Für eine aktuelle eigene Depotbewertung die entsprechenden Bewertungsdaten manuell laden oder einen eigenen datierten Bewertungskurs erfassen.

## 6. Nachrichten weiter automatisch prüfen

- **News automatisch prüfen** schaltet nur die zusätzliche Nachrichtenprüfung dieses Werts um.
- Das einstellbare Intervall gilt ausschließlich für diese Newsprüfung.
- **News jetzt prüfen** startet dieselbe Nachrichtenprüfung zusätzlich manuell.
- Neue Quellen seit dem letzten Bericht führen zum Hinweis **News prüfen**. Ein neuer Gesamtbericht, neue Einstiegsschwellen oder Simulationen entstehen erst auf deinen manuellen Start.
- Der letzte manuelle Bericht und die automatische Newsprüfung haben getrennte Zeitangaben.
- Der bestehende Newsbot und Telegram bleiben mit ihren bisherigen Quellen, Zeitplänen und gegebenenfalls eigenen Kontingenten aktiv.

Die gezielte zusätzliche RSS-Suche behält ihren bisherigen sechs Stunden langen Cache und ihre Begrenzung pro Monitorlauf. Ein erfolgreicher Prüflauf behauptet weder vollständige Nachrichtenabdeckung noch einen frisch geladenen Börsenkurs.

## Alternative: SQL und Function manuell aktualisieren

Bei bereits vollständig installiertem V40 im Supabase SQL Editor **setup-v41-manual-analysis.sql** ausführen. Bei älterer vorhandener Depotinstallation **setup-v41-depotupdate.sql** verwenden. **setup-v41-gesamtupdate.sql** enthält zusätzlich die bisherigen Deep-/Benchmark-/WKN-/unabhängigen Erweiterungen und ist ein Update einer vorhandenen Basisinstallation.

Danach mit vorhandenem Supabase CLI-Zugang:

```bash
supabase functions deploy review-investments --project-ref DEINE_PROJEKTKENNUNG --no-verify-jwt
```

Die Function prüft Anmeldung und Cron-Berechtigung selbst. Bestehende Newsbot-Functions nicht neu einrichten. Ist der separate Depotmonitor bereits aktiv, ist keine neue Zeitplanung erforderlich. Die Website anschließend mit den vollständigen V41-Dateien veröffentlichen.
