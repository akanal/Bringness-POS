# Mollie am Direktverkauf und im Lieferdienst

## Freigabe je Betrieb

Der Direktverkauf verwendet die bestehende Auswahl „Karte“. Für die technische Zuordnung dient das geschützte Servergeheimnis `POS_MOLLIE_TERMINALS`. Es enthält ein JSON-Objekt mit der Standort-UUID als Schlüssel. Jeder Eintrag enthält `companyId`, `profileId`, `terminalId`, den profilspezifischen Mollie-Händler-API-Schlüssel in `key` und das boolesche Feld `enabled`. Der Standort muss zur Firma gehören. Nur nach dokumentierter Zustimmung des Betriebs aktivieren. Keine Schlüssel in Tickets, Browser, Quellcode oder Protokolle übernehmen.

Die Anwendung prüft das aktive Livegerät und dessen Profil vor der ersten Zahlungsanforderung. Der Server reserviert eine eindeutige Kennung vor dem Senden. Nach einer ausgebliebenen Antwort im gleichen Kassenfenster denselben Vorgang abgleichen. Die Suche untersucht die letzten 100 Zahlungen. Bei unklarem Ausgang bleibt das Terminal gesperrt. Offene Reservierungen mit Mollie anhand der Auftragskennung abgleichen. Kein erneutes Kassieren oder Löschen von Reservierungen. Bei Preis-, Steuer-, Lizenz- oder Bestandsänderungen vor der Verbuchung kann eine händische Prüfung erforderlich sein.

Die Terminalfunktion gilt für den Direktverkauf mit einer Kartenzahlung. Tischabschluss, geparkte Bons, Händlerverkauf, Pfandrücknahme und Mischzahlungen sind ausgenommen. Ein aktiver Lagerablauf mit obligatorischer Bestellannahme sperrt direkte Zahlungsanforderungen.

Im Lieferdienst bleibt die Onlinefreigabe getrennt. Der Inhaber prüft unter POS → Einstellungen → Lieferdienst die OAuth-Verbindung und das Liveprofil und bestätigt die Aktivierung für den Standort. Ältere Verbindungen können eine erneute Autorisierung für die Rechte `onboarding.read` und `refunds.read` benötigen. Offene Zahlungen vor einem Kontowechsel klären.

## Erstattungen und Rückbuchungen

Die Server-API setzt eine aktive Inhaber- oder Administratorsitzung voraus. POST benötigt zusätzlich eine gültige, an diese Sitzung gebundene Verwaltungs-PIN-Freigabe in `x-personnel-unlock`. Der Server erlaubt Geldbewegungen nur für die in `MOLLIE_REFUND_LOCATIONS` explizit freigegebenen Standort-UUIDs, durch Kommas ohne Leerzeichen getrennt. Für den Lieferdienst ist dann auch `refunds.write` erforderlich. Die isolierte Vorschau bleibt gesperrt.

* `POST /api/v1/receipts/{receiptId}/mollie-refunds` nimmt `confirm` mit dem Wert true, eine dauerhafte UUID in `requestKey`, den positiven Centbetrag `amountCents` und `reason` entgegen. Dieser Aufruf kann echtes Geld zurückzahlen. Bei unklarer Antwort den identischen Auftrag abgleichen. Die Hintergrundprüfung liest nur. Wenn die erste Antwort fehlt und kein eindeutiger Anbieterbeleg vorliegt, bleibt der Vorgang gesperrt.
* `GET /api/v1/receipts/{receiptId}/mollie-credits` liefert die Originalpositionen, den Abgleich und interne Gutschriften. Der Betrag `refunded_cents` ist kumulativ. Nur die jeweiligen neuen Zeilen in `lines` summieren.
* `POST /api/v1/receipts/{receiptId}/mollie-credits` ordnet bestätigte Teilerstattungen den Originalpositionen zu. `refundedCents` enthält den kumulativen Anbieterbetrag. `lines` enthält pro betroffener Originalposition die `itemId` und den neu gutzuschreibenden Bruttobetrag `grossCents`. Eine vollständige Erstattung schreibt die Restpositionen automatisch gut. Steuer und Warenprovision folgen den ursprünglichen Positionen. Eine reine Rückbuchung bewirkt keine automatische steuerliche Stornierung.

Die API ergänzt keine Bedienelemente. Uneindeutige Beträge, fehlende Leserechte, weitere Ergebnisseiten und Widersprüche erfordern Prüfung. Lieferaufträge im Status `payment_review` bleiben für die Ausgabe gesperrt. Rückbuchung und Aufhebung werden separat erfasst. Interne Gutschriften ersetzen weder eine fiskalische Abnahme noch eine TSE-Signatur oder eine physische Pfandrücknahme.

## Abnahme vor Produktivbetrieb

Zu prüfen sind die echte Standortzuordnung, das Gerät, Anbieterrechte, Händlerfreigabe, genehmigte Testfälle für Zahlung und Erstattung, Originalbeleg, Gutschrift, Zahlungseingang, Abrechnung und fiskalischer Export. Lokale Tests verwenden ausschließlich simulierte Mollie-Antworten.

[Mollie-Terminals](https://docs.mollie.com/docs/integrating-mollie-terminals) · [Erstattung](https://docs.mollie.com/reference/create-refund) · [Rückbuchungen](https://docs.mollie.com/reference/list-payment-chargebacks)
