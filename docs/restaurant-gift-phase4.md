# Phase 4 – Bildgestaltung und Support
Nur isolierter Vorschauzweig. Keine E-Mail tatsächlich gesendet oder produktiver Gutschein verkauft.
- Vorhandenes restaurants.logo_data als Logo, Standardmotiv bleibt ohne eigenes Motiv verfügbar.
- Browser verkleinert PNG/JPEG/WebP auf PNG; Server prüft PNG-Kopf/Größe, dekodiert und rastert neu. Private, standortgebundene Medien mit Deduplizierung und Mengenlimit; eigene Motive abrufbar nur nach Sitzung und Standortprüfung.
- Hilfe-Dialog: Nachricht bis 2000 Zeichen, optional Bildvorlage. Bestehende Support-Konversation mit needs_admin, Bild ausschließlich in geschützter Gutscheinverwaltung, Admin kann dort die Vorlage ansehen. PDF/Office-Dateien noch nicht unterstützt.
- Eine transaktionale Mail-Warteschlangenmeldung pro Hilfsanfrage an info@bringness.de, keine Bilddatei oder Nachricht per Mail; bestehender Mailworker in isolierter Vorschau deaktiviert. Tatsächliche Zustellung noch ungeprüft.
- PGlite HTTP-Test mit echter lokaler Rasterverarbeitung, synthetischer Mail-Warteschlange, Standort- und Rollenprüfung, Wiederholungskennung, ungültigem PNG. Keine Kunden- oder Produktionsdaten.
- Offene Folgeintegration: echte Admin-Navigation zur jeweiligen Gutscheinverwaltung, Zahlungsanbieter/Verkauf, Einlösungsjournal, Erinnerungen, öffentlicher Katalog; Browserabnahme ausstehend. Seiten 1–5 unverändert.
