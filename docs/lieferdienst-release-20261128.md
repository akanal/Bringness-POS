# Lieferdienst – geprüfter Teststand vom 28.11.2026

## Zugang und Veröffentlichung
Der Netcup-Zugang ist wieder verifiziert: vorhandene CCP-Sitzung → SCP Auto-Login → Server 953802 → Bildschirm. Root-Konsole war bereits angemeldet. Keine neuen Zugangsdaten erforderlich.

Die Speisekartenkorrektur aus c82d2755 wurde ausschließlich auf sandbox-bestellen.bringness.de veröffentlicht. Die vorherige preview.js entsprach bytegenau der Ausgangsdatei aus d80f61e6 (Blob 1000da1df3e0a2498cea9dc9abbc528d99f65db3). Sicherung: /opt/bringness-design-backups/preview-before-stale-fix.js. Andere lokale Serveränderungen blieben erhalten.

Geprüfte Quelldatei zunächst nach /tmp übertragen, Syntax im Sandboxcontainer geprüft, anschließend per docker cp nach /app/apps/web/public/bestellen/preview.js übernommen und die Arbeitsdatei im Hostprojekt aktualisiert. Host hat kein Node; Containerprüfung war erfolgreich.

Öffentlich ausgelieferte preview.js nach Veröffentlichung bytegleich mit dem Release:
SHA256 20145e24ad42a580c8dcb2c540be95987a941a6516862dcd5621429535fb8bff.
Health HTTP 200. Keine vollständige Backend- oder CSS-Gleichheit daraus ableiten.

## Verhalten und Prüfungen
Verspätete Speisekartenantworten können neuere Speisekarten und Betreiberangaben nicht überschreiben. Erneutes Laden leert vorherige Kategorien, Kontaktangaben und Titelbildsichtbarkeit.

Zehn gezielte delivery-checkout-ui-Tests erneut bestanden, ohne Fehler oder Skip: Warenkorb/Preiswechsel, stabile Wiederholungskennung, Zahlungsrückkehr, veraltete Antworten, Adresssuche und Favoriten. Syntaxprüfung und git diff --check erfolgreich.

Native Browserprüfung der veröffentlichten Testseite: Einstieg lädt, Abholsuche 10551 zeigt Bringness Sandbox Restaurant, Shopöffnung lädt Speisekarte und Sandbox-Testartikel zu 1,00 €. Keine Bestellung oder Zahlung ausgelöst. Der verspätete Antwortfall ist durch DOM-Regression abgedeckt; keine echte Zahlungs-/Restaurantabnahme behaupten.

## Richtige Quellbasis
feat/ordering-restaurant-storefront bzw. release/lieferdienst-current-20261128. Der ältere Zweig codex/delivery-address-search ist nicht die vollständige Grundlage.

## Verbleibender Auftrag
- Zwölf Sprachen oben rechts im PLZ-Einstieg, gespeicherte Auswahl im gesamten Ablauf; Arabisch/Persisch mit RTL. Verbindliches Sprachkonzept vom 28.11.2026: de, en, tr, ar, pl, ru, uk, fr, es, it, fa, vi; Namen in eigener Schreibweise.
- Originale Produkttexte im POS erhalten; Übersetzung erst im Lieferdienst. Externe Übersetzung ist noch nicht eingerichtet.
- Restaurantansicht und Warenkorb-Vorschau vom 27.11.2026 sind separate Gestaltungsvorschauen; funktionale Übernahme noch offen.
- Wiederherstellungswünsche für Ergebnisgestaltung mit Restorezweig abgleichen.
- Vollständiger Ressourcen-/Backendabgleich und weiterführende Browserabnahme vor Kundenfreigabe.
- Standard-Netcup-Workflow hat kein Sandboxziel; keine Sandboxänderung durch POS-Deployment ersetzen.

Backend und funktionaler Code bleiben im bestehenden Repository. Keine zweite aktive Bestellinstanz eingerichtet.
