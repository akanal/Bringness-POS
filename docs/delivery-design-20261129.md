# Lieferdienst-Gestaltung – 29.11.2026

Auftrag: Seite 2 an die annotierte Creme-/Orange-Vorlage anpassen, Emoji-Icons ersetzen, kompakte Restaurantkarten und Favoriten oben links im Bild; Sprachwahl auf Einstieg und Ergebnisansicht.

Implementierung: 9df9c6ad1e7d330bf2111454d4faf11a2973fceb plus CSS-Korrektur 16fd3fafcff9c0bab902c4b84b1ffafaffcd763b. Ausschließlich Bestellportal-Frontend; keine POS-/Backend-/Zahlungsänderung.

Zwölf auswählbare Sprachen mit eigener Schreibweise, gespeicherter Auswahl und RTL für Arabisch/Persisch. Deutschlandflagge ist CSS-basiert und unabhängig von Emoji-Schriften. Zentrale Wörterliste übersetzt die wesentlichen statischen Einstiegs-/Filter-/Navigationsbegriffe. Das ist noch keine vollständige Übersetzung aller dynamischen Status-/Warenkorb-/Zahlungstexte. Produktnamen, Original-Speisekarten und POS-Daten werden nicht verändert; automatische Produktübersetzung bleibt offen.

Prüfungen: zehn bestehende DOM-Bestellprüfungen plus zwei Sprachregressionen bestanden. Nativer Chromium an 390/768/1440px: zwölf Sprachwechsel, gespeicherte Auswahl nach Neuladen/Seitenwechsel, RTL/LTR, Original-Restaurantnamen, Favoritenschalter, kein Seitenüberlauf oder JavaScriptfehler. Geroutete Testantworten sind synthetisch, keine realen Bestellungen/Zahlungen.

Über bestehende CCP-Anmeldung mit E-Mail-Code und SCP Auto-Login in bereits angemeldeter Root-Konsole ausschließlich auf sandbox-bestellen.bringness.de bereitgestellt. Sicherung /opt/bringness-design-backups/design-1795986660/bestellen. Exakte Quelldateien separat gestaged, language.js im laufenden Sandboxcontainer syntaktisch geprüft, icons/language.js/preview.js/style.css/index.html per docker cp aktualisiert und auf Host übernommen. Bestehende übrige Serveränderungen erhalten. Vorherige Host-index.html war bytegleich mit Release-Ausgangsbasis. Kein Neustart, keine Datenbankänderung, keine Bereitstellung auf bringness.de.

Live-Browser: neue Cremeansicht/Illustrationen/Banner/kompakte Restaurantkarte/Herz oben links und Deutschlandflagge beobachtet; Sprachwechsel zu Englisch und gespeicherte Wahl auf Startseite geprüft, abschließend wieder Deutsch eingestellt. Öffentlich ausgelieferte preview.js, language.js und essen.svg exakt mit Quelle verglichen. Health HTTP 200.

Die direkte Containerkopie ersetzt keinen vollständigen Image-Neubau. Vor späterem Neubau diese Änderungen in die maßgebliche Sandbox-Quellbasis übernehmen. Vollständige dynamische Übersetzung und automatische Produktübersetzung bleiben separate Restpunkte.
