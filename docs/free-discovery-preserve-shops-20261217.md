# Freier Einstieg ohne Verlust vorhandener Shops

Eigentümer bestätigt am 17.12.2026 ausdrücklich: bestehende Shops dürfen keinesfalls verschwinden. Daher separater Release aus main, ohne die neue Händlerprüfung und unfertige Rechtstexte aus PR526. PR526 bleibt unveröffentlicht. Keine rechtliche Prüfung oder Freigabe bestehender Händler wird vorgetäuscht.

Direkter Einstieg in die Übersicht, kein PLZ-Pflichtfeld zum Stöbern, Ansicht auch außerhalb des Liefergebiets, geschlossene Shops bleiben ansehbar. Lieferprüfung und Preise/Bestände werden weiterhin serverseitig geprüft. Bestellung erfordert Anmeldung. Bestehende aktivierte Kataloge und Save-&-Taste-Angebote werden ohne neue Freigabetabelle weiter angezeigt; deaktivierte Kataloge bleiben verborgen. Keine neuen Anbieter-/Zahlungsfreigaben.

Gezielte Datenbank-/DOM-Prüfungen in server/ai-tests/pos-delivery-catalog.mjs und save-taste.mjs. Native Browserprüfung des direkten Einstiegs und gezielten Logins bei390/1440px in server/delivery-discovery-browser.mjs. Bestehender Netcup-Ablauf mit Sicherung und anschließendem Live-Abgleich erforderlich.
