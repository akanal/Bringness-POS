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
