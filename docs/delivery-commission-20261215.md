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

## Konkrete Integrationsgrenze

Main bietet für normale Lieferbestellungen derzeit nur
`/api/v1/delivery-portal/test-order` in `server/pos-delivery-catalog.js` an.
Dieser legt `shop_pickup_test`-Bestellungen ohne Onlinezahlung an. Der vorhandene
Mollie-Adapter `save-taste-test-payments.js` gehört ausschließlich Save & Taste.
Er ist keine Zahlungsanbindung für den normalen Lieferdienst und wird nicht
umgewidmet. Es existiert hier kein produktiver Lieferdienst-Payment-Lifecycle,
an den ein vertrauenswürdiger Einzug angeschlossen werden könnte.

Die neue Berechnung ist deshalb ausdrücklich noch kein dauerhafter Ledger,
keine Rechnungsstellung und kein Einzugsdienst. Sie wird nicht aus öffentlichen
Kundeneingaben aufgerufen. Für die Vollintegration fehlen Produktionscheckout,
transaktional gespeicherte Provisionssnapshots, bestätigte Providerereignisse,
Erstattungszuordnungen und dauerhafte idempotente Einzugs-/Abrechnungsvorgänge.
Unklare Providerantworten müssen vor einem weiteren Einzug abgeglichen werden.
Spätere Stornos abgeschlossener Monatsabrechnungen benötigen eine neue
Gutschrift mit Referenz auf die ursprüngliche Abrechnung, keine Änderung des
abgeschlossenen Dokuments. Keine historischen POS-/Testumsätze nachberechnen.

## Prüfung

`node --test server/delivery-commission.test.js server/delivery-commission-core.test.js`
prüft Berechtigungen, Revisionen, 0 %, Spartenabgrenzung, Satzbindung,
Teil-/Vollerstattungen, Stornos, Rundung, Zahlungsvoraussetzung und Monatsgrenzen.
Keine reale Bestellung oder Zahlung wird für diese Prüfung ausgelöst.
