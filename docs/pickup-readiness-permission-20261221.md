# Abholstatus und Benachrichtigungsfreigabe — 21.12.2026

## Fehler und Korrektur

Der Küchenweg `requestPosStockAction(..., {status:'ready'})` setzte nur `orders.status`. Die Abholanzeige wertete `status='ready'` zwar korrekt aus, verlor diesen Nachweis aber nach der Tischabrechnung mit `status='paid'`. Die Küchen-Fertigmeldung setzt jetzt bei vorhandenem Abholbildschirm zusätzlich `qr_ready_at`, in derselben gesperrten Bestelltransaktion. Vorhandene Zeitstempel bleiben gleich; ausgeblendete oder abgeholte Aufträge werden nicht neu als abholbereit markiert. Bestehende Center-/Tresen-, Rollen-, Lager- und Zahlungsregeln bleiben bestehen.

Bei `Notification.permission='denied'` konnte der Gastknopf keinen neuen Browserdialog öffnen. Die Seite erklärt jetzt die notwendige Browser-/Android-Freigabe und bietet eine erneute Prüfung über denselben Knopf. Nach manueller Freigabe wird dieselbe Bestellung registriert; erst die bestätigte Serverregistrierung zeigt „Mitteilungen aktiviert“. Ein nur geschlossener Freigabedialog wird von einer tatsächlichen Sperre unterschieden. Keine SMS, Installation oder Umgehung von Browserberechtigungen.

## Prüfungen und Grenzen

- Vorherige Implementierung reproduziert den Fehler im neuen Küchen-/Tischabrechnungsfall: `qr_ready_at` bleibt leer.
- Korrigierter Weg: echte Küchenaktion, echte Tisch-Barabrechnung mit identischer Wiederholung und tatsächliche Display-API; Nummer 081 bleibt abholbereit.
- Gast-Push: explizite Zustimmung, blockierter Browser ohne Scheindialog, manuelle Freigabe und anschließende Serverregistrierung, Widerruf, Wiederholungen und Zustellung an simulierten Push-Anbieter.
- Vorhandene Lager-/Abhol-/Pfandprüfungen lokal erfolgreich; 904 allgemeine Tests erfolgreich vor dem zusätzlichen nativen Browserfall.
- Nativer Chromium-/WebKit-Fall im bestehenden Kassenbrowserlauf prüft Tippen, Sperrhinweis, geschlossenen Freigabedialog und erneute Aktivierung. Lokaler Browserstart nicht möglich (fehlende Binary, Download abgewiesen); native Abnahme muss im bestehenden GitHub-Lauf bestehen.
- Keine produktiven Bestell-, Händler-, Zahlungs- oder Personaldaten für Tests verändert; keine historische Fertigmeldung nachträglich geraten.
- Physischer Samsung-Sperrbildschirm und Ton müssen am Handy nach erlaubter Browser-/Android-Benachrichtigung bestätigt werden. Erfolgreicher Anbietertransport garantiert keinen hörbaren Ton.

## Veröffentlichung

PR #552 wurde nach allen sieben erfolgreichen Prüfungen zusammengeführt. Geprüfter Featurestand: `732a46572d3d1d6fa53d4b5bd4ca4d8375bdec21`; produktiver Squash-Commit: `dd06e24d2d0f64b40b10156c8a2ac28235a3a520`.

Authentifizierte Netcup-Veröffentlichung: Lauf `50802336079`, Job `156779344303`, bestätigt am 21.12.2026 um 13:41:39 Europe/Berlin. Protokoll bestätigt genau den produktiven Commit; vorheriger Container und Datenbanksicherung bleiben erhalten.

Live-Abgleich nach Veröffentlichung: `/tisch/push.js?v=guest-3` und `/tisch/language.js?v=guest-3` HTTP 200 und bytegleich zum geprüften Quellstand; Tischseite lädt beide neuen Versionsverweise. `/health` HTTP 200, Anwendung und Datenbank `ok`. Neue produktive Bestellungen oder Zahlungen wurden zur Abnahme nicht angelegt.

Die vollständige Chromium-/WebKit-Prüfung einschließlich 50 Kassenbrowserfällen bestand in Lauf `50800989667`. POS-/AI-Integration einschließlich echter PostgreSQL-Tischabrechnung bestand in `50800989733`, Shopintegration in `50800989732`. Die vorher beschriebene lokale Browsergrenze wurde durch diese tatsächliche CI-Abnahme geschlossen. Der native Test enthält eine simulierte Browserfreigabe; physischer Samsung-Sperrbildschirm und Ton bleiben separat zu bestätigen.

Offizielle Anleitung für die manuelle Android-/Chrome-Freigabe: https://support.google.com/chrome/answer/3220216?co=GENIE.Platform%3DAndroid&hl=de
