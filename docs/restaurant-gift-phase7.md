# Phase 7 – getrennte Kunden- und POS-Teststrecke
Nur bei bestehender isolierter Vorschau und RESTAURANT_GIFTS_PREVIEW=true. Produktion liefert 404. Keine echte Zahlung.
- Stabile Käufer-UUID aus verifizierter bestehender Lieferportal-Sitzung, keine separate Anmeldung. Kontaktresolver aus derselben Bindung. Keine Kunden-/Gutscheindaten in öffentlichen URLs.
- Separate Testseite /bestellen/restaurant-gifts-preview.html mit intern freigegebenen Angeboten, Reservieren, ausdrücklich simuliertem Kauf und TEST-QR. Die Seiten 1–5 und bisherige Kartenseite bleiben unverändert.
- Im POS zusätzlicher Test-Einlösungsbereich mit bestehender Inhaber-Berechtigung, Standortprüfung und serverseitigem Berlin-Tag. Keine Kassenbuchung, keine reale Einlösung.
- Test-Zahlungsadapter ausschließlich im isolierten Modus, synthetische Händleridentität und Split. Kundensitzung und SQL-Schreibvorgänge in derselben Transaktion; keine echten Provideranfragen.
- PGlite HTTP-Test: Produktionssperre, Kundenanmeldung, Katalog, Reservierung, Wiederholung, simulierte Zahlung, geschützter QR, fremder Käufer, fremder Betrieb, Teilbetrag, Logout. Native Browserabnahme und parallel echtes PostgreSQL stehen noch aus.
- Noch offen: realer Händler-/Zahlungsanbieter und dessen Provision/Abrechnung, Fiskal-/Kassenbuchung, echte Erinnerungsauslieferung und Freigabe des öffentlichen Angebotskatalogs. Keine live geschaltete Funktion.
