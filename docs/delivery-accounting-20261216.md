# Geschützte Lieferabrechnung — 16.12.2026

Auftrag: interne Vorschau unter Mehr → Einstellungen → Zahlung & Buchhaltung →
Abrechnung · Lieferdienst. Der Eigentümer hat anschließend ausdrücklich die
Veröffentlichung beauftragt; nach bestandenen GitHub-Prüfungen den vorhandenen
Netcup-Ablauf für POS verwenden.

Die lesende API `/api/v1/pos/delivery-accounting?restaurantId=…&period=YYYY-MM`
verwendet die vorhandenen Provisionsaufträge, Bewegungen und abgeschlossenen
Barabrechnungen. Berechtigt sind ausschließlich aktive Owner-/Admin-Konten des
Betriebs mit aktueller Sitzung und daran gebundener Verwaltungs-PIN-Freigabe.
Kellner, Kassierer, Fahrer und fremde Firmen erhalten auch beim direkten Aufruf
keine Daten. Die Rollen-, Sitzungs-, Betriebs- und PIN-Prüfung erfolgt innerhalb
der Lesetransaktion vor und nach den Abfragen; Antworten sind `no-store`.

Die Ansicht zeigt Aufträge nach Berliner Zahlungsmonat mit ihrem aktuellen
Provisionsstand sowie Forderungen/Gutschriften nach Buchungsmonat und die
vorhandene abgeschlossene Barabrechnung des gewählten Monats. Stornierte zuvor
bezahlte Aufträge bleiben sichtbar; unbezahlte Aufträge erzeugen keine
Zahlungsmonatssumme. Einzelansichten sind auf jeweils 100 Einträge begrenzt und
kennzeichnen weitere Daten, Summen berücksichtigen alle passenden Aufträge.
Keine Historie aus POS-/Testumsätzen erfinden. Keine Zahlungsreferenzen oder
Providergeheimnisse an den Client geben.

Die aktive Provision bleibt 0 %. Keine Forderung, Monatsabschluss, Anbieteraktion,
Zahlung oder steuerliche Rechnung wird durch das Anzeigen ausgelöst. Es handelt
sich ausschließlich um eine interne Nettoprovisionsübersicht. Die bestehende
geplante Plattform-Provision und kommerziellen Aktivierungsgrenzen bleiben erhalten.

Zeitraumwechsel, Schließen und verspätete Antworten können keine alten Daten
zurückbringen. Konto-/Betriebswechsel und Logout entfernen die Anzeige. Bestehende
PIN-Sperre der Einstellungen bleibt maßgeblich; kein neuer Kellnereinstieg.
Download-/Offlineversionen laden diese Bedienung nicht.

## Prüfung

- `npm test`: 819 Tests erfolgreich, keine Fehler oder Auslassungen.
- `node server/ai-tests/delivery-accounting.mjs`: tatsächliche eingebettete
  PostgreSQL-Abfragen und DOM-Bedienung. Rollen/PIN/Sitzungsbindung,
  Mandantentrennung, Berlin-Monatsgrenzen, 0 %, Teilrückzahlung/Vollstorno,
  ausschließlich lesende Anzeige, HTML-Escaping und verspätete Antworten geprüft.
- Die neue gezielte Prüfung ist in den bestehenden Payment-CI-Workflow integriert.
- Separate Vorschau verwendet ausschließlich gekennzeichnete synthetische Daten.

Veröffentlichungsnachweis erst nach erfolgreichen CI-/Netcup-Läufen und Live-Abgleich ergänzen.


## Veröffentlichung nachgewiesen — 16.12.2026

- PR519: https://github.com/akanal/Bringness-POS/pull/519
- Featurekopf `c3d107a5fcae4afbdf7bdf45c6dfb1db3c5b8d18`, geprüfter Quellbaum
  `7ef424519b6c66d9bca9060313d1cfcba400dcc6`.
- Alle acht PR-Prüfabläufe erfolgreich: Checks49816456649,
  Release49816456704, Farben49816456588, isolierter Stack49816456673,
  Payment49816456679, Center49816456600, POS/AI49816456613,
  Shop49816456623. Neue Accounting-SQL-/DOM-Prüfung auch im Payment-CI bestanden.
- Merge `c23b095209e2eb54803a2c9092d5da54fd8f836b` enthält exakt denselben
  geprüften Quellbaum. Netcup49817901365/job153492036451 bestätigt
  `pos deployed` für exakt diese Revision. Vorheriger Container und
  Datenbanksicherung laut authentifiziertem Protokoll erhalten.
- Live `/pos/`200 lädt `delivery-accounting.js?v=20261216`;
  Controller200 und bytegleich zur geprüften Quelle
  (SHA256 a46a5670f8ffd7886455040ab4b3bc4a021397079be0b435f16bc76fa3733e90).
  Die API verweigert ohne Anmeldung mit401/no-store. Health200,
  status:ok/database:ok. Keine produktiven Testaufträge, Zahlungen oder
  Kunden-/Lizenzänderungen zur Abnahme ausgeführt.
- Einstieg: Mehr → Einstellungen → Zahlung & Buchhaltung →
  Abrechnung · Lieferdienst. Rollen-/Betriebs-/PIN-Prüfung bleibt maßgeblich;
  die Menüposition allein ist kein Zugriffsschutz. Provision weiterhin0%.
