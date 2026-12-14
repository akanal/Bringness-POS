# Phase 3 – POS-Anmeldung und interne Gutscheinverwaltung
Nur isolierte Vorschau mit RESTAURANT_GIFTS_PREVIEW=true und bestehendem isolatedPreview()-Schutz. Keine Aktivierung auf Netcup.
- Bestehende Bearer-Sitzung, aktive Nutzer, Passwortwechsel-Sperre, Mandanten- und Standortbindung; Session/Benutzer/Standort/Plattformrechte innerhalb der Transaktion gelesen und gesperrt.
- Standardmotiv, Betrag, Menge, Botschaft und interne Entwürfe im POS; Betreiber darf intern freigeben/zurückziehen, Plattformadmin darf Entwürfe im Auftrag erstellen. Keine Veröffentlichung oder Ausführung eines Verkaufs.
- Erstellkennung dedupliziert unveränderte Wiederholung; geänderter oder zwischenzeitlich fortgeschrittener Stand führt zu Konflikt. Weitere Schreibaktionen verwenden Revision.
- Test: node server/ai-tests/restaurant-gift-offers.mjs mit PGlite und synthetischen Sitzungen, zusätzlich acht Unit-Tests. Kein echter Kunde, Mail oder Zahlung.
- Noch offen: Motiv/Logo aus geprüftem Medienadapter, Admin-Oberfläche und Hilfe-Anhänge/Benachrichtigung, Zahlungsanbieter und Gutscheinausgabe, Einlösungsjournal, Erinnerungen sowie öffentliche Angebote. Der tatsächliche Browserablauf ist noch nicht abgenommen.
