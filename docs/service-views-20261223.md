# Service: Startseite und POS als getrennte Ansichten

Der Inhaber bestätigt, dass das bloße Scrollen von der persönlichen Startseite zum darunterliegenden POS unerwünscht ist. Die bestehende Service-App zeigt jetzt entweder die Startseite oder den gewählten POS-/Standby-Bereich, ohne Neugestaltung der vorhandenen Inhalte. Ein sichtbarer Zurückknopf und die Browser-/Android-Zurücknavigation führen zurück. Wiederholtes Bootstrap-Polling erhält die gewählte Ansicht; Abmelden und Kontowechsel verwerfen sie.

Die bestehenden hidden-Attribute der operativen Bereiche bleiben an den maßgeblichen Dienststatus gebunden. Die Darstellung trennt die Ansichten per CSS, damit Aufgaben-/Dienstplanung-/Präsenzlogik ihre bisherigen Freigaben behält. Nicht eingestempelte Nutzer erhalten weiterhin ausschließlich den bisherigen Standby-Bereich und können nicht bestellen. Entwürfe, unbestätigte Übertragungen und Sitzungs-/Modulregeln bleiben erhalten. Keine echten Personal-, Bestell- oder Finanzdaten zu Testzwecken verändern.

Der Inhaber bestätigt: Mit „Display und Mein Display“ ist die Dopplung „Dienstplan / Mein Dienstplan“ gemeint. Die zusätzliche Dienstplan-Kachel entfällt. Der vorhandene Titel „Mein Dienstplan“ öffnet als einziger Startseiten-Einstieg die vollständige eigene Dienstübersicht. Die restlichen drei Kacheln und ihre bisherigen Farben bleiben erhalten. Keine Änderung an Kassen-/Kundenbildschirmfunktionen.

Prüfungen: service-home-ui, service-repair-ui sowie bestehende Service-/Entwurfs-/Standby-Regressionen. Der native Service-Test prüft bei390/768/1280px in Chromium/WebKit: operativer Bereich initial unsichtbar, POS nach Auswahl allein sichtbar, Auswahl bleibt nach Bootstrap erhalten, Browser-Zurück und sichtbarer Zurückknopf zeigen wieder die Startseite. Veröffentlichung und Live-Abgleich erst nach erfolgreicher CI über den bestehenden Netcup-Weg.


## Verifizierte Veröffentlichung

PR557, Feature `03a53feb1ac3073916099bf4c77d0bfacac0a2cd`. Alle fünf PR-Prüfläufe erfolgreich: Bringness checks51292963132, POS release51292963117, isolierte Anwendung51292963049, Center Chromium/WebKit51292963064 und POS/AI51292963356. Jeweils390/768/1280px in den nativen Service-Browserprüfungen, einschließlich separater Sichtbarkeit, erhaltener Ansicht nach Bootstrap, Browser-Zurück, sichtbarem Zurückknopf, einzelnem Dienstplan-Einstieg und fehlendem Überstand auch im POS-Kopf.

Squash-Merge `78640fcb7c201e372690b483bd60ef659d5e7010` am23.12.2026 um10:11 Uhr Europe/Berlin durch Netcup51293985581/job158452017603 erfolgreich authentifiziert veröffentlicht. Vorheriger Container und Datenbankbackup laut Serverprotokoll erhalten. Lokaler Indexbaum und Mergebaum identisch: `08e57afbbb1e5e6540b39792fbe37f8547fb9eb0`.

Live `/service/` liefert200 mit genau einem Dienstplan-Einstieg, dem Zurückknopf und neuen Versionsreferenzen. `home.js`, `home.css` und `navigation.js` bytegleich mit dem geprüften Quellstand. Health200/status:ok/database:ok/waiterPush:ready. Keine produktiven Mitarbeiter-, Bestell- oder Finanzfixtures angelegt; keine neue authentifizierte Live-Mitarbeitersitzung oder physische Handy-Abnahme behaupten. Laufende App/Browserseite neu laden, damit neue HTML-/CSS-/Skriptversionen geladen werden.
