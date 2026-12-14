# Phase 2: Angebotsentwürfe und Standardmotiv
Isolierter Entwicklungszweig, keine Laufzeitaktivierung.
- Datenbankmigration für Restaurant-Angebote, Entwurf, Betreiberfreigabe und Rücknahme; Freigabe ist intern, kein öffentliches Angebot.
- Nur authentifizierte, durch den späteren Serveradapter geprüfte Betreiberidentität oder Plattformadmin; Admin darf entwerfen, nicht für den Betreiber freigeben. Versionsprüfung verhindert veraltete Änderungen.
- Standardmotiv automatisch, individuelles Motiv nur mit verifizierter betriebsgebundener Medien-ID. Der Medienadapter ist noch nicht angeschlossen.
- Interaktive Designvorschau in docs/restaurant-gift-card-preview.html mit lokalem Logo, Betrag, Grußtext und Provision. Kein echter Kauf, kein QR.
- Betragsgrenzen 1–1000 EUR, Stückzahl 1–10000 sind vorläufige technische Schutzgrenzen, keine beschlossenen Geschäftsbedingungen.
- Tests: node --test server/restaurant-gift-policy.test.js server/restaurant-gift-offers.test.js; node server/ai-tests/restaurant-gift-offers.mjs (PGlite).
- Noch notwendig: authentifizierte HTTP-Routen und POS-Menü, idempotente Erstellung, Medienverifikation, Support-Anhänge und Mail, verifizierter Zahlungssplit, transaktionale Ausgabe/Einlösung, Erinnerungsscheduler und Veröffentlichung der Angebote. Vor Freischaltung steuerliche und Anbieterprüfung. Seiten 1–5 bleiben unverändert.
