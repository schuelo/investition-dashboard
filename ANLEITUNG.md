# Investition 1.3.0 · Installieren ohne Terminal

Neu: **Radar** als vierter Bereich. Details und Quellen in RADAR.md. Kursversorgung und Charts: KURSE-UND-CHARTS.md.

Beim **Update von 1.x** bleiben die Daten erhalten. Keine Tabellen löschen und Altbestände nicht erneut übernehmen.

1. Das äußere Download-ZIP vollständig entpacken.
2. Dein bestehendes GitHub-Repository öffnen, Branch `main`, **Code → Add file → Upload files**.
3. Aus dem entpackten Ordner **den Ordner `.github` und die Datei `investition-paket.zip` gemeinsam** in die Uploadfläche ziehen. Nicht den übergeordneten Ordner hochladen. Die innere ZIP-Datei nicht entpacken: Der Workflow erledigt das.
4. Vor dem Commit prüfen: GitHub muss `investition-paket.zip` direkt im Hauptverzeichnis und `.github/workflows/investition-einfach-installieren.yml` anzeigen. **Commit changes** wählen.
5. **Actions → Investition einfach installieren → Run workflow → Run workflow**.
6. Nach Erfolg die Website-Adresse in der Zusammenfassung öffnen. Die Anmeldung muss **1.3.0** anzeigen. **Radar → Quellen** nach dem ersten Viertelstundentakt prüfen. Nur beim erstmaligen Umstieg von den alten V-Versionen: **Verwaltung → Alte Daten übernehmen** und Mengen prüfen.

Auf deinem PC sind weder Node.js noch GitHub Desktop oder PowerShell erforderlich. Einziger neuer Workflow: `Investition einfach installieren`. Das Paket ist vollständig; es lädt keinen Projektcode aus einem fremden Repository.

## Vorhandene Einrichtung

Der bisherige GitHub-Secret `SUPABASE_ACCESS_TOKEN` wird weiterverwendet. Fehlt er oder ist er abgelaufen, unter Settings → Secrets and variables → Actions hinterlegen/erneuern. Es handelt sich um einen persönlichen Supabase-Management-Token, nicht den öffentlichen Projektschlüssel. Geheimwerte niemals als Datei hochladen.

Unter Settings → Pages muss die Quelle **GitHub Actions** eingestellt sein. Diese einmalige Kontoeinstellung kann der normale Workflow-Token nicht erstmalig freischalten. Wenn Pages bisher schon über Actions lief, ist nichts zu ändern. Der Workflow prüft das vor Änderungen an der Datenbank. Bei einem anderen Supabase-Projekt `SUPABASE_PROJECT_ID` und `SUPABASE_PUBLIC_KEY` konfigurieren; das bisherige Projekt ist vorbelegt.

Für den Hintergrundbetrieb benötigt Supabase pg_cron, pg_net und Vault. Der Workflow richtet den Job **investition-radar** und sein separates Geheimnis bei verfügbarem Vault ein. Es sind keine zusätzlichen API-Schlüssel für den Radar nötig. Nach dem ersten Lauf unter **Radar → Quellen** auf den letzten Hintergrundaufruf und die einzelnen Quellen achten. Bei ausgeschaltetem Job wird nur in der geöffneten Radaransicht recherchiert.

Der vorhandene Newsmonitor hat einen eigenen Zeitplan und benötigt weiterhin das bisherige passende Cron-Secret. Eine Warnung zu diesem älteren Secret bedeutet nicht, dass der neue Radar inaktiv ist. Siehe RADAR.md für die Unterscheidung.

## Was wird bereinigt und gesichert?

Vor Änderungen erstellt der Workflow ein ZIP des eingecheckten Repository-Stands als Download-Artefakt im jeweiligen Action-Lauf (30 Tage). Die Git-Historie bleibt zusätzlich erhalten. Das ist **keine Sicherung der Supabase-Datenbank und keine Sicherung von Secrets**.

Der Neubau wird in einen separaten, leeren Runner-Ordner entpackt, dort geprüft und allein veröffentlicht. Alte Dateien können dadurch nicht in die veröffentlichte Website gelangen. Sie werden im Repository bewusst nicht automatisch gelöscht. Nach erfolgreicher Website-Veröffentlichung werden ausschließlich bekannte alte Dashboard-Workflows deaktiviert. Der neue Installer, unbekannte eigene Workflows und `deploy-supabase-functions.yml` bleiben erhalten. Vorhandene Telegram-Funktionen und Depotdaten werden nicht gelöscht.

Falls GitHub das Deaktivieren verweigert, zeigt die Zusammenfassung eine Warnung. Unter Actions die betroffenen alten Dashboard-Workflows öffnen → Menü … → Disable workflow. Unbekannte eigene oder bereits laufende alte Deployments werden nicht automatisch abgebrochen. Während der Installation keine anderen Deployments starten.

Zum Wiederherstellen eines Workflows: Actions → betreffenden Workflow auswählen → Enable workflow. Für Website-Rückkehr den bisherigen Deploymentweg nutzen; keine Datenbanktabellen löschen.

## Ergebnis und Grenzen der Prüfung

122 automatisierte Tests bestanden, darunter Quellenlimits, Kalenderdaten, Zuordnung, Eigentümertrennung, Zeitplan, manuelle Berichte und Paketentpackung. Die echten GitHub-/Supabase-Zugänge wurden hier nicht verwendet. Installation und der tatsächliche Hintergrundlauf müssen in deinem Projekt bestätigt werden.

Falls „Run workflow“ fehlt: prüfen, ob `.github/workflows/investition-einfach-installieren.yml` auf dem Standardbranch liegt und Actions erlaubt sind. Falls der Paketvergleich fehlschlägt: Workflow und innere ZIP immer aus demselben Download gemeinsam ersetzen.

Technische Referenzen: https://docs.github.com/en/rest/actions/workflows und https://github.com/actions/configure-pages/blob/main/action.yml
