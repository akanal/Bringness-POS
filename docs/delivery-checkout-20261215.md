# Normaler Lieferdienst: Onlinebestellung und Händlerzahlung

## Verhalten

Der normale Onlinecheckout verwendet die bestehenden geschützten Delivery-OAuth-
Zugangsdaten. Seine Aktivierung ist unabhängig vom Save-&-Taste-Testschalter;
Save-&-Taste-Testzahlungen bleiben an ihren bisherigen Schalter gebunden.

Der bisher fehlende normale Onlinecheckout ist mit dem vorhandenen
Mollie-OAuth-Adapter und der Provisionspersistenz verbunden. Neue Freigaben sind
standardmäßig aus. Ein angemeldeter Inhaber/Administrator kann unter
POS → Einstellungen → Lieferdienst → Online-Zahlung ausdrücklich aktivieren,
nachdem das verbundene Händlerkonto verifiziert und dessen Live-Zahlungsempfang
vom Anbieter bestätigt wurde. Die Oberfläche bietet die vorhandene
Mollie-Verbindung bzw. Profilprüfung auch direkt in diesem Bereich an.
Der Steuersatz einer berechneten Liefergebühr muss vom Betrieb ausgewählt werden;
der Code leitet ihn nicht aus einem gemischten Warenkorb ab.

Die aktive Bringness-Provision bleibt 0 %. Der Checkout friert den effektiven
Nullsatz ein, nicht einen positiv gespeicherten geplanten Adminsatz. Er sendet
keine Application Fee, kein Routing, kein Abo und keinen Abbuchungsauftrag im
Namen der Plattform. Die Zahlung verwendet ausschließlich das verifizierte
OAuth-Händlerkonto des Betriebs. Eine Bereitschaftsprüfung ist kein
Auszahlungsnachweis. Keine bestehenden Betriebe werden beim Deployment aktiviert.

## Bestellablauf

- `POST /api/v1/delivery-portal/checkout` benötigt ein bestehendes Kundenkonto,
  den Shop-Ursprung, JSON und eine stabile Bestellkennung. Ein anderer Kunde kann
  weder Bestellung noch Status übernehmen. Kundendaten erscheinen nicht im URL.
- Der Server prüft Freigabe und unveränderte Händlerbindung, aktuelle
  Artikel/Preise/Steuern/Verfügbarkeit, Öffnungszeiten, Mindestbestellwert,
  Pfand und Liefergebühr. Preise oder Provisionssätze aus dem Browser werden
  nicht als Geschäftsgrundlage übernommen. Produkt und Kategorie müssen zum
  Betrieb und zur Bestellart gehören.
- Für Lieferungen löst der Server die vollständige Postadresse über den schon
  im Projekt verwendeten Photon-Anbieter erneut auf. Nur ein eindeutiger
  Treffer für deutsche Straße, Hausnummer, PLZ und Ort wird akzeptiert.
  Browserkoordinaten autorisieren keinen Lieferradius. Der Empfängername wird
  nicht an den Geocoding-Anbieter übermittelt. Ein Treffer ist keine amtliche
  Zustellbarkeitsgarantie; unklare Treffer stoppen den Checkout vor Zahlung.
- Vor dem Anbieteraufruf werden Bestellung, Warenkorb und Satz dauerhaft
  reserviert. Pro Kunde/Betrieb gibt es höchstens einen offenen Zahlvorgang.
  Dieselbe Bestellkennung liefert den bestehenden Stand zurück; geänderte
  Warenkorbdaten kollidieren ausdrücklich. Ein neues Schlüsselwort umgeht
  keinen bereits offenen Vorgang. Die Kundenoberfläche bietet dessen Status an.
- Nur der erste reservierende Aufruf erzeugt eine Mollie-Zahlung. Verlorene
  Antworten führen zu einem unklaren, dauerhaft gespeicherten Stand. Weder
  Kundenwiederholungen, Statusabrufe, Webhooks noch Worker erzeugen einen
  zweiten Payment-POST. Wiederherstellung liest maximal vier Seiten mit je
  250 Zahlungen des exakt gebundenen Händlerprofils und prüft Metadaten,
  Zahlungsmodus und Betrag. Mehrdeutige oder nicht gefundene Ergebnisse bleiben
  zum Abgleich stehen. Das vermeidet einen erneuten POST nach Ablauf der
  begrenzten Anbieter-Idempotenzfrist.
- `payment-notification` akzeptiert ausschließlich eine begrenzte
  formkodierte Zahlungskennung als Wecksignal. Der Anbieterstatus wird danach
  über das gespeicherte OAuth-Konto gelesen; der Webhookbody oder die
  Browserrückkehr beweisen keine Zahlung. Ein Hintergrundabgleich verarbeitet
  auch Kunden, die nicht zur Website zurückkehren.
- Erst ein passender serverseitig gelesener Live-Zahlungsnachweis erzeugt in
  einer Transaktion Auftrag, Artikel/Pfand/Lieferpositionen, Zahlung, Beleg und
  Kundenhistorie. Bei einem Fehler rollen diese Verkaufseinträge gemeinsam
  zurück. Der ursprüngliche Zahlvorgang bleibt zur Wiederherstellung erhalten.
- Die Provisionsübernahme folgt über den dauerhaften `commission_recorded`-
  Zustand und die deduplizierte Anbieter-Zahlungskennung. Ein Ausfall zwischen
  Verkauf und Provisionsübernahme wird erneut verarbeitet, ohne den Verkauf
  zu wiederholen. Bei 0 % entstehen keine Provisionsforderungen/Einzüge.
- `shop_delivery_live` erscheint bezahlt in der Küche. Berechtigte
  Inhaber/Administratoren/Manager können Lieferadresse lesen, bereit markieren
  und anschließend als abgeholt/geliefert abschließen. Die Zahlung wird dabei
  nicht erneut kassiert. Kunden sehen den entsprechenden Fortschritt.

## Grenzen und Wiederherstellung

Belege verwenden den bestehenden Belegpfad und dessen Fiskalisierungsstatus;
der neue Checkout behauptet keine neue TSE-Signierung oder Zertifizierung.
Die Warenverfügbarkeit wird zum Checkout geprüft; dieser Block ist keine neue
physische Lagerreservierungs- oder automatische Erstattungsfunktion.

Refunds, Chargebacks oder widersprüchliche Zahlungsbelege werden vom strengen
Anbieteradapter zum Abgleich abgelehnt. Ein bereits übernommener Auftrag wird
in diesen erkannten Fällen auf `payment_review` gesetzt und kann nicht weiter
als bereit/abgeschlossen markiert werden. Es werden keine Nettowerte aus
Bruttoerstattungen erfunden und keine weiteren Geldbewegungen ausgelöst.
Die ursprünglichen Belege bleiben erhalten. Automatische Anbietererstattungen,
Positionszuordnungen für Teilgutschriften und positive Provisionsaktivierung
bleiben separate Integrationsarbeit.

Offene/unklare Zahlungen und aktuelle bezahlte Bestellungen blockieren den
Austausch der gebundenen Händlerverbindung. Deaktivieren neuer Bestellungen
ist möglich, ohne das Auslesen bestehender Zahlvorgänge zu sperren.
Nicht gefundene unklare Zahlungen werden nicht automatisch als unbezahlt
freigegeben. Eine begrenzte Listensuche kann die Nichtexistenz einer Zahlung
nicht beweisen. Bei Anbieter-/Adressausfall bleibt der Vorgang ungeklärt oder
der Checkout vor dem Payment geschlossen.

## Prüfungen und Primärquellen

- `server/delivery-checkout-pg.test.js`: ausdrückliche Freigabe,
  Rollen/Mandanten/Revisionen, identische Wiederholung, konkurrierende
  PostgreSQL-Anfragen, verlorene Anbieterantwort, Wiederherstellung nach
  längerer Unterbrechung, Verkaufsrollback, exakte Summen und Nullprovision.
- `server/ai-tests/delivery-online-ui.mjs`: initial nicht angekreuzte
  Aktivierung, PIN, Revisionen, Doppelklick, veraltete Betriebsantwort und
  Sichtbarkeit bezahlter Onlineaufträge in der Küche.
- Bestehende Lieferkatalog-/Kunden-/Mollie- und Provisionsregressionen.
- Mollie: [Zahlungen auflisten](https://docs.mollie.com/reference/list-payments),
  [API-Idempotenz](https://docs.mollie.com/reference/api-idempotency),
  [Zahlungsbestätigung vor Erfüllung](https://docs.mollie.com/docs/triggering-fulfilment).
  Am 15.12.2026 geprüft: OAuth-Listenabfragen sind profilgebunden, Seiten sind
  begrenzt und Idempotenzschlüssel ersetzen keine dauerhafte lokale Sperre.

Keine reale Händlerfreigabe, Bestellung, Zahlung oder Auszahlung wird für
diese automatisierten Prüfungen ausgeführt.

## Online-Zahlung aktivieren (2026-12-25)

Geld läuft je Betrieb über dessen eigenes Mollie-Konto (OAuth, kein API-Key, kein zentrales Bringness-Konto). Ablauf für Ahmet: POS → Einstellungen → Zahlung & Buchhaltung → Mollie-Testverbindung → Mollie-Konto verbinden, Verbindung testen, Testzahlung im Marktplatz prüfen, danach Live-Profil verifizieren (KYC bei Mollie) und Freigabe erteilen. Bis dahin zeigt der Checkout BRG-PAY-01 „Online-Zahlung für diesen Betrieb noch nicht eingerichtet“. Webhook: /api/v1/delivery-portal/payment-notification (Status wird per Mollie-API verifiziert, idempotent). Fehlercodes: BRG-PAY-01 nicht eingerichtet, 02 Profil nicht verifiziert/kein Zahlungseingang, 03 Modus/API-Key, 04 Betrag, 05 Zahlung nicht gefunden, 06 Statuskonflikt, 07 fehlgeschlagen, 08 abgelaufen, 09 abgebrochen, 99 sonstiger Zahlungsfehler (kein Plattform-Code).

## Bestellübersicht und Zahlungsweg – 29.12.2026
Anlass: Bestellabschluss im Bringness Testbetrieb blieb für den Inhaber unklar; in Comaxstyle war die Bestellung wegen fehlender Onlinefreigabe gesperrt. Die Übersicht wurde bisher vor der Lieferadress- und Zahlungsprüfung geschlossen; Meldungen wie die fehlende Adresse landeten im Warenkorb. Jetzt bleiben Auskunft, Lieferadressfelder, Rückmeldung und unveränderter Abgleich desselben Zahlungsvorgangs sichtbar. Bei erneutem Versuch nach unklarer Antwort bleibt auch eine zwischenzeitliche Authentifizierungs-/Limit-/Konfliktantwort ohne nachgewiesenen terminalen Zahlungszustand gesperrt. Kein Editor für bereits ausgelöste oder bestätigte Zahlungen.
- Übersicht: kompakte Artikelliste mit vorhandenen Produktbildern bzw. neutralen Platzhaltern, einmalige Gesamtsumme, responsive Karten. Lieferanschrift vor Abschluss direkt ergänzbar. Zahlungsauswahl/Änderung wird vor der endgültigen Zahlung im bestehenden Mollie Hosted Checkout vorgenommen; keine erfundene Barzahlungs-/PayPal-Freigabe. Test- und Live-Freigabe werden im öffentlichen Katalog getrennt ausgewiesen und vom neuen Checkout beim Server erneut abgeglichen. Fehler BRG-PAY-01 bei fehlender Freigabe und BRG-PAY-02 bei nicht bestätigter Verbindung/Zahlungsempfang; offene Vorgänge bleiben gebunden. Keine Umgehung der Mollie-Live-Freigabe.
- Mollie-Rückkehr führt zur tatsächlich bestellten Shopkategorie, statt für alle Shops Essen zu erzwingen. Legacy-Intents ohne Kategorie verwenden wie bisher Essen. Kein Eingriff in Zahlungen, Preise, Produktbestand, Provisionen, PIN, Rechnung/TSE oder Fahrer-App. 
- Lokale synthetische Prüfungen: Katalog, Formular, fehlende Adresse, identische Wiederholung, terminaler Fehler, Test-/Live-Wechsel, Mollie-Adapter, Datenbanktests einschließlich Bezahltnachweis, Anzahl und Rückleitung. Native Chromium/WebKit-Prüfung mit ausschließlich simulierten Netzwerkantworten in der CI; lokale Chromium-Binärdatei fehlt. Kein echter Zahlungsvorgang und keine Händlerfreischaltung durch die Tests.

## Bestätigungsblockade bei Adressvorschlägen — 29.12.2026
Die Live-Reproduktion nach Deploy 758 zeigte im Warenkorb des Testbetriebs trotz angemeldetem Kunden und 2,00 € Gesamtbetrag den Fehler „Adresssuche gerade nicht verfügbar. Du kannst direkt eine PLZ eingeben.“ Die bisherige Online-Checkout-Abzweigung erzwang bei noch nicht bestätigtem Liefergebiet die Browser-Photon-Vorschläge, obwohl der Backend-Checkout die Lieferanschrift unabhängig auflöst und den Radius vor Reservierung prüft. Für online freigegebene Shops mit fünfstelliger PLZ ist die direkte manuelle Anschrift in der Bestellübersicht jetzt möglich. Adresssuche und nicht online freigegebene Shops behalten den bisherigen Ablauf. Server-Adressfehler BRG-ADRESSE-01 (nicht eindeutig) bzw. BRG-ADRESSE-02 (Dienst nicht verfügbar) werden vor Reservierung ausgegeben; die Eingabe kann korrigiert/erneut versucht werden, ohne dass eine neue Zahlung zur bestehenden Zahlung angelegt wird. Unklare Zahlungsantworten behalten den unveränderten Idempotenzschutz. Keine Radius-, Live-, Händler-, Zahlungs- oder Bestandssperre wird umgangen. Praktische Zahlung erst anhand der Mollie- und POS-Bestätigung behaupten.
