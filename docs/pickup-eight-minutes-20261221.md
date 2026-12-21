# Abholnummern höchstens acht Minuten anzeigen — 21.12.2026

Der Inhaber bestätigt die erfolgreiche praktische Prüfung der beiden vorherigen Korrekturen und reduziert die TV-Anzeigedauer von 30 auf acht Minuten ab der Fertigmeldung. Die Frist richtet sich nach dem gespeicherten Abholzeitstempel; Zahlung, Neuladen und Serverneustart starten sie nicht neu.

Serverfilter, absolute Ablaufzeit im Player und Kellner-Anzeigesteuerung verwenden acht Minuten. Der vorhandene Player blendet zum Servertermin selbstständig aus, auch bei ausbleibender Verbindung. Noch in Zubereitung befindliche Nummern behalten ihren bisherigen Ablauf. Ausblendung verändert weder Bestellungen noch Abholbestätigung, Zahlungen oder Belege. Push-Laufzeiten anderer Funktionen bleiben unverändert.

Prüfungen: bestehende SQL-/PGlite-Anzeigeprüfung mit Acht-Minuten-Grenze, Sichtbarkeit davor, identischer Ausgabe auf mehreren Displays und unveränderten Bestelldaten; Pfand-/QR-Rundlauf mit konsistenter Kellner-Anzeigesteuerung. Veröffentlichung und Live-Nachweis werden nach Abschluss ergänzt.
