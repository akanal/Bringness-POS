# Lieferdienst-Provision — 15.12.2026

Bestätigter Auftrag: ausschließlich normaler Bringness-Lieferdienst, zunächst
0 %, später veränderbar. Bezahlte Onlinebestellungen möglichst direkt abrechnen,
Barzahlungen monatlich, Stornos berücksichtigen. Bei 0 % kein Einzug.

## Vorhandener und ergänzter Stand

Der bisherige Branch `feature/delivery-commission-zero` enthält den geschützten
Plattformadmin-Endpunkt, eine Einstellung mit Revision und Änderungsprotokoll
sowie die Anzeige unter Lieferdienst. Er wurde unverändert übernommen.
Der gespeicherte Satz ist weiterhin ein geplanter Satz; die aktive Provision
bleibt 0 %. Speichern aktiviert keinen Zahlungsauftrag.

`server/delivery-commission-core.js` ergänzt die Berechnungsgrundlage:

- Unveränderlicher Satz-/Revisionssnapshot je künftigem Produktionsauftrag.
- Ausschließlich normale Live-Lieferbestellungen; Test, Abholung, POS,
  Marktplatz, Save & Taste und AI werden ausgeschlossen.
- Nur bestätigte bezahlte Bestellungen ergeben eine Forderung. Zielsaldo minus
  bereits bestätigter Einzug vermeidet einen erneuten vollen Provisionsbetrag.
- Teil-/Vollerstattungen und Stornos ergeben eine Gutschrift oder einen
  verminderten Zielsaldo. Centbeträge werden mit Integer-/BigInt-Rechnung gerundet.
- Barabrechnungen getrennt nach Betrieb und Zahlungsmonat in Europe/Berlin;
  Forderungen und Gutschriften bleiben einzeln sichtbar.

Die Nettowarenbasis stammt aus dem bisherigen Entwurf, nicht aus einer neuen
Eigentümerentscheidung. Sie ist vor einer positiven kommerziellen Aktivierung
mit den Vertrags-/Steuerangaben abzugleichen. Die Berechnung enthält keine
Rechnungsumsatzsteuer. Keine Liefergebühren, Pfand oder Trinkgelder einbeziehen.

## Dauerhafte Speicherung und Einzugsvorbereitung

`server/delivery-commission-ledger.js` ergänzt getrennte PostgreSQL-Tabellen
für unveränderliche Auftragsstände, Ereignisse, Forderungsbewegungen,
Monatsabrechnungen und vorbereitete Onlineeinzüge. Die Tabellen werden beim
Serverstart idempotent angelegt. Es gibt keinen öffentlichen Schreibendpunkt
und keinen aktiven Einzugsworker.

- `freezeConfiguredDeliveryCommission` ist der vorgesehene interne
  Checkout-Einstieg. Er übernimmt ausschließlich den effektiven Satz 0 %.
  Ein positiver geplanter Adminsatz aktiviert keine Forderung. Bereits
  eingefrorene Aufträge behalten auch bei geänderter Einstellung ihren Stand.
- `freezeDeliveryCommission` muss in der Transaktion des künftigen
  Produktionscheckouts aufgerufen werden. Der primitive Einstieg dient auch
  synthetischen Tests positiver Sätze; er ersetzt keine kommerzielle Aktivierung.
- Ereignisse sind an Betrieb, Auftrag und Zahlungsreferenz gebunden.
  Ereigniskennung und Fingerprint verhindern doppelte oder widersprüchliche
  Verarbeitung. Auftragsstand, Ereignis und Forderungsbewegung werden atomar
  gespeichert. Rückläufige kumulative Erstattungen werden zum Abgleich abgelehnt.
- Ein echter Betriebsdatensatz als Sperre serialisiert Ereignisse,
  Monatsabschluss und Einzugsvorbereitung. Fremde Betriebe bleiben getrennt.
- Barabrechnungen können nur für vergangene Berliner Monate abgeschlossen
  werden. Der unveränderliche Stand enthält die einzelnen Bewegungen. Später
  empfangene Stornos werden im Empfangsmonat als neue Gutschrift gebucht,
  einschließlich Referenz zur ursprünglichen Abrechnung. Der ursprüngliche
  Zahlungsmonat bleibt zusätzlich erkennbar. Verspätete noch nicht abgerechnete
  Bewegungen werden in den nächsten Abschluss übernommen.
- Onlineeinzüge erhalten eine dauerhafte UUID als Idempotenzkennung. Solange
  ein Vorgang offen oder sein Ergebnis unklar ist, erzeugt ein erneuter Aufruf
  keinen zweiten Vorgang. Eine Bestätigung muss Zahlungsreferenz, Betrieb,
  Live-Modus, EUR, Richtung, Betrag und Vorgangskennung exakt bestätigen.
  Dieselbe Anbieterreferenz darf nicht zweimal verwendet werden. Zwischenzeitliche
  Stornos werden nach Klärung eines bereits begonnenen Einzugs gutgeschrieben.
- Die Bestätigungsfunktion ist eine interne Persistenzfunktion, kein Nachweis
  der Echtheit fremder Daten. Der fehlende Zahlungsadapter muss den Nachweis
  zuvor unmittelbar vom richtigen Anbieter-/Händlerkonto überprüfen.

Die gespeicherten Abrechnungen sind interne Nettoprovisionsaufstellungen,
keine steuerlichen Rechnungen. Für 0 % werden weder Forderungsbewegungen
noch Onlineeinzugsaufträge erzeugt.

## Konkrete Integrationsgrenze

Main bietet für normale Lieferbestellungen derzeit nur
`/api/v1/delivery-portal/test-order` in `server/pos-delivery-catalog.js` an.
Dieser legt `shop_pickup_test`-Bestellungen ohne Onlinezahlung an. Der vorhandene
Mollie-Adapter `save-taste-test-payments.js` gehört ausschließlich Save & Taste.
Er ist keine Zahlungsanbindung für den normalen Lieferdienst und wird nicht
umgewidmet. Es existiert hier kein produktiver Lieferdienst-Payment-Lifecycle,
an den ein vertrauenswürdiger Einzug angeschlossen werden könnte.

Die neue Berechnung und Persistenz bieten noch keine Rechnungsstellung und
keinen ausführenden Einzugsdienst. Für die Vollintegration fehlen der
Produktionscheckout, dessen tatsächliche Anbindung an die neue Persistenz,
authentifizierte Providerereignisse, Erstattungszuordnungen und ein ausführender
Anbieteradapter. Die Einstellung und die Tabellen allein aktivieren keinen Einzug.
Unklare Providerantworten müssen vor einem weiteren Einzug abgeglichen werden.
Spätere Stornos abgeschlossener Monatsabrechnungen benötigen eine neue
Gutschrift mit Referenz auf die ursprüngliche Abrechnung, keine Änderung des
abgeschlossenen Dokuments. Keine historischen POS-/Testumsätze nachberechnen.

## Prüfung

`node --test server/delivery-commission.test.js server/delivery-commission-core.test.js`
prüft Berechtigungen, Revisionen, 0 %, Spartenabgrenzung, Satzbindung,
Teil-/Vollerstattungen, Stornos, Rundung, Zahlungsvoraussetzung und Monatsgrenzen.
Keine reale Bestellung oder Zahlung wird für diese Prüfung ausgelöst.


Die Datenbanktests `server/delivery-commission-ledger-pg.test.js` laufen im
Payment-CI sowohl mit PGlite als auch PostgreSQL 16. Sie prüfen echte
Transaktionen, Rollback nach fehlgeschlagenem Buchungsschritt, Prozess-/Datenbank-
Neustart, Ereigniswiederholung, Mandantenbindung, unveränderliche Abschlüsse,
spätere Stornogutschriften und unklare Onlineeinzüge. Der PostgreSQL-Lauf prüft
zusätzlich gleichzeitig eintreffende Ereignisse und Einzugsvorbereitungen.
Die PGlite-Abhängigkeit bleibt ausschließlich im isolierten Testjob.
