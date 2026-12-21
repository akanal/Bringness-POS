# Abholnummern höchstens acht Minuten anzeigen — 21.12.2026

Der Inhaber bestätigt die erfolgreiche praktische Prüfung der beiden vorherigen Korrekturen und reduziert die TV-Anzeigedauer von 30 auf acht Minuten ab der Fertigmeldung. Die Frist richtet sich nach dem gespeicherten Abholzeitstempel; Zahlung, Neuladen und Serverneustart starten sie nicht neu.

Serverfilter, absolute Ablaufzeit im Player und Kellner-Anzeigesteuerung verwenden acht Minuten. Der vorhandene Player blendet zum Servertermin selbstständig aus, auch bei ausbleibender Verbindung. Noch in Zubereitung befindliche Nummern behalten ihren bisherigen Ablauf. Ausblendung verändert weder Bestellungen noch Abholbestätigung, Zahlungen oder Belege. Push-Laufzeiten anderer Funktionen bleiben unverändert.

Prüfungen: bestehende SQL-/PGlite-Anzeigeprüfung mit Acht-Minuten-Grenze, Sichtbarkeit davor, identischer Ausgabe auf mehreren Displays und unveränderten Bestelldaten; Pfand-/QR-Rundlauf mit konsistenter Kellner-Anzeigesteuerung. Alle fünf PR-Prüfungen sind bestanden: Bringness checks `50824236328`, POS release `50824236123`, POS colour/navigation `50824236209`, isolierte Vorschau `50824236120`, vollständige POS-/AI-Integration `50824236136`.

## Verifizierte Veröffentlichung

PR #553, Featurestand `2304ef3fa610f9f50a909eafa3773eccf782dfb8`, produktiver Commit `1747f113a869ca00ca4be068c50008c2caf1e4f8`. Authentifizierte Netcup-Veröffentlichung `50825505191` / Job `156858900940` erfolgreich am 21.12.2026 um 15:47:17 Europe/Berlin; vorheriger Container und Datenbanksicherung bestätigt erhalten.

Live: `/pos/displays.js?v=pickup-eight-20261221` HTTP 200 und bytegleich mit den geprüften neuen Acht-Minuten-Hinweisen; POS-Seite lädt den neuen Versionsverweis. `/health` HTTP 200 mit Anwendung und Datenbank `ok`. Der private Servercode ist durch die protokollierte genaue Containerrevision zugeordnet; der Acht-Minuten-Grenzfall wurde in den isolierten Datenbankprüfungen verifiziert. Keine produktiven Bestell-/Zahlungsdaten für die Abnahme geändert. Eine reale achtminütige TV-Beobachtung ist damit nicht vorweggenommen.
